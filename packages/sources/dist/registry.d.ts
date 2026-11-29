import type { CatalogConfigState, CatalogDataset, CustomCatalogEntry, Event, EventQuery, ForecastObservation, ForecastQuery, MetricSetDefinition, ObservationQuery, ObservationSource, SeriesFrame, SourceCapabilities, SourceKind } from '@observatory/shared';
import { type OwidAdapterOptions } from './owid.js';
import { type UploadedDatasetInput } from './upload.js';
export interface SourceRegistryOptions extends OwidAdapterOptions {
    datasets?: CatalogDataset[];
    catalogConfig?: CatalogConfigState;
}
export declare class SourceRegistry {
    private readonly adapters;
    private readonly uploadSource;
    private readonly dbnomicsSource;
    private readonly owidSource;
    private readonly gdeltSource;
    private readonly polymarketSource;
    private readonly kalshiSource;
    private readonly syntheticSource;
    private catalogConfig;
    private metricSets;
    private datasets;
    private customStaticDatasets?;
    constructor(opts?: SourceRegistryOptions);
    private syncAdapters;
    getCatalogConfig(): CatalogConfigState;
    getMetricSets(): MetricSetDefinition[];
    updateCatalogConfig(nextConfig: CatalogConfigState): MetricSetDefinition[];
    addCustomEntry(entry: CustomCatalogEntry): MetricSetDefinition[];
    removeCustomEntry(id: string): MetricSetDefinition[];
    register(source: ObservationSource): void;
    getAdapter(kind: SourceKind): ObservationSource | undefined;
    capabilitiesFor(datasetIdOrSelector: string): SourceCapabilities | undefined;
    listDatasets(filter?: {
        query?: string;
        tag?: string;
        provider?: string;
        worldId?: string;
        setId?: string;
    }): Promise<CatalogDataset[]>;
    findDataset(idOrSelector: string): CatalogDataset | undefined;
    ingestUpload(input: UploadedDatasetInput): CatalogDataset;
    queryDataset(request: ObservationQuery, signal?: AbortSignal): Promise<SeriesFrame | null>;
    queryEvents(request?: EventQuery, signal?: AbortSignal): Promise<Event[]>;
    queryForecasts(request?: ForecastQuery, signal?: AbortSignal): Promise<ForecastObservation[]>;
}
//# sourceMappingURL=registry.d.ts.map