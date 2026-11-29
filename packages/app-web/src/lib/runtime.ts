import {
  R_PACKAGE_VERSION,
  randomId,
  type AlertInboxItem,
  type AppConfig,
  type BaselineResult,
  type CatalogDataset,
  type CorrelationMatch,
  type Dashboard,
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
  type MonitorDefinition,
  type MonitorRun,
  type MonitorSummaryStats,
  type Provenance,
  type QueryPlan,
  type RuntimeMode,
  type StatisticalRegister,
  type Tag,
  type TagInspection,
  type WorkspaceFile,
  type WorldFrame,
} from '@observatory/shared';
import { DemoGrafanaSource } from '@observatory/gcx-adapter/demo';
import { SourceRegistry, type UploadedDatasetInput } from '@observatory/sources';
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
  }): Promise<{ datasets: CatalogDataset[] }>;
  listForecasts?(query?: ForecastQuery): Promise<{ forecasts: ForecastObservation[] }>;
  uploadDataset?(input: UploadedDatasetInput): Promise<{ dataset: CatalogDataset }>;
  exportOdpkg?(meta: { id: string; title: string; description?: string; tags?: string[] }): Promise<SerializedOdpkg>;
  importOdpkg?(pkg: SerializedOdpkg): Promise<{ importedFiles: number }>;
  clearCache?(includePinned?: boolean): Promise<void>;
}

function seedDefaultMonitors(store: BrowserObservatoryStore): void {
  if (store.listMonitors().length > 0) return;
  const now = new Date().toISOString();

  const defaults: MonitorDefinition[] = [
    {
      id: 'mon-checkout-latency',
      name: 'Checkout Latency Tail Anomaly',
      description: 'Detects sustained checkout ingress latency deviations above daily robust baseline.',
      sourceFile: 'analysis/checkout-latency.R',
      rCode: `checkout_latency <- metrics("http_request_duration_seconds") |>
  where(service == "checkout") |>
  since("1h")

monitor(
  checkout_latency |>
    anomaly(detector = baseline_deviation(2.4) & quantile_exceedance(0.90)),
  name = "Checkout Latency Tail Anomaly",
  cadence = "60s"
)`,
      expressionAst: {
        kind: 'FilterExpr',
        predicates: [{ field: 'service', op: '=', value: 'checkout' }],
        input: {
          kind: 'MetricExpr',
          selector: 'http_request_duration_seconds',
          start: 'now-1h',
          end: 'now',
          step: '30s',
        },
      },
      detector: {
        kind: 'and',
        detectors: [
          { kind: 'baseline_deviation', sigma: 2.4 },
          { kind: 'quantile_exceedance', q: 0.9 },
        ],
      },
      cadenceSeconds: 60,
      lookback: 'now-1h',
      enabled: true,
      alertPolicy: { minSeverity: 0.65, debounceMinutes: 10, route: 'inbox' },
      tags: ['#latency', '#checkout', '#service-health'],
      lastState: 'never_run',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'mon-capacity-pressure',
      name: 'Checkout Capacity Pressure',
      description: 'Composed trend + quantile exceedance detector over container CPU rate.',
      sourceFile: 'monitor/capacity-pressure.R',
      rCode: `capacity_cpu <- metrics("container_cpu_usage_seconds_total") |>
  where(service == "checkout") |>
  rate("1m") |>
  since("1h")

monitor(
  capacity_cpu |> anomaly(detector = trend() & quantile_exceedance(0.90)),
  name = "Checkout Capacity Pressure",
  cadence = "60s"
)`,
      expressionAst: {
        kind: 'RateExpr',
        window: '1m',
        input: {
          kind: 'FilterExpr',
          predicates: [{ field: 'service', op: '=', value: 'checkout' }],
          input: {
            kind: 'MetricExpr',
            selector: 'container_cpu_usage_seconds_total',
            start: 'now-1h',
            end: 'now',
            step: '30s',
          },
        },
      },
      detector: {
        kind: 'and',
        detectors: [
          { kind: 'trend', minSlope: 0.004 },
          { kind: 'quantile_exceedance', q: 0.9 },
        ],
      },
      cadenceSeconds: 60,
      lookback: 'now-1h',
      enabled: true,
      alertPolicy: { minSeverity: 0.6, debounceMinutes: 10, route: 'inbox' },
      tags: ['#cpu', '#capacity-pressure', '#checkout'],
      lastState: 'never_run',
      createdAt: now,
      updatedAt: now,
    },
  ];

  for (const m of defaults) {
    store.upsertMonitor(m);
  }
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

  constructor() {
    this.config = {
      mode: 'demo',
      defaultDatasource: 'prom-prod',
      workspaceDir: 'browser://observatory',
      schedulerEnabled: false,
    };
    this.sourceRegistry = new SourceRegistry({
      parquetQueryFn: (url, opts) => duckdbBridge.queryParquetUrl(url, opts),
    });
    this.monitorEngine = new MonitorEngine(this.demoSource, this.store, () => this.workspace.loadTags());
  }

  private async ensureReady(): Promise<void> {
    if (this.initPromise) return this.initPromise;
    this.initPromise = (async () => {
      await Promise.all([this.store.hydrate(), this.workspace.hydrate()]);
      const savedCfg = this.store.getConfig();
      if (savedCfg) {
        this.config = { ...this.config, ...savedCfg, mode: 'demo' };
      }
      seedDefaultMonitors(this.store);
      // Run an initial pass on any never-run monitors so the Alert Inbox & Monitors view have live calibration data
      const neverRun = this.store.listMonitors().filter((m) => m.lastState === 'never_run');
      for (const mon of neverRun) {
        try {
          await this.monitorEngine.evaluateMonitor(mon.id);
        } catch {
          // Non-fatal
        }
      }
    })();
    return this.initPromise;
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
    return { mode: 'browser', datasources: await this.demoSource.inspectDatasources() };
  }

  async listMetrics(): Promise<{ mode: string; metrics: MetricCatalogEntry[] }> {
    await this.ensureReady();
    const [demoMetrics, datasets] = await Promise.all([
      this.demoSource.listMetricCatalog(),
      this.sourceRegistry.listDatasets(),
    ]);
    const datasetMetrics: MetricCatalogEntry[] = datasets.map((ds) => ({
      name: ds.id,
      description: `${ds.title} — ${ds.description}`,
      metricType: ds.metricType ?? 'gauge',
      unit: ds.unit,
      tags: ds.tags,
      labels: ds.dimensions,
      services: ds.geography ? [ds.geography] : [ds.provider],
      datasource: ds.adapter,
    }));
    return { mode: 'browser', metrics: [...datasetMetrics, ...demoMetrics] };
  }

  async listEvents(selector = '*', start = 'now-6h', end = 'now'): Promise<{ events: Event[] }> {
    await this.ensureReady();
    const [demoEvents, worldEvents] = await Promise.all([
      this.demoSource.queryEvents({ selector, start, end }),
      this.sourceRegistry.queryEvents({ selector, start, end }),
    ]);
    return {
      events: [...worldEvents, ...demoEvents].sort((a, b) => b.start.localeCompare(a.start)),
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

    const frames = await Promise.all(
      plan.pushedQueries.map(async (q) => {
        if (q.datasetId) {
          const cacheKey = `ds:${q.datasetId}:${q.start}:${q.end}`;
          const cached = this.store.getCached<Awaited<ReturnType<SourceRegistry['queryDataset']>>>(cacheKey);
          if (cached) return cached;
          const dsFrame = await this.sourceRegistry.queryDataset({
            selector: q.metricName,
            datasetId: q.datasetId,
            start: q.start,
            end: q.end,
            step: q.step,
          });
          if (dsFrame) {
            this.store.setCached(cacheKey, dsFrame, 300);
            return dsFrame;
          }
        }
        return plan.mode === 'traceql'
          ? this.demoSource.queryTraceMetrics({
              expr: q.promql,
              datasource: q.datasource,
              start: q.start,
              end: q.end,
              step: q.step,
            })
          : this.demoSource.queryMetrics({
              expr: q.promql,
              datasource: q.datasource,
              start: q.start,
              end: q.end,
              step: q.step,
            });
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

    return { plan, worldFrame, registers, baselines, detections };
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
    const catalog = await this.demoSource.listMetricCatalog();
    const events = await this.demoSource.queryEvents({ selector: id, start: 'now-6h', end: 'now' });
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
    const start = body.start ?? 'now-1h';
    const end = body.end ?? 'now';
    const filter = body.service ? `{service="${body.service}"}` : '';
    const catalog = await this.demoSource.listMetricCatalog();
    const targetFrame = await this.demoSource.queryMetrics({
      expr: `${body.targetMetric}${filter}`,
      start,
      end,
      step: '30s',
    });
    const targetSeries = targetFrame.series[0];
    if (!targetSeries) return { target: body.targetMetric, matches: [] };

    const candidateFrames = await Promise.all(
      catalog
        .filter((m) => m.name !== body.targetMetric)
        .map((m) =>
          this.demoSource.queryMetrics({
            expr: m.metricType === 'counter' ? `rate(${m.name}${filter}[1m])` : `${m.name}${filter}`,
            start,
            end,
            step: '30s',
          }),
        ),
    );
    const candidates = candidateFrames.flatMap((f) => f.series);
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
    const start = body.start ?? 'now-2h';
    const end = body.end ?? 'now';
    const filter = body.service ? `{service="${body.service}"}` : '';
    const [frame, events] = await Promise.all([
      this.demoSource.queryMetrics({ expr: `${body.metric}${filter}`, start, end, step: '30s' }),
      this.demoSource.queryEvents({ selector: body.eventTag, start, end }),
    ]);
    const series = frame.series[0];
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
        selector: 'http_request_duration_seconds',
        start: 'now-1h',
        end: 'now',
        step: '30s',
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
  }): Promise<{ datasets: CatalogDataset[] }> {
    await this.ensureReady();
    return { datasets: await this.sourceRegistry.listDatasets(filter) };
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
