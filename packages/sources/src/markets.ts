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
  clobTokenIds?: string | string[];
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

interface ManifoldMarket {
  id?: string;
  slug?: string;
  question?: string;
  probability?: number;
  volume?: number;
  totalLiquidity?: number;
  closeTime?: number;
  isResolved?: boolean;
  resolution?: string;
  url?: string;
  textDescription?: string;
  createdTime?: number;
}

interface ManifoldBet {
  createdTime?: number;
  probAfter?: number;
  probBefore?: number;
}

export interface MarketHistoryResult {
  samples: TimePoint[];
  sourceUrl: string;
  webUrl: string;
  officialTitle?: string;
}

function parseStringArray(raw: string | string[] | undefined): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map(String);
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export async function fetchPolymarketHistory(
  slugOrToken: string,
  fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis),
  signal?: AbortSignal,
): Promise<MarketHistoryResult> {
  const key = slugOrToken.trim();
  let tokenId = key;
  let officialTitle: string | undefined;
  let slug = key;

  // If not a long numeric CLOB token ID, resolve via Gamma API
  if (!/^\d{20,}$/.test(key)) {
    const lookupUrl = `https://gamma-api.polymarket.com/markets?slug=${encodeURIComponent(key)}&limit=1`;
    const res = await fetchImpl(lookupUrl, { signal });
    if (!res.ok) throw new Error(`Polymarket Gamma HTTP ${res.status}`);
    const list = (await res.json()) as PolymarketGammaMarket[];
    const market = list[0];
    if (!market) {
      throw new Error(`Polymarket market not found for slug "${key}"`);
    }
    officialTitle = market.question;
    slug = market.slug || key;
    const tokens = parseStringArray(market.clobTokenIds);
    if (tokens.length > 0) {
      tokenId = tokens[0];
    } else {
      const prob = parseYesProb(market.outcomePrices);
      if (prob !== undefined) {
        return {
          samples: [{ timestamp: Date.now(), value: prob }],
          sourceUrl: lookupUrl,
          webUrl: `https://polymarket.com/event/${encodeURIComponent(slug)}`,
          officialTitle,
        };
      }
      throw new Error(`No CLOB token ID available for Polymarket market "${key}"`);
    }
  }

  const historyUrl = `https://clob.polymarket.com/prices-history?market=${encodeURIComponent(tokenId)}&interval=max&fidelity=60`;
  const hRes = await fetchImpl(historyUrl, { signal });
  if (!hRes.ok) throw new Error(`Polymarket CLOB HTTP ${hRes.status}`);
  const hJson = (await hRes.json()) as { history?: Array<{ t?: number; p?: number }> };
  const samples: TimePoint[] = (hJson.history ?? [])
    .filter((pt) => typeof pt.t === 'number' && typeof pt.p === 'number' && Number.isFinite(pt.p))
    .map((pt) => ({ timestamp: pt.t! * 1000, value: Math.round(pt.p! * 10000) / 10000 }))
    .sort((a, b) => a.timestamp - b.timestamp);

  if (samples.length === 0) {
    throw new Error(`Polymarket CLOB returned no price history points for "${key}"`);
  }

  return {
    samples,
    sourceUrl: historyUrl,
    webUrl: slug && !/^\d{20,}$/.test(slug) ? `https://polymarket.com/event/${encodeURIComponent(slug)}` : 'https://polymarket.com/',
    officialTitle,
  };
}

export async function fetchKalshiHistory(
  ticker: string,
  fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis),
  signal?: AbortSignal,
): Promise<MarketHistoryResult> {
  const cleanTicker = ticker.trim().toUpperCase();
  const marketUrl = `https://api.elections.kalshi.com/trade-api/v2/markets/${encodeURIComponent(cleanTicker)}`;
  const tradesUrl = `https://api.elections.kalshi.com/trade-api/v2/markets/trades?ticker=${encodeURIComponent(cleanTicker)}&limit=200`;

  const [mRes, tRes] = await Promise.all([
    fetchImpl(marketUrl, { signal }).catch(() => null),
    fetchImpl(tradesUrl, { signal }),
  ]);

  let officialTitle: string | undefined;
  let currentProb: number | undefined;
  if (mRes && mRes.ok) {
    const mJson = (await mRes.json()) as { market?: KalshiMarket };
    officialTitle = mJson.market?.title;
    if (typeof mJson.market?.last_price === 'number') {
      currentProb = mJson.market.last_price / 100;
    }
  }

  if (!tRes.ok) throw new Error(`Kalshi API HTTP ${tRes.status} for ${cleanTicker}`);
  const tJson = (await tRes.json()) as {
    trades?: Array<{ created_time?: string; yes_price?: number }>;
  };

  const samples: TimePoint[] = (tJson.trades ?? [])
    .map((tr) => {
      const ts = tr.created_time ? Date.parse(tr.created_time) : NaN;
      const p = typeof tr.yes_price === 'number' ? tr.yes_price / 100 : NaN;
      return Number.isFinite(ts) && Number.isFinite(p) ? { timestamp: ts, value: Math.round(p * 10000) / 10000 } : null;
    })
    .filter((pt): pt is TimePoint => pt !== null)
    .sort((a, b) => a.timestamp - b.timestamp);

  if (samples.length === 0 && currentProb !== undefined) {
    samples.push({ timestamp: Date.now(), value: currentProb });
  }
  if (samples.length === 0) {
    throw new Error(`No trade history returned by Kalshi for ticker "${cleanTicker}"`);
  }

  return {
    samples,
    sourceUrl: tradesUrl,
    webUrl: `https://kalshi.com/markets/${encodeURIComponent(cleanTicker)}`,
    officialTitle,
  };
}

export async function fetchManifoldHistory(
  slugOrId: string,
  fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis),
  signal?: AbortSignal,
): Promise<MarketHistoryResult> {
  const key = slugOrId.trim();
  // Try slug endpoint first, then market ID endpoint
  let market: ManifoldMarket | null = null;
  let marketUrl = `https://api.manifold.markets/v0/slug/${encodeURIComponent(key)}`;
  let res = await fetchImpl(marketUrl, { signal });
  if (!res.ok) {
    marketUrl = `https://api.manifold.markets/v0/market/${encodeURIComponent(key)}`;
    res = await fetchImpl(marketUrl, { signal });
  }
  if (!res.ok) {
    throw new Error(`Manifold Markets HTTP ${res.status} for "${key}"`);
  }
  market = (await res.json()) as ManifoldMarket;
  const contractId = market.id || key;

  const betsUrl = `https://api.manifold.markets/v0/bets?contractId=${encodeURIComponent(contractId)}&limit=500`;
  const bRes = await fetchImpl(betsUrl, { signal });
  const samples: TimePoint[] = [];

  if (bRes.ok) {
    const bets = (await bRes.json()) as ManifoldBet[];
    for (const b of bets) {
      if (typeof b.createdTime === 'number' && typeof b.probAfter === 'number' && Number.isFinite(b.probAfter)) {
        samples.push({
          timestamp: b.createdTime,
          value: Math.round(b.probAfter * 10000) / 10000,
        });
      }
    }
  }

  if (samples.length === 0 && typeof market.probability === 'number') {
    samples.push({
      timestamp: market.createdTime ?? Date.now() - 86_400_000,
      value: Math.round(market.probability * 10000) / 10000,
    });
    samples.push({
      timestamp: Date.now(),
      value: Math.round(market.probability * 10000) / 10000,
    });
  }

  samples.sort((a, b) => a.timestamp - b.timestamp);
  if (samples.length === 0) {
    throw new Error(`Manifold market "${key}" has no binary probability history.`);
  }

  return {
    samples,
    sourceUrl: betsUrl,
    webUrl: market.url || `https://manifold.markets/${encodeURIComponent(market.slug || key)}`,
    officialTitle: market.question,
  };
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

    let samples: TimePoint[] = [];
    let usedFallback = false;
    let sourceUrl = ds.sourceUrl;

    if (ds.series || ds.dataset) {
      try {
        const live = await fetchPolymarketHistory(ds.series || ds.dataset, this.fetchImpl, signal);
        samples = live.samples;
        sourceUrl = live.sourceUrl;
      } catch {
        usedFallback = true;
      }
    }
    if (samples.length === 0) {
      const snap = await fetchSnapshotFallback(ds, this.fetchImpl, this.snapshotBaseUrl, signal);
      samples = snap && snap.length > 0 ? snap : generateDeterministicFallbackSeries(ds, 60);
      usedFallback = true;
    }

    const provenance = buildProvenance(
      [{ kind: usedFallback ? 'snapshot' : 'polymarket', datasource: 'Polymarket', query: ds.series ?? ds.id, sourceUrl }],
      ds.id,
      { fallback: usedFallback },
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

    let samples: TimePoint[] = [];
    let usedFallback = false;
    let sourceUrl = ds.sourceUrl;

    if (ds.series) {
      try {
        const live = await fetchKalshiHistory(ds.series, this.fetchImpl, signal);
        samples = live.samples;
        sourceUrl = live.sourceUrl;
      } catch {
        usedFallback = true;
      }
    }
    if (samples.length === 0) {
      const snap = await fetchSnapshotFallback(ds, this.fetchImpl, this.snapshotBaseUrl, signal);
      samples = snap && snap.length > 0 ? snap : generateDeterministicFallbackSeries(ds, 60);
      usedFallback = true;
    }

    const provenance = buildProvenance(
      [{ kind: usedFallback ? 'snapshot' : 'kalshi', datasource: 'Kalshi', query: ds.series ?? ds.id, sourceUrl }],
      ds.id,
      { fallback: usedFallback },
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

/**
 * Manifold Markets public confidence & prediction market adapter (CORS-native JSON API).
 */
export class ManifoldSource implements ObservationSource {
  readonly id = 'manifold';
  readonly kind = 'manifold' as const;
  private readonly fetchImpl: typeof fetch;
  private readonly snapshotBaseUrl: string;
  private datasets: CatalogDataset[];

  constructor(datasets: CatalogDataset[], opts: AdapterOptions = {}) {
    this.datasets = datasets.filter((d) => d.adapter === 'manifold');
    this.fetchImpl = opts.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.snapshotBaseUrl = opts.snapshotBaseUrl ?? '';
  }

  setDatasets(datasets: CatalogDataset[]): void {
    this.datasets = datasets.filter((d) => d.adapter === 'manifold');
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
    const term = request.selector && request.selector !== '*' ? request.selector.replace(/^#/, '') : '';
    const url = term
      ? `https://api.manifold.markets/v0/search-markets?term=${encodeURIComponent(term)}&filter=open&contractType=BINARY&sort=liquidity&limit=20`
      : `https://api.manifold.markets/v0/search-markets?filter=open&contractType=BINARY&sort=liquidity&limit=20`;
    try {
      const res = await this.fetchImpl(url, { signal });
      if (!res.ok) throw new Error(`Manifold HTTP ${res.status}`);
      const markets = (await res.json()) as ManifoldMarket[];
      const nowIso = new Date().toISOString();
      const provenance = buildProvenance(
        [{ kind: 'manifold', datasource: 'Manifold', query: term || 'top-liquidity', sourceUrl: url }],
        'manifold:markets',
      );
      return markets
        .filter((m) => typeof m.probability === 'number')
        .map((m) => ({
          questionId: String(m.id ?? m.slug ?? 'manifold-unknown'),
          title: m.question ?? 'Manifold Market',
          source: 'Manifold',
          observedAt: nowIso,
          probability: Math.round(m.probability! * 1000) / 1000,
          volume: Number(m.volume ?? 0),
          liquidity: Number(m.totalLiquidity ?? 0),
          closeTime: m.closeTime ? new Date(m.closeTime).toISOString() : undefined,
          outcome: m.resolution || undefined,
          rulesText: m.textDescription ?? '',
          sourceUrl: m.url || `https://manifold.markets/${m.slug ?? ''}`,
          tags: ['#confidence', '#prediction-market', '#manifold'],
          provenance,
        }));
    } catch {
      return [];
    }
  }

  async query(request: ObservationQuery, signal?: AbortSignal): Promise<SeriesFrame> {
    const ds =
      this.datasets.find((d) => d.id === request.datasetId || d.id === request.selector) ??
      this.datasets[0];
    if (!ds) throw new Error(`Manifold dataset not found: ${request.selector}`);

    let samples: TimePoint[] = [];
    let usedFallback = false;
    let sourceUrl = ds.sourceUrl;

    try {
      const live = await fetchManifoldHistory(ds.series || ds.dataset, this.fetchImpl, signal);
      samples = live.samples;
      sourceUrl = live.sourceUrl;
    } catch {
      const snap = await fetchSnapshotFallback(ds, this.fetchImpl, this.snapshotBaseUrl, signal);
      samples = snap && snap.length > 0 ? snap : generateDeterministicFallbackSeries(ds, 60);
      usedFallback = true;
    }

    const provenance = buildProvenance(
      [{ kind: usedFallback ? 'snapshot' : 'manifold', datasource: 'Manifold', query: ds.series ?? ds.dataset, sourceUrl }],
      ds.id,
      { fallback: usedFallback },
    );

    const series: MetricSeries = {
      id: ds.id,
      name: ds.id,
      samples,
      labels: { provider: 'Manifold', market: ds.series ?? ds.dataset, country: ds.geography ?? 'GLOBAL' },
      tags: ds.tags,
      unit: 'probability',
      metricType: 'gauge',
      scope: { provider: 'Manifold', market: ds.series ?? ds.dataset, country: ds.geography },
      provenance,
    };

    return buildSeriesFrame([series], provenance, 3600);
  }
}
