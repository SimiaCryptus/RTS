import { type CatalogDataset, type Event, type EventQuery, type ObservationQuery, type ObservationSource, type SeriesFrame, type SourceCapabilities } from '@observatory/shared';
export interface SyntheticWorldInfo {
    id: string;
    title: string;
    description: string;
    tags: string[];
}
export declare const SYNTHETIC_WORLDS: SyntheticWorldInfo[];
/**
 * Curated offline-ready synthetic causal worlds that reward Observatory's statistical operators.
 */
export declare class SyntheticWorldsSource implements ObservationSource {
    readonly id = "synthetic-worlds";
    readonly kind: "synthetic";
    private datasets;
    constructor(datasets: CatalogDataset[]);
    setDatasets(datasets: CatalogDataset[]): void;
    capabilities(): SourceCapabilities;
    catalog(): Promise<CatalogDataset[]>;
    query(request: ObservationQuery): Promise<SeriesFrame>;
    events(request?: EventQuery): Promise<Event[]>;
}
//# sourceMappingURL=synthetic-worlds.d.ts.map