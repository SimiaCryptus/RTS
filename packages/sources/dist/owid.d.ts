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
 * Queries remote Parquet via DuckDB-WASM HTTP range requests when available,
 * or falls back to OWID Grapher CSV / static snapshots.
 */
export declare class OwidSource implements ObservationSource {
    readonly id = "owid";
    readonly kind: "owid";
    private readonly fetchImpl;
    private readonly snapshotBaseUrl;
    private readonly parquetQueryFn?;
    private readonly datasets;
    constructor(datasets: CatalogDataset[], opts?: OwidAdapterOptions);
    capabilities(): SourceCapabilities;
    catalog(): Promise<CatalogDataset[]>;
    query(request: ObservationQuery, signal?: AbortSignal): Promise<SeriesFrame>;
}
//# sourceMappingURL=owid.d.ts.map