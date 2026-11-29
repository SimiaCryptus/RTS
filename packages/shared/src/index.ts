export * from './crypto.js';
export * from './protocol.js';

export const OBSERVATORY_RUNTIME_VERSION = '0.1.0';
export const SEMANTIC_SCHEMA_VERSION = '1.0.0';
export const R_PACKAGE_VERSION = '0.1.0';

// --- Provenance & Epistemic Core (Section 4) ---

export interface SourceRef {
  kind:
    | 'grafana-promql'
    | 'grafana-traceql'
    | 'grafana-events'
    | 'demo-synthetic'
    | 'workspace-expr'
    | 'dbnomics'
    | 'owid-parquet'
    | 'gdelt-doc'
    | 'kalshi'
    | 'polymarket'
    | 'manifold'
    | 'stocks'
    | 'snapshot'
    | 'upload';
  datasource?: string;
  query: string;
  start?: string;
  end?: string;
  step?: string;
  sourceUrl?: string;
}

export interface Provenance {
  id: string;
  source: SourceRef[];
  expressionId: string;
  expressionVersion: string;
  evaluatedAt: string;
  runtimeVersion: string;
  rPackageVersion?: string;
  tagSchemaVersion?: string;
  parameters: Record<string, unknown>;
}

export type EpistemicStatus = 'observed' | 'derived' | 'detected' | 'expected' | 'disconfirmed';

// --- Units, Scope, Metric Types (Sections 6, 7) ---

export type MetricType = 'counter' | 'gauge' | 'histogram' | 'summary' | 'unknown';

export type Unit =
  | 'seconds'
  | 'milliseconds'
  | 'ratio'
  | 'percent'
  | 'bytes'
  | 'requests_per_second'
  | 'count'
  | 'cores'
  | 'usd'
  | 'probability'
  | 'index'
  | 'bps'
  | 'tonnes'
  | 'mwh'
  | 'barrels'
  | 'articles'
  | 'tone'
  | 'unknown';

export interface EntityScope {
  env?: string;
  service?: string;
  region?: string;
  cluster?: string;
  instance?: string;
  country?: string;
  sector?: string;
  market?: string;
  provider?: string;
  labels?: Record<string, string>;
}

export type Scope = EntityScope;

export interface TimeDomain {
  start: string;
  end: string;
  stepSeconds: number;
}

// --- Semantic Tags (Section 8) ---

export interface TagRelation {
  kind: 'implies' | 'measures' | 'signals' | 'correlates-with' | 'part-of';
  target: string;
}

export interface Tag {
  id: string; // e.g. "#capacity-pressure"
  name: string;
  description: string;
  parents: string[];
  relations: TagRelation[];
  embedding?: number[];
  roles: string[];
  metrics?: string[];
  unit?: Unit;
  metricType?: MetricType;
  provenance?: Provenance;
}

export type TagRef = string; // "#cpu", "#latency", etc.

export interface TagInspection {
  tag: Tag;
  ancestors: Tag[];
  children: Tag[];
  neighbors: Array<{ tag: Tag; similarity: number }>;
  metrics: MetricCatalogEntry[];
  registers: StatisticalRegister[];
  monitors: MonitorDefinition[];
  recentEvents: Event[];
}

export interface MetricCatalogEntry {
  name: string;
  title?: string;
  description: string;
  metricType: MetricType;
  unit: Unit;
  tags: TagRef[];
  labels: string[];
  services: string[];
  datasource: string;
  provider?: string;
  setId?: string;
  setName?: string;
  seriesCount?: number;
  frequency?: string;
}

// --- WorldFrame & MetricSeries (Sections 6, 7) ---

export interface ColumnSchema {
  name: string;
  type: 'timestamp' | 'number' | 'string' | 'boolean';
  unit?: Unit;
  tags?: TagRef[];
}

export type WorldFrameRow = Record<string, string | number | boolean | null>;

export type SemanticType =
  | 'timeseries'
  | 'distribution'
  | 'summary'
  | 'correlation'
  | 'event_frame'
  | 'event_relative'
  | 'register'
  | 'forecast'
  | 'calibration'
  | 'revision'
  | 'table';

export interface TimePoint {
  timestamp: number; // Unix ms
  value: number;
}

export interface MetricSeries {
  id: string;
  name: string;
  samples: TimePoint[];
  labels: Record<string, string>;
  tags: TagRef[];
  unit?: Unit;
  metricType?: MetricType;
  scope: EntityScope;
  provenance: Provenance;
  derivation?: Expr;
}

export interface WorldFrame {
  id: string;
  schema: ColumnSchema[];
  rows: WorldFrameRow[];
  series?: MetricSeries[];
  tags: TagRef[];
  scope: Scope;
  time?: TimeDomain;
  units?: Record<string, Unit>;
  source: Provenance;
  derivation?: Expr;
  semanticType: SemanticType;
  diagnostics?: SemanticDiagnostic[];
}

export interface SemanticDiagnostic {
  severity: 'info' | 'warning' | 'error';
  code: string;
  message: string;
  suggestion?: string;
}

// --- GrafanaSource Types (Section 5) ---

export interface PromQuery {
  expr: string;
  datasource?: string;
  start: string; // ISO or relative like "now-1h"
  end: string;
  step?: string; // e.g. "30s", "60s"
}

export interface TraceQuery {
  expr: string;
  datasource?: string;
  start: string;
  end: string;
  step?: string;
}

export interface DataSource {
  uid: string;
  name: string;
  type: 'prometheus' | 'tempo' | 'loki' | 'synthetic' | string;
  isDefault?: boolean;
  url?: string;
}

export interface AlertDefinition {
  uid: string;
  title: string;
  folder?: string;
  condition?: string;
  state: 'normal' | 'pending' | 'alerting' | 'nodata';
  labels: Record<string, string>;
}

export interface SeriesFrame {
  series: MetricSeries[];
  time: TimeDomain;
  provenance: Provenance;
}

// --- Expression AST (Section 11) ---

export type Expr =
  | MetricExpr
  | TraceExpr
  | EventsExpr
  | FilterExpr
  | GroupExpr
  | WindowExpr
  | RateExpr
  | DeltaExpr
  | AggregateExpr
  | AroundExpr
  | RegisterExpr
  | BaselineExpr
  | DetectorExpr
  | MonitorExpr
  | PlotExpr;

export interface MetricExpr {
  kind: 'MetricExpr';
  selector: string; // metric name or "#tag"
  datasource?: string;
  start?: string;
  end?: string;
  step?: string;
}

export interface TraceExpr {
  kind: 'TraceExpr';
  selector: string;
  datasource?: string;
  start?: string;
  end?: string;
  step?: string;
}

export interface EventsExpr {
  kind: 'EventsExpr';
  selector: string; // e.g. "#scale-up" or "*"
  start?: string;
  end?: string;
}

export interface FilterExpr {
  kind: 'FilterExpr';
  input: Expr;
  predicates: Array<{
    field: string;
    op: '=' | '!=' | '>' | '>=' | '<' | '<=' | '=~';
    value: string | number;
  }>;
}

export interface GroupExpr {
  kind: 'GroupExpr';
  input: Expr;
  by: string[];
}

export interface WindowExpr {
  kind: 'WindowExpr';
  input: Expr;
  duration: string; // e.g. "5m", "1h"
}

export interface RateExpr {
  kind: 'RateExpr';
  input: Expr;
  window: string;
}

export interface DeltaExpr {
  kind: 'DeltaExpr';
  input: Expr;
  window: string;
}

export interface AggregateExpr {
  kind: 'AggregateExpr';
  input: Expr;
  fn: 'mean' | 'sum' | 'sd' | 'min' | 'max' | 'quantile' | 'count' | 'slope';
  params?: Record<string, unknown>;
}

export interface AroundExpr {
  kind: 'AroundExpr';
  input: Expr;
  anchor: string; // ISO time, "14:00", or event tag "#scale-up"
  before: string;
  after: string;
}

export interface RegisterExpr {
  kind: 'RegisterExpr';
  input: Expr;
  windows: string[];
}

export interface BaselineExpr {
  kind: 'BaselineExpr';
  input: Expr;
  seasonal?: 'none' | 'hourly' | 'daily' | 'weekly';
}

export interface DetectorExpr {
  kind: 'DetectorExpr';
  input: Expr;
  detector: DetectorSpec;
}

export interface MonitorExpr {
  kind: 'MonitorExpr';
  input: Expr;
  name?: string;
  cadence?: string;
}

export interface PlotExpr {
  kind: 'PlotExpr';
  input: Expr;
  chartType?: VisualizationSpec['type'];
}

// --- Pushdown Query Plan (Section 12) ---

export interface QueryPlan {
  cacheKey: string;
  mode: 'promql' | 'traceql' | 'events' | 'local' | 'duckdb' | 'http';
  pushedQueries: Array<{
    metricName: string;
    promql: string;
    start: string;
    end: string;
    step: string;
    datasource?: string;
    datasetId?: string;
    adapter?: string;
  }>;
  localSteps: string[];
  resolvedMetrics: string[];
  resolvedTags: TagRef[];
  resolvedDatasets?: string[];
  diagnostics: SemanticDiagnostic[];
  originalAst: Expr;
}

// --- Statistical Registers, Baselines & Detectors (Sections 9, 21, 22) ---

export interface Moments {
  mean: number;
  variance: number;
  sd: number;
  skewness: number;
  kurtosis: number;
  min: number;
  max: number;
}

export interface QuantileSketch {
  p05: number;
  p25: number;
  p50: number;
  p75: number;
  p90: number;
  p95: number;
  p99: number;
}

export interface RegisterDynamics {
  slope: number; // units per minute
  acceleration: number;
  volatility: number;
  autocorrelation: number[]; // lags 1..6
}

export interface StatisticalRegister {
  id: string;
  metric: string;
  seriesId: string;
  tag: TagRef;
  tags: TagRef[];
  scope: Scope;
  window: string;
  support: number;
  moments: Moments;
  quantiles: QuantileSketch;
  dynamics: RegisterDynamics;
  provenance: Provenance;
  updatedAt: string;
}

export interface BaselinePoint {
  timestamp: number;
  expected: number;
  lower90: number;
  upper90: number;
  lower95: number;
  upper95: number;
  lower99: number;
  upper99: number;
  residual?: number;
  zscore?: number;
}

export interface BaselineResult {
  seriesId: string;
  metric: string;
  seasonal: 'none' | 'hourly' | 'daily' | 'weekly';
  support: number;
  residualScale: number;
  points: BaselinePoint[];
  provenance: Provenance;
}

export type DetectorSpec =
  | { kind: 'threshold'; op: '>' | '>=' | '<' | '<='; value: number; persistenceMinutes?: number }
  | { kind: 'baseline_deviation'; sigma?: number; persistenceMinutes?: number }
  | { kind: 'robust_zscore'; threshold?: number; persistenceMinutes?: number }
  | { kind: 'quantile_exceedance'; q: number; persistenceMinutes?: number }
  | { kind: 'trend'; minSlope?: number; windowPoints?: number }
  | { kind: 'change_point'; sensitivity?: number }
  | { kind: 'variance_shift'; ratioThreshold?: number }
  | { kind: 'missing_telemetry'; maxGapSeconds?: number }
  | { kind: 'and'; detectors: DetectorSpec[] }
  | { kind: 'or'; detectors: DetectorSpec[] };

export interface EvidenceRef {
  kind: 'metric-window' | 'register' | 'baseline' | 'detector-score' | 'correlated-metric';
  label: string;
  value?: number | string;
  details?: Record<string, unknown>;
}

export interface DetectionEvent {
  id: string;
  monitorId: string;
  monitorName?: string;
  start: string;
  end?: string;
  severity: number; // 0..1
  score: number;
  summary: string;
  scope: Scope;
  tags: TagRef[];
  evidence: EvidenceRef[];
  feedback?: 'true_positive' | 'false_positive' | 'unreviewed';
  provenance: Provenance;
}

// --- Normalized Event System (Sections 23, 49) ---

export interface Event {
  id: string;
  title: string;
  description?: string;
  type: TagRef[];
  start: string;
  end?: string;
  participants: string[];
  tags: TagRef[];
  status: EpistemicStatus;
  probability: number;
  severity?: number;
  evidence: EvidenceRef[];
  provenance: Provenance;
}

export interface CorrelationMatch {
  metric: string;
  seriesId: string;
  service?: string;
  tags: TagRef[];
  bestLagMinutes: number;
  correlation: number;
  pValueApprox: number;
  support: number;
  lags: Array<{ lagMinutes: number; r: number }>;
}

export interface EventRelativePoint {
  tauMinutes: number; // t - t_event
  median: number;
  q25: number;
  q75: number;
  q95: number;
  mean: number;
  support: number;
}

export interface EventRelativeResult {
  metric: string;
  eventTag: string;
  matchedEvents: Event[];
  beforeMinutes: number;
  afterMinutes: number;
  series: EventRelativePoint[];
  preMedian: number;
  postMedian: number;
  peakDeltaPct: number;
  provenance: Provenance;
}

// --- Monitors & Alerts (Sections 19, 20, 34, 48) ---

export interface AlertPolicy {
  minSeverity: number;
  debounceMinutes: number;
  route: 'inbox' | 'desktop' | 'webhook';
  webhookUrl?: string;
}

export interface MonitorDefinition {
  id: string;
  name: string;
  description?: string;
  sourceFile?: string;
  rCode: string;
  expressionAst: Expr;
  detector: DetectorSpec;
  cadenceSeconds: number;
  lookback: string;
  enabled: boolean;
  alertPolicy: AlertPolicy;
  tags: TagRef[];
  lastState: 'ok' | 'alerting' | 'pending' | 'error' | 'never_run';
  lastRunAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MonitorRun {
  id: string;
  monitorId: string;
  ranAt: string;
  durationMs: number;
  status: 'ok' | 'alerting' | 'error';
  detectionsCount: number;
  maxSeverity: number;
  maxScore: number;
  errorMessage?: string;
  provenanceId: string;
}

export interface MonitorSummaryStats {
  monitorId: string;
  totalRuns: number;
  activations: number;
  activationRate: number;
  meanDurationMs: number;
  meanSeverity: number;
  truePositives: number;
  falsePositives: number;
  unreviewed: number;
  precision: number | null;
  calibrationNote: string;
}

export interface AlertInboxItem {
  id: string;
  monitorId: string;
  monitorName: string;
  eventId: string;
  createdAt: string;
  severity: number;
  title: string;
  message: string;
  acknowledged: boolean;
  route: AlertPolicy['route'];
  scope: Scope;
  tags: TagRef[];
}

// --- Dashboards & Charts (Sections 14, 15) ---

export interface VisualizationSpec {
  type: 'timeseries' | 'distribution' | 'histogram' | 'scatter' | 'heatmap' | 'event_timeline' | 'correlation_matrix';
  showBaseline?: boolean;
  showAnomalies?: boolean;
  showEvents?: boolean;
  unit?: Unit;
  yLabel?: string;
  facetBy?: string;
}

export interface DashboardViewRef {
  id: string;
  title: string;
  expressionId: string; // e.g. "checkout_latency" or selector
  sourceFile?: string;
  expr: Expr;
  visualization: VisualizationSpec;
  colSpan?: number; // 1 or 2
}

export interface Dashboard {
  id: string;
  title: string;
  description?: string;
  tags: TagRef[];
  defaultRange: string;
  panels: DashboardViewRef[];
  sourceFile?: string;
}

// --- Workspace & Dependency DAG (Sections 16, 18, 36) ---

export interface WorkspaceFile {
  path: string; // relative e.g. "analysis/checkout-latency.R"
  uri: string; // "observatory:///analysis/checkout-latency.R"
  kind: 'analysis' | 'monitor' | 'dashboard' | 'tags' | 'config';
  content: string;
  updatedAt: string;
  expressions?: string[];
}

export interface ExpressionNodeMeta {
  id: string; // symbol name e.g. "capacity_pressure"
  filePath: string;
  line: number;
  code: string;
  dependencies: string[];
  dependents: string[];
  tags: TagRef[];
  kind: 'metric' | 'transform' | 'register' | 'baseline' | 'anomaly' | 'monitor' | 'event' | 'plot' | 'other';
}

export interface DependencyGraph {
  nodes: ExpressionNodeMeta[];
  edges: Array<{ from: string; to: string }>;
  topologicalOrder: string[];
}

// --- Runtime Config & gcx Status ---

export interface GcxStatus {
  available: boolean;
  binaryPath?: string;
  version?: string;
  error?: string;
}

export interface AppConfig {
  mode: 'demo' | 'gcx';
  grafanaContext?: string;
  defaultDatasource: string;
  gcxBinaryPath?: string;
  workspaceDir: string;
  schedulerEnabled: boolean;
}
