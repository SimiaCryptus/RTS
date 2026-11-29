import type { CatalogConfigState, CatalogDataset, CustomCatalogEntry, Event, EventQuery, ForecastObservation, ForecastQuery, MetricSetDefinition, ObservationQuery, ObservationSource, RegisterMetricByUrlInput, RegisterMetricByUrlResult, SeriesFrame, SourceCapabilities, SourceKind } from '@observatory/shared';
import { type CustomAdapterKind, type CustomSeriesPreviewResult, type DiscoveredDataset, type DiscoveredProvider, type DiscoveryResult } from './discovery.js';
import { type OwidAdapterOptions } from './owid.js';
import { type UploadedDatasetInput } from './upload.js';
export declare function parseMetricUrl(input: RegisterMetricByUrlInput): CustomCatalogEntry;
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
    private readonly stocksSource;
    private readonly polymarketSource;
    private readonly kalshiSource;
    private readonly manifoldSource;
    private readonly syntheticSource;
    private readonly fetchImpl;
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
    registerMetricByUrl(input: RegisterMetricByUrlInput): RegisterMetricByUrlResult;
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
    discoverSeries(opts: {
        adapter: CustomAdapterKind;
        query?: string;
        provider?: string;
        dataset?: string;
        category?: string;
    }, signal?: AbortSignal): Promise<DiscoveryResult>;
    listDbnomicsProviders(signal?: AbortSignal): Promise<{
        providers: DiscoveredProvider[];
        source: 'live' | 'directory';
    }>;
    listDbnomicsDatasets(provider: string, query?: string, signal?: AbortSignal): Promise<{
        datasets: DiscoveredDataset[];
        source: 'live' | 'directory';
        notice?: string;
    }>;
    listDbnomicsSeries(provider: string, dataset: string, query?: string, signal?: AbortSignal): Promise<DiscoveryResult>;
    previewCustomEntry(entry: CustomCatalogEntry, signal?: AbortSignal): Promise<CustomSeriesPreviewResult>;
}
//# sourceMappingURL=registry.d.ts.map