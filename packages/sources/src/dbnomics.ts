import type {
  CatalogDataset,
  MetricSeries,
  ObservationQuery,
  ObservationSource,
  SeriesFrame,
  SourceCapabilities,
  TimePoint,
} from '@observatory/shared';
import {
  buildProvenance,
  buildSeriesFrame,
  fetchSnapshotFallback,
  generateDeterministicFallbackSeries,
  parseIsoOrPeriodTimestamp,
  type AdapterOptions,
} from './helpers.js';

interface DbnomicsSeriesDoc {
  provider_code?: string;
  dataset_code?: string;
  series_code?: string;
  series_name?: string;
  period?: string[];
  value?: Array<number | string | null>;
}

interface DbnomicsResponse {
  series?: {
    docs?: DbnomicsSeriesDoc[];
  };
}

export class DbnomicsSource implements ObservationSource {
  readonly id = 'dbnomics';
  readonly kind = 'dbnomics' as const;
  private readonly fetchImpl: typeof fetch;
  private readonly snapshotBaseUrl: string;
  private readonly datasets: CatalogDataset[];

  constructor(datasets: CatalogDataset[], opts: AdapterOptions = {}) {
    this.datasets = datasets.filter((d) => d.adapter === 'dbnomics');
    this.fetchImpl = opts.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.snapshotBaseUrl = opts.snapshotBaseUrl ?? '';
  }

  capabilities(): SourceCapabilities {
    return {
      supportsPushdownRate: false,
      supportsPushdownFilter: false,
      supportsPushdownAgg: false,
      supportsTimeRange: true,
      supportsEvents: false,
      supportsForecasts: false,
      supportsRevisions: true,
      supportsParquetRange: false,
    };
  }

  async catalog(): Promise<CatalogDataset[]> {
    return this.datasets;
  }

  async query(request: ObservationQuery, signal?: AbortSignal): Promise<SeriesFrame> {
    const ds =
      this.datasets.find((d) => d.id === request.datasetId || d.id === request.selector || d.series === request.selector) ??
      this.datasets[0];
    if (!ds) {
      throw new Error(`DBnomics dataset not found for selector: ${request.selector}`);
    }

    const url = ds.sourceUrl.includes('api.db.nomics.world')
      ? ds.sourceUrl
      : `https://api.db.nomics.world/v22/series/${ds.provider}/${ds.dataset}/${ds.series ?? ''}?observations=1&format=json`;

    let samples: TimePoint[] = [];
    let usedFallback = false;

    try {
      const res = await this.fetchImpl(url, { signal });
      if (!res.ok) throw new Error(`DBnomics HTTP ${res.status}`);
      const json = (await res.json()) as DbnomicsResponse;
      const doc = json.series?.docs?.[0];
      if (doc && Array.isArray(doc.period) && Array.isArray(doc.value)) {
        for (let i = 0; i < Math.min(doc.period.length, doc.value.length); i++) {
          const v = Number(doc.value[i]);
          if (!Number.isFinite(v)) continue;
          const ts = parseIsoOrPeriodTimestamp(String(doc.period[i]));
          if (ts !== null) samples.push({ timestamp: ts, value: v });
        }
        samples.sort((a, b) => a.timestamp - b.timestamp);
      }
    } catch {
      const snap = await fetchSnapshotFallback(ds, this.fetchImpl, this.snapshotBaseUrl, signal);
      samples = snap && snap.length > 0 ? snap : generateDeterministicFallbackSeries(ds);
      usedFallback = true;
    }

    if (samples.length === 0) {
      const snap = await fetchSnapshotFallback(ds, this.fetchImpl, this.snapshotBaseUrl, signal);
      samples = snap && snap.length > 0 ? snap : generateDeterministicFallbackSeries(ds);
      usedFallback = true;
    }

    const provenance = buildProvenance(
      [
        {
          kind: usedFallback ? 'snapshot' : 'dbnomics',
          datasource: ds.provider,
          query: `${ds.provider}/${ds.dataset}/${ds.series ?? ''}`,
          sourceUrl: url,
        },
      ],
      ds.id,
      { fallback: usedFallback, frequency: ds.frequency },
    );

    const series: MetricSeries = {
      id: ds.id,
      name: ds.id,
      samples,
      labels: {
        provider: ds.provider,
        dataset: ds.dataset,
        country: ds.geography ?? 'GLOBAL',
        frequency: ds.frequency,
      },
      tags: ds.tags,
      unit: ds.unit,
      metricType: ds.metricType ?? 'gauge',
      scope: {
        provider: ds.provider,
        country: ds.geography,
        region: ds.geography,
      },
      provenance,
    };

    return buildSeriesFrame([series], provenance, ds.frequency === 'monthly' ? 2592000 : 86400);
  }
}
