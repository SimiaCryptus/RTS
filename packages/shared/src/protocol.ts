import type {
  Event,
  MetricType,
  Provenance,
  SeriesFrame,
  TagRef,
  Unit,
} from './index.js';

// --- Observation Protocol (Phase 1) ---

export type SourceKind =
  | 'dbnomics'
  | 'owid'
  | 'gdelt'
  | 'stocks'
  | 'kalshi'
  | 'polymarket'
  | 'manifold'
  | 'synthetic'
  | 'upload'
  | 'grafana'
  | 'gcx';

export type RuntimeMode = 'browser' | 'bridge';

export type CachePolicy = 'network-first' | 'cache-if-useful' | 'pin-if-requested';

export type TimeSemantics =
  | 'observation-period'
  | 'event-time'
  | 'market-observation-time'
  | 'vintage-time'
  | 'telemetry-sample';

export type DatasetFrequency =
  | 'tick'
  | 'minute'
  | 'hourly'
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'quarterly'
  | 'annual'
  | 'irregular';

export interface SourceCapabilities {
  supportsPushdownRate: boolean;
  supportsPushdownFilter: boolean;
  supportsPushdownAgg: boolean;
  supportsTimeRange: boolean;
  supportsEvents: boolean;
  supportsForecasts: boolean;
  supportsRevisions: boolean;
  supportsParquetRange: boolean;
  requiresProxy?: boolean;
}

export const DEFAULT_PROMQL_CAPABILITIES: SourceCapabilities = {
  supportsPushdownRate: true,
  supportsPushdownFilter: true,
  supportsPushdownAgg: true,
  supportsTimeRange: true,
  supportsEvents: true,
  supportsForecasts: false,
  supportsRevisions: false,
  supportsParquetRange: false,
};

export const DEFAULT_LOCAL_CAPABILITIES: SourceCapabilities = {
  supportsPushdownRate: false,
  supportsPushdownFilter: false,
  supportsPushdownAgg: false,
  supportsTimeRange: true,
  supportsEvents: false,
  supportsForecasts: false,
  supportsRevisions: false,
  supportsParquetRange: false,
};

export interface SeriesMemberSpec {
  code: string;
  label: string;
  provider?: string;
  dataset?: string;
  geography?: string;
}

export interface CatalogDataset {
  id: string;
  provider: string;
  adapter: SourceKind;
  dataset: string;
  series?: string;
  seriesMembers?: SeriesMemberSpec[];
  countries?: string[];
  setId?: string;
  setName?: string;
  title: string;
  description: string;
  tags: TagRef[];
  dimensions: string[];
  unit: Unit;
  metricType?: MetricType;
  frequency: DatasetFrequency;
  geography?: string;
  timeSemantics: TimeSemantics;
  sourceUrl: string;
  snapshotUrl?: string;
  updatedAt: string;
  worldIds?: string[];
}

export interface MetricSetConfigField {
  key: string;
  label: string;
  type: 'multi-select' | 'select' | 'text' | 'string-list';
  options?: Array<{ value: string; label: string }>;
  placeholder?: string;
  helpText?: string;
}

export type MetricSetConfigValues = Record<string, string | string[] | number | boolean>;

export interface MetricSetDefinition {
  id: string;
  name: string;
  description: string;
  provider: string;
  adapter: SourceKind;
  worldIds: string[];
  tags: TagRef[];
  enabled: boolean;
  configurable: boolean;
  configSchema: MetricSetConfigField[];
  config: MetricSetConfigValues;
  datasets: CatalogDataset[];
}

export interface MetricSetUserConfig {
  enabled?: boolean;
  config?: MetricSetConfigValues;
}

export interface CustomCatalogEntry {
  id: string;
  title: string;
  description?: string;
  adapter: 'dbnomics' | 'owid' | 'gdelt' | 'stocks' | 'polymarket' | 'kalshi' | 'manifold';
  provider: string;
  dataset: string;
  series?: string;
  countries?: string[];
  unit: Unit;
  frequency: DatasetFrequency;
  geography?: string;
  tags: TagRef[];
  sourceUrl?: string;
}

export interface RegisterMetricByUrlInput {
  id: string;
  url: string;
  title?: string;
  description?: string;
  unit?: Unit;
  frequency?: DatasetFrequency;
  tags?: TagRef[];
  countries?: string[];
}

export interface RegisterMetricByUrlResult {
  status: 'registered' | 'unchanged';
  dataset: CatalogDataset;
  url: string;
  message: string;
}

export interface DataLoadLogEntry {
  datasetId: string;
  adapter: string;
  url: string;
  operation: string;
  cacheStatus: 'hit' | 'miss' | 'bypass';
  cacheKey?: string;
  cacheTtlSeconds?: number;
  seriesCount: number;
  sampleCount: number;
  durationMs: number;
}

export interface CatalogConfigState {
  sets: Record<string, MetricSetUserConfig>;
  customEntries: CustomCatalogEntry[];
}

export interface ObservationQuery {
  selector: string;
  datasetId?: string;
  filters?: Array<{ field: string; op: string; value: string | number }>;
  start?: string;
  end?: string;
  step?: string;
  promql?: string;
  datasource?: string;
  preferSnapshot?: boolean;
}

export interface EventQuery {
  selector?: string;
  start?: string;
  end?: string;
  geography?: string;
}

export interface ForecastQuery {
  selector?: string;
  source?: string;
  resolvedOnly?: boolean;
  start?: string;
  end?: string;
}

export interface ForecastObservation {
  questionId: string;
  title: string;
  source: string;
  observedAt: string;
  probability?: number;
  bid?: number;
  ask?: number;
  spread?: number;
  volume?: number;
  openInterest?: number;
  liquidity?: number;
  closeTime?: string;
  resolutionTime?: string;
  outcome?: boolean | number | string;
  rulesText: string;
  sourceUrl: string;
  tags: TagRef[];
  provenance?: Provenance;
}

export interface RevisionObservation {
  id: string;
  seriesId: string;
  observedPeriod: string;
  vintageDate: string;
  previousValue: number | null;
  revisedValue: number;
  unit?: Unit;
  source: string;
  provenance?: Provenance;
}

export interface ObservationSource {
  readonly id: string;
  readonly kind: SourceKind;
  capabilities(): SourceCapabilities;
  catalog(signal?: AbortSignal): Promise<CatalogDataset[]>;
  query(request: ObservationQuery, signal?: AbortSignal): Promise<SeriesFrame>;
  events?(request: EventQuery, signal?: AbortSignal): Promise<Event[]>;
  forecasts?(request: ForecastQuery, signal?: AbortSignal): Promise<ForecastObservation[]>;
  revisions?(request: ObservationQuery, signal?: AbortSignal): Promise<RevisionObservation[]>;
}

// --- Observatory Data Package (.odpkg) ---

export interface ObservatoryPackageManifest {
  schemaVersion: 1;
  id: string;
  title: string;
  description?: string;
  timeRange?: {
    start: string;
    end: string;
  };
  tags: TagRef[];
  signals: Array<'metrics' | 'events' | 'traces' | 'forecasts' | 'revisions'>;
  provenance: {
    kind: 'synthetic' | 'snapshot' | 'mixed' | 'upload';
    generator?: string;
    createdAt: string;
  };
}
