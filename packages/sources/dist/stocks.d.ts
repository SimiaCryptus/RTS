import type { CatalogDataset, DatasetFrequency, ObservationQuery, ObservationSource, SeriesFrame, SourceCapabilities, TimePoint } from '@observatory/shared';
import { type AdapterOptions } from './helpers.js';
export interface StockHistoryResult {
    samples: TimePoint[];
    sourceUrl: string;
    provider: 'Yahoo Finance' | 'Stooq';
    officialName?: string;
    currency?: string;
}
export declare function fetchLiveStockHistory(symbol: string, frequency?: DatasetFrequency, fetchImpl?: typeof fetch, signal?: AbortSignal): Promise<StockHistoryResult>;
/**
 * Public Stocks, ETFs & Market Indices adapter (Yahoo Finance v8 Chart API + Stooq CSV fallback).
 */
export declare class StocksSource implements ObservationSource {
    readonly id = "stocks";
    readonly kind: "stocks";
    private readonly fetchImpl;
    private readonly snapshotBaseUrl;
    private datasets;
    constructor(datasets: CatalogDataset[], opts?: AdapterOptions);
    setDatasets(datasets: CatalogDataset[]): void;
    capabilities(): SourceCapabilities;
    catalog(): Promise<CatalogDataset[]>;
    query(request: ObservationQuery, signal?: AbortSignal): Promise<SeriesFrame>;
}
//# sourceMappingURL=stocks.d.ts.map