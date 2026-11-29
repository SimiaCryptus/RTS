import type { CatalogDataset, Event, EventQuery, ForecastObservation, ForecastQuery, ObservationQuery, ObservationSource, SeriesFrame, SourceCapabilities, SourceKind } from '@observatory/shared';
import { type OwidAdapterOptions } from './owid.js';
import { type UploadedDatasetInput } from './upload.js';
export interface SourceRegistryOptions extends OwidAdapterOptions {
    datasets?: CatalogDataset[];
}
export declare class SourceRegistry {
    private readonly adapters;
    private readonly uploadSource;
    private datasets;
    constructor(opts?: SourceRegistryOptions);
    register(source: ObservationSource): void;
    getAdapter(kind: SourceKind): ObservationSource | undefined;
    capabilitiesFor(datasetIdOrSelector: string): SourceCapabilities | undefined;
    listDatasets(filter?: {
        query?: string;
        tag?: string;
        provider?: string;
        worldId?: string;
    }): Promise<CatalogDataset[]>;
    findDataset(idOrSelector: string): CatalogDataset | undefined;
    ingestUpload(input: UploadedDatasetInput): CatalogDataset;
    queryDataset(request: ObservationQuery, signal?: AbortSignal): Promise<SeriesFrame | null>;
    queryEvents(request?: EventQuery, signal?: AbortSignal): Promise<Event[]>;
    queryForecasts(request?: ForecastQuery, signal?: AbortSignal): Promise<ForecastObservation[]>;
}
//# sourceMappingURL=registry.d.ts.map