import {
  R_PACKAGE_VERSION,
  randomId,
  type AlertInboxItem,
  type AppConfig,
  type BaselineResult,
  type CatalogConfigState,
  type CatalogDataset,
  type CorrelationMatch,
  type CustomCatalogEntry,
  type Dashboard,
  type DataLoadLogEntry,
  type DataSource,
  type DependencyGraph,
  type DetectionEvent,
  type DetectorSpec,
  type Event,
  type EventRelativeResult,
  type Expr,
  type ForecastObservation,
  type ForecastQuery,
  type GcxStatus,
  type MetricCatalogEntry,
  type MetricSeries,
  type MetricSetDefinition,
  type MonitorDefinition,
  type MonitorRun,
  type MonitorSummaryStats,
  type Provenance,
  type QueryPlan,
  type RegisterMetricByUrlInput,
  type RegisterMetricByUrlResult,
  type RuntimeMode,
  type StatisticalRegister,
  type Tag,
  type TagInspection,
  type WorkspaceFile,
  type WorldFrame,
} from '@observatory/shared';
import { DemoGrafanaSource } from '@observatory/gcx-adapter/demo';
import {
  SourceRegistry,
  type CustomAdapterKind,
  type CustomSeriesPreviewResult,
  type DiscoveredDataset,
  type DiscoveredProvider,
  type DiscoveryResult,
  type UploadedDatasetInput,
} from '@observatory/sources';
import { planExpression, seriesFramesToWorldFrame } from '@observatory/query-planner';
import {
  computeBaseline,
  computeEventRelative,
  computeStatisticalRegister,
  correlateSeries,
  runDetector,
} from '@observatory/register-runtime';
import { buildDependencyGraph, TagGraph } from '@observatory/workspace';
import { MonitorEngine } from '@observatory/monitor-runtime';
import { BrowserObservatoryStore } from './browser-store';
import { BrowserWorkspaceFiles, type SerializedOdpkg } from './browser-workspace';
import { duckdbBridge } from './duckdb-bridge';

// Bundle the R `observatory` package directly as static assets (no /api/r-package server needed)
import rWorldFrame from '../../../../r/R/world_frame.R?raw';
import rExpressions from '../../../../r/R/expressions.R?raw';
import rRegisters from '../../../../r/R/registers.R?raw';
import rStatistics from '../../../../r/R/statistics.R?raw';
import rWorldSources from '../../../../r/R/world_sources.R?raw';
import rForecasts from '../../../../r/R/forecasts.R?raw';

export const BUNDLED_R_PACKAGE = [
  rWorldFrame,
  rExpressions,
  rRegisters,
  rStatistics,
  rWorldSources,
  rForecasts,
].join('\n\n');

export interface PlannerExecuteResponse {
  plan: QueryPlan;
  worldFrame: WorldFrame;
  registers: StatisticalRegister[];
  baselines: BaselineResult[];
  detections: DetectionEvent[];
  events?: Event[];
  loadEvents?: DataLoadLogEntry[];
}

export interface MonitorWithSummary extends MonitorDefinition {
  summary: MonitorSummaryStats;
}

export interface MonitorDetailResponse {
  monitor: MonitorDefinition;
  runs: MonitorRun[];
  detections: DetectionEvent[];
  summary: MonitorSummaryStats;
  plan: QueryPlan;
  series: MetricSeries[];
  baselines: BaselineResult[];
}

export interface HealthResponse {
  ok: boolean;
  mode: 'demo' | 'gcx';
  runtimeMode: RuntimeMode;
  bridgeUrl?: string;
  gcx: GcxStatus;
  store: {
    registers: number;
    monitors: number;
    monitorRuns: number;
    detections: number;
    unackedAlerts: number;
    provenanceRecords: number;
    cachedQueries: number;
  };
  timestamp: string;
}

export interface ObservatoryRuntime {
  readonly runtimeMode: RuntimeMode;
  health(): Promise<HealthResponse>;
  getConfig(): Promise<AppConfig>;
  updateConfig(patch: Partial<AppConfig>): Promise<AppConfig>;
  detectGcx(binary?: string): Promise<GcxStatus>;
  getRPackage(): Promise<{ version: string; combined: string }>;
  listDatasources(): Promise<{ mode: string; datasources: DataSource[] }>;
  listMetrics(): Promise<{ mode: string; metrics: MetricCatalogEntry[] }>;
  listEvents(selector?: string, start?: string, end?: string): Promise<{ events: Event[] }>;
  executePlan(body: {
    ast: Expr;
    start?: string;
    end?: string;
    step?: string;
    includeBaseline?: boolean;
    includeDetections?: boolean;
    detector?: DetectorSpec;
    preferSnapshot?: boolean;
  }): Promise<PlannerExecuteResponse>;
  listTags(): Promise<{ tags: Tag[] }>;
  inspectTag(id: string): Promise<TagInspection>;
  listWorkspaceFiles(): Promise<{ files: WorkspaceFile[] }>;
  saveWorkspaceFile(path: string, content: string): Promise<{ file: WorkspaceFile; dag: DependencyGraph }>;
  deleteWorkspaceFile(path: string): Promise<{ deleted: boolean }>;
  getDag(): Promise<{ dag: DependencyGraph }>;
  listRegisters(): Promise<{ registers: StatisticalRegister[] }>;
  correlate(body: {
    targetMetric: string;
    service?: string;
    start?: string;
    end?: string;
    maxLagMinutes?: number;
  }): Promise<{ target: string; matches: CorrelationMatch[] }>;
  eventRelative(body: {
    metric: string;
    service?: string;
    eventTag: string;
    beforeMinutes?: number;
    afterMinutes?: number;
    start?: string;
    end?: string;
  }): Promise<{ result: EventRelativeResult }>;
  listDashboards(): Promise<{ dashboards: Dashboard[] }>;
  saveDashboard(dashboard: Dashboard): Promise<{ dashboard: Dashboard }>;
  listMonitors(): Promise<{ monitors: MonitorWithSummary[] }>;
  createMonitor(payload: Partial<MonitorDefinition>): Promise<{ monitor: MonitorDefinition; summary: MonitorSummaryStats }>;
  deleteMonitor(id: string): Promise<{ deleted: boolean }>;
  runMonitor(id: string): Promise<{ evaluation: unknown; summary: MonitorSummaryStats }>;
  getMonitorDetail(id: string): Promise<MonitorDetailResponse>;
  setDetectionFeedback(
    eventId: string,
    feedback: 'true_positive' | 'false_positive' | 'unreviewed',
  ): Promise<{ event: DetectionEvent; summary: MonitorSummaryStats }>;
  listAlertInbox(): Promise<{ alerts: AlertInboxItem[] }>;
  acknowledgeAlert(id: string): Promise<{ alert: AlertInboxItem }>;
  listProvenance(): Promise<{ records: Provenance[] }>;
  listCatalogDatasets?(filter?: {
    query?: string;
    tag?: string;
    provider?: string;
    worldId?: string;
    setId?: string;
  }): Promise<{ datasets: CatalogDataset[] }>;
  listMetricSets?(): Promise<{ sets: MetricSetDefinition[]; config: CatalogConfigState }>;
  updateCatalogConfig?(config: CatalogConfigState): Promise<{ sets: MetricSetDefinition[]; config: CatalogConfigState }>;
  addCustomCatalogEntry?(entry: CustomCatalogEntry): Promise<{ sets: MetricSetDefinition[]; config: CatalogConfigState }>;
  registerMetricByUrl?(input: RegisterMetricByUrlInput): Promise<RegisterMetricByUrlResult>;
  removeCustomCatalogEntry?(id: string): Promise<{ sets: MetricSetDefinition[]; config: CatalogConfigState }>;
  discoverSeries?(opts: {
    adapter: CustomAdapterKind;
    query?: string;
    provider?: string;
    dataset?: string;
    category?: string;
  }): Promise<DiscoveryResult>;
  listDbnomicsProviders?(): Promise<{ providers: DiscoveredProvider[]; source: 'live' | 'directory' }>;
  listDbnomicsDatasets?(
    provider: string,
    query?: string,
  ): Promise<{ datasets: DiscoveredDataset[]; source: 'live' | 'directory'; notice?: string }>;
  listDbnomicsSeries?(provider: string, dataset: string, query?: string): Promise<DiscoveryResult>;
  previewCustomEntry?(entry: CustomCatalogEntry): Promise<CustomSeriesPreviewResult>;
  listForecasts?(query?: ForecastQuery): Promise<{ forecasts: ForecastObservation[] }>;
  uploadDataset?(input: UploadedDatasetInput): Promise<{ dataset: CatalogDataset }>;
  exportOdpkg?(meta: { id: string; title: string; description?: string; tags?: string[] }): Promise<SerializedOdpkg>;
  importOdpkg?(pkg: SerializedOdpkg): Promise<{ importedFiles: number }>;
  clearCache?(includePinned?: boolean): Promise<void>;
}

const LEGACY_DEMO_MONITOR_IDS = ['mon-checkout-latency', 'mon-capacity-pressure', 'mon-queue-surge'];

function seedDefaultMonitors(store: BrowserObservatoryStore): void {
  for (const legacyId of LEGACY_DEMO_MONITOR_IDS) {
    if (store.getMonitor(legacyId)) {
      store.deleteMonitor(legacyId);
    }
  }
  if (store.listMonitors().length > 0) return;
  const now = new Date().toISOString();

  const defaults: MonitorDefinition[] = [
    {
      id: 'mon-wti-crude-regime',
      name: 'WTI Crude Oil Regime Deviation',
      description: 'Detects sustained deviations in WTI crude oil spot price against its robust historical baseline.',
      sourceFile: 'monitor/macro-regime-watch.R',
      rCode: `oil <- measurements("wti_crude_oil_price")

monitor(
  oil |> anomaly(detector = baseline_deviation(2.3)),
  name = "WTI Crude Oil Regime Deviation",
  cadence = "300s"
)`,
      expressionAst: {
        kind: 'MetricExpr',
        selector: 'wti_crude_oil_price',
      },
      detector: { kind: 'baseline_deviation', sigma: 2.3 },
      cadenceSeconds: 300,
      lookback: 'now-90d',
      enabled: true,
      alertPolicy: { minSeverity: 0.65, debounceMinutes: 30, route: 'inbox' },
      tags: ['#energy', '#oil', '#economy'],
      lastState: 'never_run',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'mon-gdelt-inflation-surge',
      name: 'GDELT Inflation Media Attention Surge',
      description: 'Monitors global news coverage volume around inflation and recession for robust z-score spikes.',
      sourceFile: 'monitor/macro-regime-watch.R',
      rCode: `media <- measurements("gdelt_inflation_attention")

monitor(
  media |> anomaly(detector = zscore(2.5)),
  name = "GDELT Inflation Media Attention Surge",
  cadence = "300s"
)`,
      expressionAst: {
        kind: 'MetricExpr',
        selector: 'gdelt_inflation_attention',
      },
      detector: { kind: 'robust_zscore', threshold: 2.5 },
      cadenceSeconds: 300,
      lookback: 'now-90d',
      enabled: true,
      alertPolicy: { minSeverity: 0.6, debounceMinutes: 30, route: 'inbox' },
      tags: ['#media-attention', '#inflation', '#recession'],
      lastState: 'never_run',
      createdAt: now,
      updatedAt: now,
    },
  ];

  for (const m of defaults) {
    store.upsertMonitor(m);
  }
}

const BROWSER_PROXY_HOSTS: Array<{ origin: string; prefix: string }> = [
  { origin: 'https://api.gdeltproject.org', prefix: '/proxy/gdelt' },
  { origin: 'https://gamma-api.polymarket.com', prefix: '/proxy/polymarket' },
  { origin: 'https://clob.polymarket.com', prefix: '/proxy/polymarket-clob' },
  { origin: 'https://api.elections.kalshi.com', prefix: '/proxy/kalshi' },
  { origin: 'https://query1.finance.yahoo.com', prefix: '/proxy/yahoo' },
  { origin: 'https://stooq.com', prefix: '/proxy/stooq' },
];

const DEFAULT_BROWSER_FETCH_TIMEOUT_MS = 8_000;

async function fetchWithTimeout(
  baseFetch: typeof fetch,
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  timeoutMs: number,
): Promise<Response> {
  if (typeof AbortController === 'undefined' || timeoutMs <= 0) {
    return baseFetch(input, init);
  }
  const controller = new AbortController();
  const upstreamSignal = init?.signal;
  if (upstreamSignal) {
    if (upstreamSignal.aborted) {
      controller.abort(upstreamSignal.reason);
    } else {
      upstreamSignal.addEventListener('abort', () => controller.abort(upstreamSignal.reason), { once: true });
    }
  }
  const timer = setTimeout(() => {
    controller.abort(new Error(`Request timed out after ${timeoutMs}ms`));
  }, timeoutMs);
  try {
    return await baseFetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Browser fetch wrapper that routes non-CORS public data APIs (GDELT, Polymarket,
 * Kalshi, Yahoo Finance, Stooq) through same-origin `/proxy/<service>/*` behaviors
 * served by CloudFront (terraform/cloudfront.tf) and Vite dev server (vite.config.ts),
 * and enforces a bounded timeout so hung upstream APIs fall back cleanly to snapshots.
 */
function createProxiedBrowserFetch(): typeof fetch {
  const baseFetch = globalThis.fetch.bind(globalThis);
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const isHttpBrowser = typeof window !== 'undefined' && /^https?:$/.test(window.location.protocol);

    if (isHttpBrowser) {
      const rule = BROWSER_PROXY_HOSTS.find((r) => rawUrl.startsWith(r.origin));
      if (rule) {
        const proxiedUrl = `${rule.prefix}${rawUrl.slice(rule.origin.length)}`;
        const res = await fetchWithTimeout(baseFetch, proxiedUrl, init, DEFAULT_BROWSER_FETCH_TIMEOUT_MS);
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        // CloudFront SPA fallback rewrites unknown paths to /index.html (200 text/html).
        // Detect that cleanly so callers get an actionable message instead of a JSON parse error.
        if (res.ok && ct.includes('text/html') && !rawUrl.includes('format=html')) {
          throw new Error(
            `Same-origin proxy ${rule.prefix} is not deployed yet on this origin (received SPA index.html). Run "terraform apply" in terraform/ to enable CloudFront CORS proxying for ${rule.origin.replace('https://', '')}.`,
          );
        }
        return res;
      }
    }

    return fetchWithTimeout(baseFetch, input, init, DEFAULT_BROWSER_FETCH_TIMEOUT_MS);
  };
}

/**
 * 100% browser-side Observatory runtime — requires zero backend server.
 */
export class BrowserRuntime implements ObservatoryRuntime {
  readonly runtimeMode: RuntimeMode = 'browser';
  readonly store = new BrowserObservatoryStore();
  readonly workspace = new BrowserWorkspaceFiles();
  readonly sourceRegistry: SourceRegistry;
  private readonly demoSource = new DemoGrafanaSource();
  private readonly monitorEngine: MonitorEngine;
  private config: AppConfig;
  private initPromise: Promise<void> | null = null;
  private readonly inFlightDatasets = new Map<
    string,
    Promise<Awaited<ReturnType<SourceRegistry['queryDataset']>>>
  >();

  constructor() {
    this.config = {
      mode: 'demo',
      defaultDatasource: 'prom-prod',
      workspaceDir: 'browser://observatory',
      schedulerEnabled: false,
    };
    this.sourceRegistry = new SourceRegistry({
      fetchImpl: createProxiedBrowserFetch(),
      parquetQueryFn: (url, opts) => duckdbBridge.queryParquetUrl(url, opts),
    });
    this.monitorEngine = new MonitorEngine(
      this.demoSource,
      this.store,
      () => this.workspace.loadTags(),
      this.sourceRegistry,
    );
  }

  private async ensureReady(): Promise<void> {
    if (this.initPromise) return this.initPromise;
    this.initPromise = (async () => {
      await Promise.all([this.store.hydrate(), this.workspace.hydrate()]);
      const savedCfg = this.store.getConfig();
      if (savedCfg) {
        this.config = { ...this.config, ...savedCfg, mode: 'demo' };
      }
      const savedCatalogCfg = this.store.getCatalogConfig();
      if (savedCatalogCfg) {
        this.sourceRegistry.updateCatalogConfig(savedCatalogCfg);
      }
      seedDefaultMonitors(this.store);
    })();
    return this.initPromise;
  }

  private async warmInitialMonitors(): Promise<void> {
    const neverRun = this.store.listMonitors().filter((m) => m.lastState === 'never_run');
    if (neverRun.length === 0) return;
    await Promise.allSettled(neverRun.map((mon) => this.monitorEngine.evaluateMonitor(mon.id)));
  }

  private getTagGraph(): TagGraph {
    return new TagGraph(this.workspace.loadTags());
  }

  async health(): Promise<HealthResponse> {
    await this.ensureReady();
    return {
      ok: true,
      mode: 'demo',
      runtimeMode: 'browser',
      gcx: {
        available: false,
        error: 'Running in static Browser PWA mode (no local gcx companion connected).',
      },
      store: this.store.getStats(),
      timestamp: new Date().toISOString(),
    };
  }

  async getConfig(): Promise<AppConfig> {
    await this.ensureReady();
    return { ...this.config };
  }

  async updateConfig(patch: Partial<AppConfig>): Promise<AppConfig> {
    await this.ensureReady();
    this.config = { ...this.config, ...patch, mode: 'demo' };
    this.store.saveConfig(this.config);
    return { ...this.config };
  }

  async detectGcx(): Promise<GcxStatus> {
    return {
      available: false,
      error: 'gcx requires an optional local Node companion bridge.',
    };
  }

  async getRPackage(): Promise<{ version: string; combined: string }> {
    return {
      version: R_PACKAGE_VERSION,
      combined: BUNDLED_R_PACKAGE,
    };
  }

  async listDatasources(): Promise<{ mode: string; datasources: DataSource[] }> {
    await this.ensureReady();
    const sets = this.sourceRegistry.getMetricSets();
    const enabledAdapters = new Set(sets.filter((s) => s.enabled).map((s) => s.adapter));
    const datasources: DataSource[] = [
      { uid: 'dbnomics', name: 'DBnomics (BLS / FED / WB / EIA)', type: 'http-json', url: 'https://api.db.nomics.world/v22', isDefault: true },
      { uid: 'owid', name: 'Our World in Data (Grapher / Parquet)', type: 'owid-csv', url: 'https://ourworldindata.org/grapher', isDefault: false },
      { uid: 'gdelt', name: 'GDELT 2.0 DOC API', type: 'gdelt-doc', url: 'https://api.gdeltproject.org/api/v2/doc/doc', isDefault: false },
      { uid: 'polymarket', name: 'Polymarket Gamma API', type: 'prediction-market', url: 'https://gamma-api.polymarket.com', isDefault: false },
      { uid: 'kalshi', name: 'Kalshi Public Markets API', type: 'prediction-market', url: 'https://api.elections.kalshi.com', isDefault: false },
    ].filter((d) => enabledAdapters.has(d.uid as 'dbnomics'));
    return { mode: 'browser', datasources };
  }

  async listMetrics(): Promise<{ mode: string; metrics: MetricCatalogEntry[] }> {
    await this.ensureReady();
    const datasets = await this.sourceRegistry.listDatasets();
    const datasetMetrics: MetricCatalogEntry[] = datasets.map((ds) => ({
      name: ds.id,
      title: ds.title,
      description: ds.description,
      metricType: ds.metricType ?? 'gauge',
      unit: ds.unit,
      tags: ds.tags,
      labels: ds.dimensions,
      services: ds.countries ?? (ds.geography ? [ds.geography] : [ds.provider]),
      datasource: ds.adapter,
      provider: ds.provider,
      setId: ds.setId ?? 'custom-catalog',
      setName: ds.setName ?? ds.provider,
      seriesCount: ds.seriesMembers?.length ?? ds.countries?.length ?? 1,
      frequency: ds.frequency,
    }));
    return { mode: 'browser', metrics: datasetMetrics };
  }

  async listEvents(selector = '*', start = 'now-6h', end = 'now'): Promise<{ events: Event[] }> {
    await this.ensureReady();
    const worldEvents = await this.sourceRegistry.queryEvents({ selector, start, end });
    return {
      events: worldEvents.sort((a, b) => b.start.localeCompare(a.start)),
    };
  }

  async executePlan(body: {
    ast: Expr;
    start?: string;
    end?: string;
    step?: string;
    includeBaseline?: boolean;
    includeDetections?: boolean;
    detector?: DetectorSpec;
    preferSnapshot?: boolean;
  }): Promise<PlannerExecuteResponse> {
    await this.ensureReady();
    const [catalog, datasets] = await Promise.all([
      this.demoSource.listMetricCatalog(),
      this.sourceRegistry.listDatasets(),
    ]);
    const tags = this.workspace.loadTags();
    const plan = planExpression(body.ast, {
      catalog,
      datasets,
      tags,
      defaultDatasource: this.config.defaultDatasource,
      defaultStart: body.start ?? 'now-1h',
      defaultEnd: body.end ?? 'now',
      defaultStep: body.step ?? '30s',
    });

    if (plan.mode === 'events') {
      const q = plan.pushedQueries[0];
      const { events } = await this.listEvents(q?.metricName ?? '*', q?.start, q?.end);
      const wf: WorldFrame = {
        id: `wf_${plan.cacheKey}`,
        schema: [
          { name: 'timestamp', type: 'timestamp' },
          { name: 'time', type: 'string' },
          { name: 'title', type: 'string' },
          { name: 'tags', type: 'string' },
          { name: 'severity', type: 'number' },
          { name: 'probability', type: 'number' },
        ],
        rows: events.map((ev) => ({
          timestamp: Date.parse(ev.start),
          time: ev.start,
          title: ev.title,
          tags: ev.tags.join(', '),
          severity: ev.severity ?? 0.5,
          probability: ev.probability,
        })),
        tags: plan.resolvedTags,
        scope: {},
        source: {
          id: randomId(),
          source: [{ kind: 'demo-synthetic', query: q?.promql ?? 'events(*)' }],
          expressionId: plan.cacheKey,
          expressionVersion: '1',
          evaluatedAt: new Date().toISOString(),
          runtimeVersion: '0.1.0',
          parameters: {},
        },
        derivation: body.ast,
        semanticType: 'event_frame',
        diagnostics: plan.diagnostics,
      };
      return { plan, worldFrame: wf, registers: [], baselines: [], detections: [], events };
    }

    const loadEvents: DataLoadLogEntry[] = [];
    const frames = await Promise.all(
      plan.pushedQueries.map(async (q) => {
        const qStart = performance.now();
        if (q.datasetId) {
          const dsMeta = datasets.find((d) => d.id === q.datasetId);
          const cacheKey = `ds:${q.datasetId}:${q.start}:${q.end}`;
          const cacheTtlSeconds = 300;
          const cached = this.store.getCached<Awaited<ReturnType<SourceRegistry['queryDataset']>>>(cacheKey);
          if (cached) {
            const sampleCount = cached.series.reduce((acc, s) => acc + s.samples.length, 0);
            const url = cached.provenance?.source?.[0]?.sourceUrl || dsMeta?.sourceUrl || q.promql;
            loadEvents.push({
              datasetId: q.datasetId,
              adapter: dsMeta?.adapter ?? 'catalog',
              url,
              operation: 'cache-hit (store)',
              cacheStatus: 'hit',
              cacheKey,
              cacheTtlSeconds,
              seriesCount: cached.series.length,
              sampleCount,
              durationMs: Math.round(performance.now() - qStart),
            });
            return cached;
          }
          let pending = this.inFlightDatasets.get(cacheKey);
          if (!pending) {
            pending = this.sourceRegistry
              .queryDataset({
                selector: q.metricName,
                datasetId: q.datasetId,
                start: q.start,
                end: q.end,
                step: q.step,
                preferSnapshot: body.preferSnapshot,
              })
              .finally(() => {
                this.inFlightDatasets.delete(cacheKey);
              });
            this.inFlightDatasets.set(cacheKey, pending);
          }
          const dsFrame = await pending;
          if (dsFrame) {
            this.store.setCached(cacheKey, dsFrame, cacheTtlSeconds);
            const sampleCount = dsFrame.series.reduce((acc, s) => acc + s.samples.length, 0);
            const url = dsFrame.provenance?.source?.[0]?.sourceUrl || dsMeta?.sourceUrl || q.promql;
            const usedFallback =
              Boolean(dsFrame.provenance?.parameters?.fallback) ||
              dsFrame.provenance?.source?.some((s) => s.kind === 'snapshot');
            const operation =
              dsMeta?.adapter === 'synthetic'
                ? 'synthetic-local'
                : usedFallback
                  ? 'live-fetch -> snapshot/fallback'
                  : 'live-fetch (network)';
            loadEvents.push({
              datasetId: q.datasetId,
              adapter: dsMeta?.adapter ?? 'catalog',
              url,
              operation,
              cacheStatus: 'miss',
              cacheKey,
              cacheTtlSeconds,
              seriesCount: dsFrame.series.length,
              sampleCount,
              durationMs: Math.round(performance.now() - qStart),
            });
            return dsFrame;
          }
        }
        const demoFrame =
          plan.mode === 'traceql'
            ? await this.demoSource.queryTraceMetrics({
                expr: q.promql,
                datasource: q.datasource,
                start: q.start,
                end: q.end,
                step: q.step,
              })
            : await this.demoSource.queryMetrics({
                expr: q.promql,
                datasource: q.datasource,
                start: q.start,
                end: q.end,
                step: q.step,
              });
        const sampleCount = demoFrame.series.reduce((acc, s) => acc + s.samples.length, 0);
        loadEvents.push({
          datasetId: q.metricName || q.promql,
          adapter: 'demo',
          url: `demo://${q.datasource || 'prometheus'}/${q.promql}`,
          operation: 'demo-local',
          cacheStatus: 'bypass',
          seriesCount: demoFrame.series.length,
          sampleCount,
          durationMs: Math.round(performance.now() - qStart),
        });
        return demoFrame;
      }),
    );

    const worldFrame = seriesFramesToWorldFrame(frames, plan);
    this.store.recordProvenance(worldFrame.source);

    const allSeries = worldFrame.series ?? [];
    const registers: StatisticalRegister[] = [];
    const baselines: BaselineResult[] = [];
    const detections: DetectionEvent[] = [];

    for (const s of allSeries) {
      const reg = computeStatisticalRegister(s, body.start ?? '1h');
      this.store.upsertRegister(reg);
      registers.push(reg);
      if (body.includeBaseline !== false) {
        baselines.push(computeBaseline(s, { seasonal: 'daily' }));
      }
      if (body.includeDetections !== false) {
        const det = body.detector ?? { kind: 'baseline_deviation', sigma: 2.3 };
        detections.push(...runDetector(s, det, { monitorId: 'ad-hoc', monitorName: 'Interactive Explorer' }));
      }
    }

    return { plan, worldFrame, registers, baselines, detections, loadEvents };
  }

  async listTags(): Promise<{ tags: Tag[] }> {
    await this.ensureReady();
    return { tags: this.workspace.loadTags() };
  }

  async inspectTag(id: string): Promise<TagInspection> {
    await this.ensureReady();
    const tg = this.getTagGraph();
    const tag = tg.get(id);
    if (!tag) throw new Error(`Tag not found: ${id}`);
    const [{ metrics: catalog }, { events }] = await Promise.all([
      this.listMetrics(),
      this.listEvents(id, 'now-24h', 'now'),
    ]);
    const normId = id.toLowerCase();
    return {
      tag,
      ancestors: tg.getAncestors(id),
      children: tg.getChildren(id),
      neighbors: tg.getNeighbors(id, 6),
      metrics: catalog.filter((m) => m.tags.some((t) => t.toLowerCase() === normId)),
      registers: this.store.listRegisters().filter((r) => r.tags.some((t) => t.toLowerCase() === normId)),
      monitors: this.store.listMonitors().filter((m) => m.tags.some((t) => t.toLowerCase() === normId)),
      recentEvents: events,
    };
  }

  async listWorkspaceFiles(): Promise<{ files: WorkspaceFile[] }> {
    await this.ensureReady();
    return { files: this.workspace.listFiles() };
  }

  async saveWorkspaceFile(path: string, content: string): Promise<{ file: WorkspaceFile; dag: DependencyGraph }> {
    await this.ensureReady();
    const file = this.workspace.writeFile(path, content);
    const dag = buildDependencyGraph(this.workspace.listFiles());
    return { file, dag };
  }

  async deleteWorkspaceFile(path: string): Promise<{ deleted: boolean }> {
    await this.ensureReady();
    return { deleted: this.workspace.deleteFile(path) };
  }

  async getDag(): Promise<{ dag: DependencyGraph }> {
    await this.ensureReady();
    return { dag: buildDependencyGraph(this.workspace.listFiles()) };
  }

  async listRegisters(): Promise<{ registers: StatisticalRegister[] }> {
    await this.ensureReady();
    return { registers: this.store.listRegisters() };
  }

  async correlate(body: {
    targetMetric: string;
    service?: string;
    start?: string;
    end?: string;
    maxLagMinutes?: number;
  }): Promise<{ target: string; matches: CorrelationMatch[] }> {
    await this.ensureReady();
    const datasets = await this.sourceRegistry.listDatasets();
    const targetDs = datasets.find((d) => d.id === body.targetMetric) ?? datasets[0];
    if (!targetDs) return { target: body.targetMetric, matches: [] };
    const targetFrame = await this.sourceRegistry.queryDataset({
      selector: targetDs.id,
      datasetId: targetDs.id,
      start: body.start,
      end: body.end,
    });
    const targetSeries = targetFrame?.series[0];
    if (!targetSeries) return { target: body.targetMetric, matches: [] };

    const peers = datasets
      .filter((d) => d.id !== targetDs.id && d.frequency === targetDs.frequency)
      .slice(0, 8);
    const candidateFrames = await Promise.all(
      peers.map((d) =>
        this.sourceRegistry
          .queryDataset({ selector: d.id, datasetId: d.id, start: body.start, end: body.end })
          .catch(() => null),
      ),
    );
    const candidates = candidateFrames.flatMap((f) => f?.series ?? []);
    const matches = correlateSeries(targetSeries, candidates, { maxLagMinutes: body.maxLagMinutes ?? 10 });
    return { target: body.targetMetric, matches };
  }

  async eventRelative(body: {
    metric: string;
    service?: string;
    eventTag: string;
    beforeMinutes?: number;
    afterMinutes?: number;
    start?: string;
    end?: string;
  }): Promise<{ result: EventRelativeResult }> {
    await this.ensureReady();
    const start = body.start ?? 'now-24h';
    const end = body.end ?? 'now';
    const [frame, events] = await Promise.all([
      this.sourceRegistry.queryDataset({ selector: body.metric, datasetId: body.metric, start, end }),
      this.sourceRegistry.queryEvents({ selector: body.eventTag, start, end }),
    ]);
    const series = frame?.series[0];
    if (!series) throw new Error(`No series found for ${body.metric}`);
    const result = computeEventRelative(series, events, {
      eventTag: body.eventTag,
      beforeMinutes: body.beforeMinutes ?? 10,
      afterMinutes: body.afterMinutes ?? 15,
    });
    return { result };
  }

  async listDashboards(): Promise<{ dashboards: Dashboard[] }> {
    await this.ensureReady();
    return { dashboards: this.workspace.loadDashboards() };
  }

  async saveDashboard(dashboard: Dashboard): Promise<{ dashboard: Dashboard }> {
    await this.ensureReady();
    return { dashboard: this.workspace.saveDashboard(dashboard) };
  }

  async listMonitors(): Promise<{ monitors: MonitorWithSummary[] }> {
    await this.ensureReady();
    void this.warmInitialMonitors();
    const monitors = this.store.listMonitors().map((m) => ({
      ...m,
      summary: this.monitorEngine.summarizeMonitor(m.id),
    }));
    return { monitors };
  }

  async createMonitor(
    payload: Partial<MonitorDefinition>,
  ): Promise<{ monitor: MonitorDefinition; summary: MonitorSummaryStats }> {
    await this.ensureReady();
    const now = new Date().toISOString();
    const mon: MonitorDefinition = {
      id: payload.id || `mon-${randomId().slice(0, 8)}`,
      name: payload.name || 'Untitled Monitor',
      description: payload.description,
      sourceFile: payload.sourceFile,
      rCode: payload.rCode || '',
      expressionAst: payload.expressionAst ?? {
        kind: 'MetricExpr',
        selector: 'us_cpi_all_items',
      },
      detector: payload.detector ?? { kind: 'baseline_deviation', sigma: 2.5 },
      cadenceSeconds: payload.cadenceSeconds ?? 60,
      lookback: payload.lookback ?? 'now-1h',
      enabled: payload.enabled ?? true,
      alertPolicy: payload.alertPolicy ?? { minSeverity: 0.65, debounceMinutes: 10, route: 'inbox' },
      tags: payload.tags ?? [],
      lastState: 'never_run',
      createdAt: now,
      updatedAt: now,
    };
    this.store.upsertMonitor(mon);
    try {
      await this.monitorEngine.evaluateMonitor(mon.id);
    } catch {
      // Non-fatal
    }
    const updated = this.store.getMonitor(mon.id) ?? mon;
    return { monitor: updated, summary: this.monitorEngine.summarizeMonitor(mon.id) };
  }

  async deleteMonitor(id: string): Promise<{ deleted: boolean }> {
    await this.ensureReady();
    this.store.deleteMonitor(id);
    return { deleted: true };
  }

  async runMonitor(id: string): Promise<{ evaluation: unknown; summary: MonitorSummaryStats }> {
    await this.ensureReady();
    const evaluation = await this.monitorEngine.evaluateMonitor(id);
    return { evaluation, summary: this.monitorEngine.summarizeMonitor(id) };
  }

  async getMonitorDetail(id: string): Promise<MonitorDetailResponse> {
    await this.ensureReady();
    const monitor = this.store.getMonitor(id);
    if (!monitor) throw new Error(`Monitor not found: ${id}`);
    const evalRes = await this.monitorEngine.evaluateMonitor(id);
    return {
      monitor: evalRes.monitor,
      runs: this.store.listMonitorRuns(id),
      detections: this.store.listDetectionEvents(id),
      summary: this.monitorEngine.summarizeMonitor(id),
      plan: evalRes.plan,
      series: evalRes.series,
      baselines: evalRes.baselines,
    };
  }

  async setDetectionFeedback(
    eventId: string,
    feedback: 'true_positive' | 'false_positive' | 'unreviewed',
  ): Promise<{ event: DetectionEvent; summary: MonitorSummaryStats }> {
    await this.ensureReady();
    const event = this.store.setDetectionFeedback(eventId, feedback);
    if (!event) throw new Error(`Detection event not found: ${eventId}`);
    return { event, summary: this.monitorEngine.summarizeMonitor(event.monitorId) };
  }

  async listAlertInbox(): Promise<{ alerts: AlertInboxItem[] }> {
    await this.ensureReady();
    return { alerts: this.store.listAlertInbox() };
  }

  async acknowledgeAlert(id: string): Promise<{ alert: AlertInboxItem }> {
    await this.ensureReady();
    const alert = this.store.acknowledgeAlert(id);
    if (!alert) throw new Error(`Alert not found: ${id}`);
    return { alert };
  }

  async listProvenance(): Promise<{ records: Provenance[] }> {
    await this.ensureReady();
    return { records: this.store.listRecentProvenance() };
  }

  async listCatalogDatasets(filter?: {
    query?: string;
    tag?: string;
    provider?: string;
    worldId?: string;
    setId?: string;
  }): Promise<{ datasets: CatalogDataset[] }> {
    await this.ensureReady();
    return { datasets: await this.sourceRegistry.listDatasets(filter) };
  }

  async listMetricSets(): Promise<{ sets: MetricSetDefinition[]; config: CatalogConfigState }> {
    await this.ensureReady();
    return {
      sets: this.sourceRegistry.getMetricSets(),
      config: this.sourceRegistry.getCatalogConfig(),
    };
  }

  async updateCatalogConfig(
    config: CatalogConfigState,
  ): Promise<{ sets: MetricSetDefinition[]; config: CatalogConfigState }> {
    await this.ensureReady();
    const sets = this.sourceRegistry.updateCatalogConfig(config);
    const saved = this.sourceRegistry.getCatalogConfig();
    this.store.saveCatalogConfig(saved);
    this.store.clearCache(false);
    return { sets, config: saved };
  }

  async addCustomCatalogEntry(
    entry: CustomCatalogEntry,
  ): Promise<{ sets: MetricSetDefinition[]; config: CatalogConfigState }> {
    await this.ensureReady();
    const sets = this.sourceRegistry.addCustomEntry(entry);
    const saved = this.sourceRegistry.getCatalogConfig();
    this.store.saveCatalogConfig(saved);
    return { sets, config: saved };
  }

  async registerMetricByUrl(input: RegisterMetricByUrlInput): Promise<RegisterMetricByUrlResult> {
    await this.ensureReady();
    const result = this.sourceRegistry.registerMetricByUrl(input);
    if (result.status === 'registered') {
      const saved = this.sourceRegistry.getCatalogConfig();
      this.store.saveCatalogConfig(saved);
    }
    return result;
  }

  async removeCustomCatalogEntry(
    id: string,
  ): Promise<{ sets: MetricSetDefinition[]; config: CatalogConfigState }> {
    await this.ensureReady();
    const sets = this.sourceRegistry.removeCustomEntry(id);
    const saved = this.sourceRegistry.getCatalogConfig();
    this.store.saveCatalogConfig(saved);
    return { sets, config: saved };
  }

  async discoverSeries(opts: {
    adapter: CustomAdapterKind;
    query?: string;
    provider?: string;
    dataset?: string;
    category?: string;
  }): Promise<DiscoveryResult> {
    await this.ensureReady();
    return this.sourceRegistry.discoverSeries(opts);
  }

  async listDbnomicsProviders(): Promise<{ providers: DiscoveredProvider[]; source: 'live' | 'directory' }> {
    await this.ensureReady();
    return this.sourceRegistry.listDbnomicsProviders();
  }

  async listDbnomicsDatasets(
    provider: string,
    query?: string,
  ): Promise<{ datasets: DiscoveredDataset[]; source: 'live' | 'directory'; notice?: string }> {
    await this.ensureReady();
    return this.sourceRegistry.listDbnomicsDatasets(provider, query);
  }

  async listDbnomicsSeries(provider: string, dataset: string, query?: string): Promise<DiscoveryResult> {
    await this.ensureReady();
    return this.sourceRegistry.listDbnomicsSeries(provider, dataset, query);
  }

  async previewCustomEntry(entry: CustomCatalogEntry): Promise<CustomSeriesPreviewResult> {
    await this.ensureReady();
    return this.sourceRegistry.previewCustomEntry(entry);
  }

  async listForecasts(query?: ForecastQuery): Promise<{ forecasts: ForecastObservation[] }> {
    await this.ensureReady();
    return { forecasts: await this.sourceRegistry.queryForecasts(query) };
  }

  async uploadDataset(input: UploadedDatasetInput): Promise<{ dataset: CatalogDataset }> {
    await this.ensureReady();
    const dataset = this.sourceRegistry.ingestUpload(input);
    return { dataset };
  }

  async exportOdpkg(meta: {
    id: string;
    title: string;
    description?: string;
    tags?: string[];
  }): Promise<SerializedOdpkg> {
    await this.ensureReady();
    return this.workspace.exportOdpkg(meta);
  }

  async importOdpkg(pkg: SerializedOdpkg): Promise<{ importedFiles: number }> {
    await this.ensureReady();
    const importedFiles = this.workspace.importOdpkg(pkg);
    return { importedFiles };
  }

  async clearCache(includePinned = false): Promise<void> {
    await this.ensureReady();
    this.store.clearCache(includePinned);
  }
}

async function reqJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed: ${res.status}`);
  }
  return data as T;
}

/**
 * Optional HTTP companion bridge runtime (connects to local `app-node` + `gcx` or user gateway).
 */
export class HttpBridgeRuntime implements ObservatoryRuntime {
  readonly runtimeMode: RuntimeMode = 'bridge';

  constructor(public readonly baseUrl: string) {}

  private url(path: string): string {
    return `${this.baseUrl.replace(/\/+$/, '')}${path}`;
  }

  async health(): Promise<HealthResponse> {
    const res = await reqJson<Omit<HealthResponse, 'runtimeMode' | 'bridgeUrl'>>(this.url('/api/health'));
    return { ...res, runtimeMode: 'bridge', bridgeUrl: this.baseUrl };
  }
  getConfig = () => reqJson<AppConfig>(this.url('/api/config'));
  updateConfig = (patch: Partial<AppConfig>) =>
    reqJson<AppConfig>(this.url('/api/config'), { method: 'PUT', body: JSON.stringify(patch) });
  detectGcx = (binary?: string) =>
    reqJson<GcxStatus>(this.url(`/api/gcx/status${binary ? `?binary=${encodeURIComponent(binary)}` : ''}`));
  getRPackage = async () => ({ version: R_PACKAGE_VERSION, combined: BUNDLED_R_PACKAGE });
  listDatasources = () => reqJson<{ mode: string; datasources: DataSource[] }>(this.url('/api/grafana/datasources'));
  listMetrics = () => reqJson<{ mode: string; metrics: MetricCatalogEntry[] }>(this.url('/api/grafana/metrics'));
  listEvents = (selector = '*', start = 'now-6h', end = 'now') =>
    reqJson<{ events: Event[] }>(
      this.url(
        `/api/grafana/events?selector=${encodeURIComponent(selector)}&start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`,
      ),
    );
  executePlan = (body: Parameters<ObservatoryRuntime['executePlan']>[0]) =>
    reqJson<PlannerExecuteResponse>(this.url('/api/planner/execute'), { method: 'POST', body: JSON.stringify(body) });
  listTags = () => reqJson<{ tags: Tag[] }>(this.url('/api/tags'));
  inspectTag = (id: string) => reqJson<TagInspection>(this.url(`/api/tags/inspect?id=${encodeURIComponent(id)}`));
  listWorkspaceFiles = () => reqJson<{ files: WorkspaceFile[] }>(this.url('/api/workspace/files'));
  saveWorkspaceFile = (path: string, content: string) =>
    reqJson<{ file: WorkspaceFile; dag: DependencyGraph }>(this.url('/api/workspace/file'), {
      method: 'PUT',
      body: JSON.stringify({ path, content }),
    });
  deleteWorkspaceFile = (path: string) =>
    reqJson<{ deleted: boolean }>(this.url(`/api/workspace/file?path=${encodeURIComponent(path)}`), {
      method: 'DELETE',
    });
  getDag = () => reqJson<{ dag: DependencyGraph }>(this.url('/api/workspace/dag'));
  listRegisters = () => reqJson<{ registers: StatisticalRegister[] }>(this.url('/api/registers'));
  correlate = (body: Parameters<ObservatoryRuntime['correlate']>[0]) =>
    reqJson<{ target: string; matches: CorrelationMatch[] }>(this.url('/api/analytics/correlate'), {
      method: 'POST',
      body: JSON.stringify(body),
    });
  eventRelative = (body: Parameters<ObservatoryRuntime['eventRelative']>[0]) =>
    reqJson<{ result: EventRelativeResult }>(this.url('/api/analytics/event-relative'), {
      method: 'POST',
      body: JSON.stringify(body),
    });
  listDashboards = () => reqJson<{ dashboards: Dashboard[] }>(this.url('/api/dashboards'));
  saveDashboard = (dashboard: Dashboard) =>
    reqJson<{ dashboard: Dashboard }>(this.url('/api/dashboards'), {
      method: 'PUT',
      body: JSON.stringify({ dashboard }),
    });
  listMonitors = () => reqJson<{ monitors: MonitorWithSummary[] }>(this.url('/api/monitors'));
  createMonitor = (payload: Partial<MonitorDefinition>) =>
    reqJson<{ monitor: MonitorDefinition; summary: MonitorSummaryStats }>(this.url('/api/monitors'), {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  deleteMonitor = (id: string) =>
    reqJson<{ deleted: boolean }>(this.url(`/api/monitors/${encodeURIComponent(id)}`), { method: 'DELETE' });
  runMonitor = (id: string) =>
    reqJson<{ evaluation: unknown; summary: MonitorSummaryStats }>(
      this.url(`/api/monitors/${encodeURIComponent(id)}/run`),
      { method: 'POST' },
    );
  getMonitorDetail = (id: string) =>
    reqJson<MonitorDetailResponse>(this.url(`/api/monitors/${encodeURIComponent(id)}/detail`));
  setDetectionFeedback = (eventId: string, feedback: 'true_positive' | 'false_positive' | 'unreviewed') =>
    reqJson<{ event: DetectionEvent; summary: MonitorSummaryStats }>(
      this.url(`/api/monitors/events/${encodeURIComponent(eventId)}/feedback`),
      { method: 'POST', body: JSON.stringify({ feedback }) },
    );
  listAlertInbox = () => reqJson<{ alerts: AlertInboxItem[] }>(this.url('/api/alerts/inbox'));
  acknowledgeAlert = (id: string) =>
    reqJson<{ alert: AlertInboxItem }>(this.url(`/api/alerts/inbox/${encodeURIComponent(id)}/ack`), {
      method: 'POST',
    });
  listProvenance = () => reqJson<{ records: Provenance[] }>(this.url('/api/provenance'));
}

const BRIDGE_STORAGE_KEY = 'observatory:bridge-url';

const browserRuntime = new BrowserRuntime();
let activeRuntime: ObservatoryRuntime = browserRuntime;

try {
  const savedBridge = typeof localStorage !== 'undefined' ? localStorage.getItem(BRIDGE_STORAGE_KEY) : null;
  if (savedBridge && savedBridge.trim()) {
    activeRuntime = new HttpBridgeRuntime(savedBridge.trim());
  }
} catch {
  // Ignore storage errors in sandboxed/incognito contexts
}

export function getActiveRuntime(): ObservatoryRuntime {
  return activeRuntime;
}

export function getBrowserRuntime(): BrowserRuntime {
  return browserRuntime;
}

export function setBridgeUrl(url: string | null): ObservatoryRuntime {
  const trimmed = url?.trim() || null;
  try {
    if (trimmed) localStorage.setItem(BRIDGE_STORAGE_KEY, trimmed);
    else localStorage.removeItem(BRIDGE_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
  activeRuntime = trimmed ? new HttpBridgeRuntime(trimmed) : browserRuntime;
  return activeRuntime;
}
