import type {
  CatalogDataset,
  MetricSeries,
  ObservationQuery,
  ObservationSource,
  SeriesFrame,
  SourceCapabilities,
  TimePoint,
} from '@observatory/shared';
import { buildProvenance, buildSeriesFrame, parseIsoOrPeriodTimestamp } from './helpers.js';

export interface UploadedDatasetInput {
  id?: string;
  title: string;
  filename: string;
  text: string;
  tags?: string[];
}

function parseDelimited(text: string): Array<Record<string, string>> {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const delim = lines[0].includes('\t') ? '\t' : ',';
  const headers = lines[0].split(delim).map((h) => h.trim().replace(/^"|"$/g, ''));
  const rows: Array<Record<string, string>> = [];
  for (let i = 1; i < lines.length; i++) {
    const parts = lines[i].split(delim);
    const row: Record<string, string> = {};
    for (let j = 0; j < headers.length; j++) {
      row[headers[j]] = (parts[j] ?? '').trim().replace(/^"|"$/g, '');
    }
    rows.push(row);
  }
  return rows;
}

function parseRowsFromText(filename: string, text: string): Array<Record<string, unknown>> {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (filename.endsWith('.ndjson') || filename.endsWith('.jsonl')) {
    return trimmed
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Record<string, unknown>);
  }
  if (filename.endsWith('.json') || trimmed.startsWith('[') || trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed) as unknown;
    if (Array.isArray(parsed)) return parsed as Array<Record<string, unknown>>;
    if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { rows?: unknown[] }).rows)) {
      return (parsed as { rows: Array<Record<string, unknown>> }).rows;
    }
    return [parsed as Record<string, unknown>];
  }
  return parseDelimited(trimmed);
}

/**
 * Browser-side user upload source supporting CSV, TSV, JSON, and NDJSON files.
 */
export class UserUploadSource implements ObservationSource {
  readonly id = 'upload';
  readonly kind = 'upload' as const;
  private readonly datasets = new Map<string, { meta: CatalogDataset; samples: TimePoint[] }>();

  capabilities(): SourceCapabilities {
    return {
      supportsPushdownRate: false,
      supportsPushdownFilter: false,
      supportsPushdownAgg: false,
      supportsTimeRange: true,
      supportsEvents: false,
      supportsForecasts: false,
      supportsRevisions: false,
      supportsParquetRange: false,
    };
  }

  ingestText(input: UploadedDatasetInput): CatalogDataset {
    const rows = parseRowsFromText(input.filename, input.text);
    if (rows.length === 0) {
      throw new Error(`No rows parsed from ${input.filename}`);
    }

    const keys = Object.keys(rows[0]);
    const timeKey =
      keys.find((k) => /^(time|timestamp|date|period|year|day|observed_at)$/i.test(k)) ?? keys[0];
    const valueKey =
      keys.find(
        (k) =>
          k !== timeKey &&
          (/^(value|val|price|prob|probability|rate|close|y|count|amount)$/i.test(k) ||
            Number.isFinite(Number(rows[0][k]))),
      ) ?? keys[keys.length - 1];

    const samples: TimePoint[] = [];
    const now = Date.now();
    rows.forEach((r, idx) => {
      const val = Number(r[valueKey]);
      if (!Number.isFinite(val)) return;
      const rawT = r[timeKey];
      const ts =
        typeof rawT === 'number' && rawT > 1e11
          ? rawT
          : rawT !== undefined
            ? parseIsoOrPeriodTimestamp(String(rawT))
            : null;
      samples.push({
        timestamp: ts ?? now - (rows.length - idx) * 86400_000,
        value: val,
      });
    });

    samples.sort((a, b) => a.timestamp - b.timestamp);

    const safeId =
      input.id ||
      `upload_${input.filename
        .replace(/\.[^.]+$/, '')
        .replace(/[^a-zA-Z0-9]+/g, '_')
        .toLowerCase()}`;

    const meta: CatalogDataset = {
      id: safeId,
      provider: 'Local Upload',
      adapter: 'upload',
      dataset: input.filename,
      series: valueKey,
      title: input.title || input.filename,
      description: `User uploaded dataset (${samples.length} points, time=${timeKey}, value=${valueKey})`,
      tags: Array.from(new Set(['#uploaded', ...(input.tags ?? [])])),
      dimensions: keys.filter((k) => k !== timeKey && k !== valueKey),
      unit: 'unknown',
      metricType: 'gauge',
      frequency: 'irregular',
      timeSemantics: 'observation-period',
      sourceUrl: `upload://${input.filename}`,
      updatedAt: new Date().toISOString(),
      worldIds: ['uploads'],
    };

    this.datasets.set(safeId, { meta, samples });
    return meta;
  }

  async catalog(): Promise<CatalogDataset[]> {
    return Array.from(this.datasets.values()).map((d) => d.meta);
  }

  async query(request: ObservationQuery): Promise<SeriesFrame> {
    const entry = this.datasets.get(request.datasetId ?? request.selector);
    if (!entry) throw new Error(`Uploaded dataset not found: ${request.selector}`);
    const provenance = buildProvenance(
      [{ kind: 'upload', datasource: 'Local Upload', query: entry.meta.dataset }],
      entry.meta.id,
    );
    const series: MetricSeries = {
      id: entry.meta.id,
      name: entry.meta.id,
      samples: entry.samples,
      labels: { provider: 'Local Upload', file: entry.meta.dataset },
      tags: entry.meta.tags,
      unit: entry.meta.unit,
      metricType: 'gauge',
      scope: { provider: 'Local Upload' },
      provenance,
    };
    return buildSeriesFrame([series], provenance, 86400);
  }
}
