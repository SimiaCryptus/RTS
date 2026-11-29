import type {
  CatalogDataset,
  DatasetFrequency,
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

interface YahooChartResponse {
  chart?: {
    result?: Array<{
      meta?: {
        symbol?: string;
        shortName?: string;
        longName?: string;
        currency?: string;
        exchangeName?: string;
        regularMarketPrice?: number;
      };
      timestamp?: number[];
      indicators?: {
        quote?: Array<{
          close?: Array<number | null>;
        }>;
        adjclose?: Array<{
          adjclose?: Array<number | null>;
        }>;
      };
    }>;
    error?: { description?: string } | null;
  };
}

export interface StockHistoryResult {
  samples: TimePoint[];
  sourceUrl: string;
  provider: 'Yahoo Finance' | 'Stooq';
  officialName?: string;
  currency?: string;
}

function yahooIntervalFor(frequency: DatasetFrequency): { range: string; interval: string } {
  if (frequency === 'monthly') return { range: '5y', interval: '1mo' };
  if (frequency === 'weekly') return { range: '2y', interval: '1wk' };
  if (frequency === 'hourly') return { range: '1mo', interval: '1h' };
  return { range: '1y', interval: '1d' };
}

function toStooqSymbol(symbol: string): string {
  const clean = symbol.trim().toLowerCase();
  if (clean.startsWith('^')) {
    if (clean === '^gspc') return '^spx';
    if (clean === '^ixic') return '^ndq';
    if (clean === '^dji') return '^dji';
    return clean;
  }
  if (clean.includes('.')) return clean;
  if (clean.endsWith('-usd')) return clean.replace('-usd', '.v');
  return `${clean}.us`;
}

export async function fetchLiveStockHistory(
  symbol: string,
  frequency: DatasetFrequency = 'daily',
  fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis),
  signal?: AbortSignal,
): Promise<StockHistoryResult> {
  const cleanSym = symbol.trim().toUpperCase();
  const { range, interval } = yahooIntervalFor(frequency);
  const yahooUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(cleanSym)}?range=${range}&interval=${interval}`;

  let yahooErr: unknown = null;
  try {
    const res = await fetchImpl(yahooUrl, { signal });
    if (!res.ok) throw new Error(`Yahoo Finance HTTP ${res.status}`);
    const json = (await res.json()) as YahooChartResponse;
    if (json.chart?.error) {
      throw new Error(json.chart.error.description || 'Yahoo Finance returned an error');
    }
    const result = json.chart?.result?.[0];
    const timestamps = result?.timestamp ?? [];
    const adjCloses = result?.indicators?.adjclose?.[0]?.adjclose;
    const rawCloses = result?.indicators?.quote?.[0]?.close ?? [];
    const values = adjCloses && adjCloses.length === timestamps.length ? adjCloses : rawCloses;

    const samples: TimePoint[] = [];
    for (let i = 0; i < Math.min(timestamps.length, values.length); i++) {
      const tsSec = timestamps[i];
      const val = values[i];
      if (typeof tsSec === 'number' && typeof val === 'number' && Number.isFinite(val)) {
        samples.push({ timestamp: tsSec * 1000, value: Math.round(val * 10000) / 10000 });
      }
    }
    samples.sort((a, b) => a.timestamp - b.timestamp);

    if (samples.length > 0) {
      return {
        samples,
        sourceUrl: yahooUrl,
        provider: 'Yahoo Finance',
        officialName: result?.meta?.longName || result?.meta?.shortName,
        currency: result?.meta?.currency,
      };
    }
    throw new Error(`No price observations returned by Yahoo Finance for ${cleanSym}`);
  } catch (err) {
    yahooErr = err;
  }

  // Fallback to Stooq daily CSV
  const stooqSym = toStooqSymbol(cleanSym);
  const stooqInterval = frequency === 'monthly' ? 'm' : frequency === 'weekly' ? 'w' : 'd';
  const stooqUrl = `https://stooq.com/q/d/l/?s=${encodeURIComponent(stooqSym)}&i=${stooqInterval}`;
  try {
    const res = await fetchImpl(stooqUrl, { signal });
    if (!res.ok) throw new Error(`Stooq HTTP ${res.status}`);
    const csv = await res.text();
    const lines = csv.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) throw new Error(`No CSV rows from Stooq for ${stooqSym}`);
    const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
    const dateIdx = headers.indexOf('date');
    const closeIdx = headers.indexOf('close');
    if (dateIdx < 0 || closeIdx < 0) throw new Error('Unexpected Stooq CSV header');

    const samples: TimePoint[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(',');
      const ts = parseIsoOrPeriodTimestamp(cols[dateIdx] ?? '');
      const val = Number(cols[closeIdx]);
      if (ts !== null && Number.isFinite(val)) {
        samples.push({ timestamp: ts, value: Math.round(val * 10000) / 10000 });
      }
    }
    samples.sort((a, b) => a.timestamp - b.timestamp);
    if (samples.length > 0) {
      return {
        samples: samples.slice(-365),
        sourceUrl: stooqUrl,
        provider: 'Stooq',
      };
    }
  } catch {
    // Re-throw primary Yahoo error for clarity
  }

  throw yahooErr instanceof Error ? yahooErr : new Error(`Failed to fetch stock data for ${cleanSym}`);
}

/**
 * Public Stocks, ETFs & Market Indices adapter (Yahoo Finance v8 Chart API + Stooq CSV fallback).
 */
export class StocksSource implements ObservationSource {
  readonly id = 'stocks';
  readonly kind = 'stocks' as const;
  private readonly fetchImpl: typeof fetch;
  private readonly snapshotBaseUrl: string;
  private datasets: CatalogDataset[];

  constructor(datasets: CatalogDataset[], opts: AdapterOptions = {}) {
    this.datasets = datasets.filter((d) => d.adapter === 'stocks');
    this.fetchImpl = opts.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.snapshotBaseUrl = opts.snapshotBaseUrl ?? '';
  }

  setDatasets(datasets: CatalogDataset[]): void {
    this.datasets = datasets.filter((d) => d.adapter === 'stocks');
  }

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

  async catalog(): Promise<CatalogDataset[]> {
    return this.datasets;
  }

  async query(request: ObservationQuery, signal?: AbortSignal): Promise<SeriesFrame> {
    const ds =
      this.datasets.find((d) => d.id === request.datasetId || d.id === request.selector || d.series === request.selector) ??
      this.datasets[0];
    if (!ds) throw new Error(`Stock dataset not found: ${request.selector}`);

    const symbol = (ds.series || ds.dataset || 'SPY').trim().toUpperCase();
    let samples: TimePoint[] = [];
    let usedFallback = false;
    let sourceUrl = ds.sourceUrl;
    let providerName: string = ds.provider || 'Yahoo Finance';

    try {
      const res = await fetchLiveStockHistory(symbol, ds.frequency, this.fetchImpl, signal);
      samples = res.samples;
      sourceUrl = res.sourceUrl;
      providerName = res.provider;
    } catch {
      const snap = await fetchSnapshotFallback(ds, this.fetchImpl, this.snapshotBaseUrl, signal);
      samples = snap && snap.length > 0 ? snap : generateDeterministicFallbackSeries(ds, 120, symbol);
      usedFallback = true;
    }

    const provenance = buildProvenance(
      [
        {
          kind: usedFallback ? 'snapshot' : 'stocks',
          datasource: providerName,
          query: symbol,
          sourceUrl,
        },
      ],
      ds.id,
      { symbol, fallback: usedFallback, frequency: ds.frequency },
    );

    const series: MetricSeries = {
      id: ds.id,
      name: ds.id,
      samples,
      labels: {
        provider: providerName,
        symbol,
        country: ds.geography ?? 'USA',
      },
      tags: ds.tags,
      unit: ds.unit,
      metricType: ds.metricType ?? 'gauge',
      scope: {
        provider: providerName,
        market: symbol,
        country: ds.geography ?? 'USA',
      },
      provenance,
    };

    const stepSec = ds.frequency === 'monthly' ? 2_592_000 : ds.frequency === 'weekly' ? 604_800 : 86_400;
    return buildSeriesFrame([series], provenance, stepSec);
  }
}
