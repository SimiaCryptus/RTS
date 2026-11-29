import { type CatalogDataset, type Event, type EventQuery, type ObservationQuery, type ObservationSource, type SeriesFrame, type SourceCapabilities } from '@observatory/shared';
import { type AdapterOptions } from './helpers.js';
/**
 * Public GDELT 2.0 DOC API source adapter (keyless).
 * Exposes media coverage volume timelines, article tone timelines, and news event lists.
 */
export declare class GdeltSource implements ObservationSource {
    readonly id = "gdelt";
    readonly kind: "gdelt";
    private readonly fetchImpl;
    private readonly snapshotBaseUrl;
    private datasets;
    constructor(datasets: CatalogDataset[], opts?: AdapterOptions);
    setDatasets(datasets: CatalogDataset[]): void;
    capabilities(): SourceCapabilities;
    catalog(): Promise<CatalogDataset[]>;
    query(request: ObservationQuery, signal?: AbortSignal): Promise<SeriesFrame>;
    events(request: EventQuery, signal?: AbortSignal): Promise<Event[]>;
}
//# sourceMappingURL=gdelt.d.ts.map