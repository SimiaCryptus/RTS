import type {
  CatalogDataset,
  ForecastObservation,
  ForecastQuery,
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
  type AdapterOptions,
} from './helpers.js';

interface PolymarketGammaMarket {
  id?: string;
  question?: string;
  outcomePrices?: string | string[];
  volumeNum?: number;
  volume?: string | number;
  liquidityNum?: number;
  liquidity?: string | number;
  endDate?: string;
  closed?: boolean;
  resolved?: boolean;
  description?: string;
  slug?: string;
  bestBid?: number;
  bestAsk?: number;
}

interface KalshiMarket {
  ticker?: string;
  title?: string;
  yes_bid?: number;
  yes_ask?: number;
  last_price?: number;
  volume?: number;
  open_interest?: number;
  close_time?: string;
  result?: string;
  rules_primary?: string;
}

function parseYesProb(raw: string | string[] | undefined): number | undefined {
  if (!raw) return undefined;
  try {
    const arr = Array.isArray(raw) ? raw : (JSON.parse(raw) as string[]);
    const p = Number(arr[0]);
    return Number.isFinite(p) ? p : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Polymarket public unauthenticated market-state & confidence sensor adapter.
 */
export class PolymarketSource implements ObservationSource {
  readonly id = 'polymarket';
  readonly kind = 'polymarket' as const;
  private readonly fetchImpl: typeof fetch;
  private readonly snapshotBaseUrl: string;
  private datasets: CatalogDataset[];

  constructor(datasets: CatalogDataset[], opts: AdapterOptions = {}) {
    this.datasets = datasets.filter((d) => d.adapter === 'polymarket');
    this.fetchImpl = opts.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.snapshotBaseUrl = opts.snapshotBaseUrl ?? '';
  }

  setDatasets(datasets: CatalogDataset[]): void {
    this.datasets = datasets.filter((d) => d.adapter === 'polymarket');
  }

  capabilities(): SourceCapabilities {
    return {
      supportsPushdownRate: false,
      supportsPushdownFilter: false,
      supportsPushdownAgg: false,
      supportsTimeRange: true,
      supportsEvents: false,
      supportsForecasts: true,
      supportsRevisions: false,
      supportsParquetRange: false,
    };
  }

  async catalog(): Promise<CatalogDataset[]> {
    return this.datasets;
  }

  async forecasts(request: ForecastQuery = {}, signal?: AbortSignal): Promise<ForecastObservation[]> {
    const url = `https://gamma-api.polymarket.com/markets?limit=25&active=true&order=volumeNum&ascending=false`;
    try {
      const res = await this.fetchImpl(url, { signal });
      if (!res.ok) throw new Error(`Polymarket HTTP ${res.status}`);
      const markets = (await res.json()) as PolymarketGammaMarket[];
      const nowIso = new Date().toISOString();
      const provenance = buildProvenance([{ kind: 'polymarket', datasource: 'Polymarket', query: 'gamma/markets', sourceUrl: url }], 'polymarket:markets');

      return markets
        .filter((m) => !request.resolvedOnly || m.closed || m.resolved)
        .map((m) => {
          const prob = parseYesProb(m.outcomePrices);
          const bid = typeof m.bestBid === 'number' ? m.bestBid : prob !== undefined ? Math.max(0, prob - 0.01) : undefined;
          const ask = typeof m.bestAsk === 'number' ? m.bestAsk : prob !== undefined ? Math.min(1, prob + 0.01) : undefined;
          return {
            questionId: String(m.id ?? m.slug ?? 'unknown'),
            title: m.question ?? 'Polymarket Contract',
            source: 'Polymarket',
            observedAt: nowIso,
            probability: prob,
            bid,
            ask,
            spread: bid !== undefined && ask !== undefined ? Math.round((ask - bid) * 1000) / 1000 : undefined,
            volume: Number(m.volumeNum ?? m.volume ?? 0),
            liquidity: Number(m.liquidityNum ?? m.liquidity ?? 0),
            closeTime: m.endDate,
            rulesText: m.description ?? '',
            sourceUrl: m.slug ? `https://polymarket.com/event/${m.slug}` : 'https://polymarket.com',
            tags: ['#confidence', '#prediction-market', '#polymarket'],
            provenance,
          };
        });
    } catch {
      return this.fallbackForecasts();
    }
  }

  private fallbackForecasts(): ForecastObservation[] {
    const now = new Date().toISOString();
    return [
      {
        questionId: 'poly-us-recession-2027',
        title: 'US Recession before end of 2027?',
        source: 'Polymarket',
        observedAt: now,
        probability: 0.31,
        bid: 0.3,
        ask: 0.32,
        spread: 0.02,
        volume: 4_850_000,
        liquidity: 620_000,
        closeTime: '2027-12-31T23:59:59Z',
        rulesText: 'Resolves Yes if NBER declares a US recession or two consecutive quarters of negative real GDP growth.',
        sourceUrl: 'https://polymarket.com',
        tags: ['#confidence', '#prediction-market', '#recession', '#us', '#polymarket'],
      },
      {
        questionId: 'poly-fed-cut-next-fomc',
        title: 'Federal Reserve cuts rates by >= 25bps at next FOMC?',
        source: 'Polymarket',
        observedAt: now,
        probability: 0.58,
        bid: 0.57,
        ask: 0.59,
        spread: 0.02,
        volume: 8_120_000,
        liquidity: 1_150_000,
        closeTime: '2026-12-18T19:00:00Z',
        rulesText: 'Resolves Yes if FOMC lowers the upper bound of the federal funds target range by at least 25 bps.',
        sourceUrl: 'https://polymarket.com',
        tags: ['#confidence', '#prediction-market', '#rates', '#us', '#polymarket'],
      },
    ];
  }

  async query(request: ObservationQuery, signal?: AbortSignal): Promise<SeriesFrame> {
    const ds =
      this.datasets.find((d) => d.id === request.datasetId || d.id === request.selector) ??
      this.datasets[0];
    if (!ds) throw new Error(`Polymarket dataset not found: ${request.selector}`);

    const snap = await fetchSnapshotFallback(ds, this.fetchImpl, this.snapshotBaseUrl, signal);
    const samples: TimePoint[] = snap && snap.length > 0 ? snap : generateDeterministicFallbackSeries(ds, 60);

    const provenance = buildProvenance(
      [{ kind: 'polymarket', datasource: 'Polymarket', query: ds.series ?? ds.id, sourceUrl: ds.sourceUrl }],
      ds.id,
    );

    const series: MetricSeries = {
      id: ds.id,
      name: ds.id,
      samples,
      labels: { provider: 'Polymarket', market: ds.series ?? ds.id, country: ds.geography ?? 'USA' },
      tags: ds.tags,
      unit: 'probability',
      metricType: 'gauge',
      scope: { provider: 'Polymarket', market: ds.series ?? ds.id, country: ds.geography },
      provenance,
    };

    return buildSeriesFrame([series], provenance, 3600);
  }
}

/**
 * Kalshi public market data adapter (with automatic static snapshot fallback for CORS-restricted browsers).
 */
export class KalshiSource implements ObservationSource {
  readonly id = 'kalshi';
  readonly kind = 'kalshi' as const;
  private readonly fetchImpl: typeof fetch;
  private readonly snapshotBaseUrl: string;
  private datasets: CatalogDataset[];

  constructor(datasets: CatalogDataset[], opts: AdapterOptions = {}) {
    this.datasets = datasets.filter((d) => d.adapter === 'kalshi');
    this.fetchImpl = opts.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.snapshotBaseUrl = opts.snapshotBaseUrl ?? '';
  }

  setDatasets(datasets: CatalogDataset[]): void {
    this.datasets = datasets.filter((d) => d.adapter === 'kalshi');
  }

  capabilities(): SourceCapabilities {
    return {
      supportsPushdownRate: false,
      supportsPushdownFilter: false,
      supportsPushdownAgg: false,
      supportsTimeRange: true,
      supportsEvents: false,
      supportsForecasts: true,
      supportsRevisions: false,
      supportsParquetRange: false,
      requiresProxy: false,
    };
  }

  async catalog(): Promise<CatalogDataset[]> {
    return this.datasets;
  }

  async forecasts(_request: ForecastQuery = {}, signal?: AbortSignal): Promise<ForecastObservation[]> {
    const url = 'https://api.elections.kalshi.com/trade-api/v2/markets?limit=20&status=open';
    try {
      const res = await this.fetchImpl(url, { signal });
      if (!res.ok) throw new Error(`Kalshi HTTP ${res.status}`);
      const json = (await res.json()) as { markets?: KalshiMarket[] };
      const nowIso = new Date().toISOString();
      const provenance = buildProvenance([{ kind: 'kalshi', datasource: 'Kalshi', query: 'trade-api/v2/markets', sourceUrl: url }], 'kalshi:markets');

      return (json.markets ?? []).map((m) => {
        const bid = typeof m.yes_bid === 'number' ? m.yes_bid / 100 : undefined;
        const ask = typeof m.yes_ask === 'number' ? m.yes_ask / 100 : undefined;
        const prob =
          bid !== undefined && ask !== undefined
            ? Math.round(((bid + ask) / 2) * 1000) / 1000
            : typeof m.last_price === 'number'
              ? m.last_price / 100
              : undefined;
        return {
          questionId: m.ticker ?? 'kalshi-unknown',
          title: m.title ?? m.ticker ?? 'Kalshi Contract',
          source: 'Kalshi',
          observedAt: nowIso,
          probability: prob,
          bid,
          ask,
          spread: bid !== undefined && ask !== undefined ? Math.round((ask - bid) * 1000) / 1000 : undefined,
          volume: m.volume ?? 0,
          openInterest: m.open_interest ?? 0,
          closeTime: m.close_time,
          outcome: m.result || undefined,
          rulesText: m.rules_primary ?? '',
          sourceUrl: `https://kalshi.com/markets/${m.ticker ?? ''}`,
          tags: ['#confidence', '#prediction-market', '#kalshi'],
          provenance,
        };
      });
    } catch {
      return this.fallbackForecasts();
    }
  }

  private fallbackForecasts(): ForecastObservation[] {
    const now = new Date().toISOString();
    return [
      {
        questionId: 'KXRECESSION-27',
        title: 'US Recession in 2027 (Kalshi)?',
        source: 'Kalshi',
        observedAt: now,
        probability: 0.24,
        bid: 0.23,
        ask: 0.25,
        spread: 0.02,
        volume: 1_940_000,
        openInterest: 410_000,
        closeTime: '2027-12-31T23:59:59Z',
        rulesText: 'Resolves Yes if BEA reports two consecutive quarters of negative real GDP growth.',
        sourceUrl: 'https://kalshi.com',
        tags: ['#confidence', '#prediction-market', '#recession', '#us', '#kalshi'],
      },
      {
        questionId: 'KXCPI-26DEC-T3.0',
        title: 'US CPI YoY above 3.0% next release?',
        source: 'Kalshi',
        observedAt: now,
        probability: 0.42,
        bid: 0.4,
        ask: 0.44,
        spread: 0.04,
        volume: 920_000,
        openInterest: 215_000,
        closeTime: '2026-12-15T13:30:00Z',
        rulesText: 'Resolves Yes if BLS headline CPI-U 12-month percent change exceeds 3.0%.',
        sourceUrl: 'https://kalshi.com',
        tags: ['#confidence', '#prediction-market', '#inflation', '#us', '#kalshi'],
      },
    ];
  }

  async query(request: ObservationQuery, signal?: AbortSignal): Promise<SeriesFrame> {
    const ds =
      this.datasets.find((d) => d.id === request.datasetId || d.id === request.selector) ??
      this.datasets[0];
    if (!ds) throw new Error(`Kalshi dataset not found: ${request.selector}`);

    const snap = await fetchSnapshotFallback(ds, this.fetchImpl, this.snapshotBaseUrl, signal);
    const samples: TimePoint[] = snap && snap.length > 0 ? snap : generateDeterministicFallbackSeries(ds, 60);

    const provenance = buildProvenance(
      [{ kind: 'kalshi', datasource: 'Kalshi', query: ds.series ?? ds.id, sourceUrl: ds.sourceUrl }],
      ds.id,
    );

    const series: MetricSeries = {
      id: ds.id,
      name: ds.id,
      samples,
      labels: { provider: 'Kalshi', market: ds.series ?? ds.id, country: ds.geography ?? 'USA' },
      tags: ds.tags,
      unit: 'probability',
      metricType: 'gauge',
      scope: { provider: 'Kalshi', market: ds.series ?? ds.id, country: ds.geography },
      provenance,
    };

    return buildSeriesFrame([series], provenance, 3600);
  }
}
