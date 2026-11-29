import type { CatalogDataset, ObservationQuery, ObservationSource, SeriesFrame, SourceCapabilities } from '@observatory/shared';
import { type AdapterOptions } from './helpers.js';
export declare class DbnomicsSource implements ObservationSource {
    readonly id = "dbnomics";
    readonly kind: "dbnomics";
    private readonly fetchImpl;
    private readonly snapshotBaseUrl;
    private datasets;
    constructor(datasets: CatalogDataset[], opts?: AdapterOptions);
    setDatasets(datasets: CatalogDataset[]): void;
    capabilities(): SourceCapabilities;
    catalog(): Promise<CatalogDataset[]>;
    private fetchSingleSeries;
    query(request: ObservationQuery, signal?: AbortSignal): Promise<SeriesFrame>;
}
//# sourceMappingURL=dbnomics.d.ts.map