import type {
  CatalogDataset,
  Event,
  EventQuery,
  ForecastObservation,
  ForecastQuery,
  ObservationQuery,
  ObservationSource,
  SeriesFrame,
  SourceCapabilities,
  SourceKind,
} from '@observatory/shared';
import { CURATED_CATALOG_DATASETS } from './curated-catalog.js';
import { DbnomicsSource } from './dbnomics.js';
import { GdeltSource } from './gdelt.js';
import type { AdapterOptions } from './helpers.js';
import { KalshiSource, PolymarketSource } from './markets.js';
import { OwidSource, type OwidAdapterOptions } from './owid.js';
import { SyntheticWorldsSource } from './synthetic-worlds.js';
import { UserUploadSource, type UploadedDatasetInput } from './upload.js';

export interface SourceRegistryOptions extends OwidAdapterOptions {
  datasets?: CatalogDataset[];
}

export class SourceRegistry {
  private readonly adapters = new Map<SourceKind, ObservationSource>();
  private readonly uploadSource: UserUploadSource;
  private datasets: CatalogDataset[];

  constructor(opts: SourceRegistryOptions = {}) {
    this.datasets = [...(opts.datasets ?? CURATED_CATALOG_DATASETS)];
    this.uploadSource = new UserUploadSource();

    const baseOpts: AdapterOptions = {
      fetchImpl: opts.fetchImpl,
      snapshotBaseUrl: opts.snapshotBaseUrl,
    };

    this.register(new DbnomicsSource(this.datasets, baseOpts));
    this.register(new OwidSource(this.datasets, opts));
    this.register(new GdeltSource(this.datasets, baseOpts));
    this.register(new PolymarketSource(this.datasets, baseOpts));
    this.register(new KalshiSource(this.datasets, baseOpts));
    this.register(new SyntheticWorldsSource(this.datasets));
    this.register(this.uploadSource);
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
  }): Promise<CatalogDataset[]> {
    const uploaded = await this.uploadSource.catalog();
    let all = [...this.datasets, ...uploaded];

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
    return adapter.query({ ...request, datasetId: ds.id }, signal);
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
