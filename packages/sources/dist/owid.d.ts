import type { CatalogDataset, ObservationQuery, ObservationSource, SeriesFrame, SourceCapabilities } from '@observatory/shared';
import { type AdapterOptions } from './helpers.js';
export type ParquetQueryFn = (url: string, opts?: {
    where?: string;
    limit?: number;
}) => Promise<{
    columns: string[];
    rows: Array<Record<string, unknown>>;
}>;
export interface OwidAdapterOptions extends AdapterOptions {
    parquetQueryFn?: ParquetQueryFn;
}
/**
 * Our World in Data (OWID) source adapter.
 * Supports multi-country series extraction from a single OWID CSV or Parquet table.
 */
export declare class OwidSource implements ObservationSource {
    readonly id = "owid";
    readonly kind: "owid";
    private readonly fetchImpl;
    private readonly snapshotBaseUrl;
    private readonly parquetQueryFn?;
    private datasets;
    constructor(datasets: CatalogDataset[], opts?: OwidAdapterOptions);
    setDatasets(datasets: CatalogDataset[]): void;
    capabilities(): SourceCapabilities;
    catalog(): Promise<CatalogDataset[]>;
    query(request: ObservationQuery, signal?: AbortSignal): Promise<SeriesFrame>;
}
//# sourceMappingURL=owid.d.ts.map