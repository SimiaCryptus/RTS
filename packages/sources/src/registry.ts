import type {
  CatalogConfigState,
  CatalogDataset,
  CustomCatalogEntry,
  Event,
  EventQuery,
  ForecastObservation,
  ForecastQuery,
  MetricSetDefinition,
  ObservationQuery,
  ObservationSource,
  SeriesFrame,
  SourceCapabilities,
  SourceKind,
} from '@observatory/shared';
import { buildMetricSets, flattenEnabledMetricSets } from './metric-sets.js';
import { DbnomicsSource } from './dbnomics.js';
import { GdeltSource } from './gdelt.js';
import { filterSeriesFrameByTimeRange, type AdapterOptions } from './helpers.js';
import { KalshiSource, PolymarketSource } from './markets.js';
import { OwidSource, type OwidAdapterOptions } from './owid.js';
import { SyntheticWorldsSource } from './synthetic-worlds.js';
import { UserUploadSource, type UploadedDatasetInput } from './upload.js';

export interface SourceRegistryOptions extends OwidAdapterOptions {
  datasets?: CatalogDataset[];
  catalogConfig?: CatalogConfigState;
}

export class SourceRegistry {
  private readonly adapters = new Map<SourceKind, ObservationSource>();
  private readonly uploadSource: UserUploadSource;
  private readonly dbnomicsSource: DbnomicsSource;
  private readonly owidSource: OwidSource;
  private readonly gdeltSource: GdeltSource;
  private readonly polymarketSource: PolymarketSource;
  private readonly kalshiSource: KalshiSource;
  private readonly syntheticSource: SyntheticWorldsSource;

  private catalogConfig: CatalogConfigState;
  private metricSets: MetricSetDefinition[];
  private datasets: CatalogDataset[];
  private customStaticDatasets?: CatalogDataset[];

  constructor(opts: SourceRegistryOptions = {}) {
    this.catalogConfig = opts.catalogConfig ?? { sets: {}, customEntries: [] };
    this.metricSets = buildMetricSets(this.catalogConfig);
    this.customStaticDatasets = opts.datasets;
    this.datasets = opts.datasets ? [...opts.datasets] : flattenEnabledMetricSets(this.metricSets);
    this.uploadSource = new UserUploadSource();

    const baseOpts: AdapterOptions = {
      fetchImpl: opts.fetchImpl,
      snapshotBaseUrl: opts.snapshotBaseUrl,
    };

    this.dbnomicsSource = new DbnomicsSource(this.datasets, baseOpts);
    this.owidSource = new OwidSource(this.datasets, opts);
    this.gdeltSource = new GdeltSource(this.datasets, baseOpts);
    this.polymarketSource = new PolymarketSource(this.datasets, baseOpts);
    this.kalshiSource = new KalshiSource(this.datasets, baseOpts);
    this.syntheticSource = new SyntheticWorldsSource(this.datasets);

    this.register(this.dbnomicsSource);
    this.register(this.owidSource);
    this.register(this.gdeltSource);
    this.register(this.polymarketSource);
    this.register(this.kalshiSource);
    this.register(this.syntheticSource);
    this.register(this.uploadSource);
  }

  private syncAdapters(): void {
    this.dbnomicsSource.setDatasets(this.datasets);
    this.owidSource.setDatasets(this.datasets);
    this.gdeltSource.setDatasets(this.datasets);
    this.polymarketSource.setDatasets(this.datasets);
    this.kalshiSource.setDatasets(this.datasets);
    this.syntheticSource.setDatasets(this.datasets);
  }

  getCatalogConfig(): CatalogConfigState {
    return {
      sets: { ...this.catalogConfig.sets },
      customEntries: [...this.catalogConfig.customEntries],
    };
  }

  getMetricSets(): MetricSetDefinition[] {
    return this.metricSets;
  }

  updateCatalogConfig(nextConfig: CatalogConfigState): MetricSetDefinition[] {
    this.catalogConfig = {
      sets: { ...(nextConfig.sets ?? {}) },
      customEntries: [...(nextConfig.customEntries ?? [])],
    };
    this.metricSets = buildMetricSets(this.catalogConfig);
    if (!this.customStaticDatasets) {
      this.datasets = flattenEnabledMetricSets(this.metricSets);
      this.syncAdapters();
    }
    return this.metricSets;
  }

  addCustomEntry(entry: CustomCatalogEntry): MetricSetDefinition[] {
    const existing = this.catalogConfig.customEntries.filter((e) => e.id !== entry.id);
    return this.updateCatalogConfig({
      ...this.catalogConfig,
      customEntries: [...existing, entry],
    });
  }

  removeCustomEntry(id: string): MetricSetDefinition[] {
    return this.updateCatalogConfig({
      ...this.catalogConfig,
      customEntries: this.catalogConfig.customEntries.filter((e) => e.id !== id),
    });
  }

  register(source: ObservationSource): void {
    this.adapters.set(source.kind, source);
  }

  getAdapter(kind: SourceKind): ObservationSource | undefined {
    return this.adapters.get(kind);
  }

  capabilitiesFor(datasetIdOrSelector: string): SourceCapabilities | undefined {
    const ds = this.findDataset(datasetIdOrSelector);
    if (!ds) return undefined;
    return this.adapters.get(ds.adapter)?.capabilities();
  }

  async listDatasets(filter?: {
    query?: string;
    tag?: string;
    provider?: string;
    worldId?: string;
    setId?: string;
  }): Promise<CatalogDataset[]> {
    const uploaded = await this.uploadSource.catalog();
    let all = [...this.datasets, ...uploaded];

    if (filter?.setId) {
      all = all.filter((d) => d.setId === filter.setId);
    }
    if (filter?.worldId) {
      all = all.filter((d) => d.worldIds?.includes(filter.worldId!));
    }
    if (filter?.provider) {
      const p = filter.provider.toLowerCase();
      all = all.filter((d) => d.provider.toLowerCase() === p || d.adapter.toLowerCase() === p);
    }
    if (filter?.tag) {
      const tg = filter.tag.toLowerCase();
      all = all.filter((d) => d.tags.some((t) => t.toLowerCase() === tg));
    }
    if (filter?.query) {
      const q = filter.query.toLowerCase();
      all = all.filter(
        (d) =>
          d.id.toLowerCase().includes(q) ||
          d.title.toLowerCase().includes(q) ||
          d.description.toLowerCase().includes(q) ||
          d.tags.some((t) => t.toLowerCase().includes(q)),
      );
    }
    return all;
  }

  findDataset(idOrSelector: string): CatalogDataset | undefined {
    return this.datasets.find((d) => d.id === idOrSelector || d.series === idOrSelector);
  }

  ingestUpload(input: UploadedDatasetInput): CatalogDataset {
    return this.uploadSource.ingestText(input);
  }

  async queryDataset(request: ObservationQuery, signal?: AbortSignal): Promise<SeriesFrame | null> {
    const all = await this.listDatasets();
    const ds = all.find((d) => d.id === request.datasetId || d.id === request.selector || d.series === request.selector);
    if (!ds) return null;
    const adapter = this.adapters.get(ds.adapter);
    if (!adapter) return null;
    const frame = await adapter.query({ ...request, datasetId: ds.id }, signal);
    return filterSeriesFrameByTimeRange(frame, request.start, request.end);
  }

  async queryEvents(request: EventQuery = {}, signal?: AbortSignal): Promise<Event[]> {
    const results = await Promise.all(
      Array.from(this.adapters.values())
        .filter((a) => typeof a.events === 'function')
        .map((a) => a.events!(request, signal).catch(() => [] as Event[])),
    );
    return results.flat().sort((a, b) => b.start.localeCompare(a.start));
  }

  async queryForecasts(request: ForecastQuery = {}, signal?: AbortSignal): Promise<ForecastObservation[]> {
    const results = await Promise.all(
      Array.from(this.adapters.values())
        .filter((a) => typeof a.forecasts === 'function')
        .map((a) => a.forecasts!(request, signal).catch(() => [] as ForecastObservation[])),
    );
    return results.flat();
  }
}
