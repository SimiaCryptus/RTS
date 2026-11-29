import type { CatalogDataset, ForecastObservation, ForecastQuery, ObservationQuery, ObservationSource, SeriesFrame, SourceCapabilities, TimePoint } from '@observatory/shared';
import { type AdapterOptions } from './helpers.js';
export interface MarketHistoryResult {
    samples: TimePoint[];
    sourceUrl: string;
    webUrl: string;
    officialTitle?: string;
}
export declare function fetchPolymarketHistory(slugOrToken: string, fetchImpl?: typeof fetch, signal?: AbortSignal): Promise<MarketHistoryResult>;
export declare function fetchKalshiHistory(ticker: string, fetchImpl?: typeof fetch, signal?: AbortSignal): Promise<MarketHistoryResult>;
export declare function fetchManifoldHistory(slugOrId: string, fetchImpl?: typeof fetch, signal?: AbortSignal): Promise<MarketHistoryResult>;
/**
 * Polymarket public unauthenticated market-state & confidence sensor adapter.
 */
export declare class PolymarketSource implements ObservationSource {
    readonly id = "polymarket";
    readonly kind: "polymarket";
    private readonly fetchImpl;
    private readonly snapshotBaseUrl;
    private datasets;
    constructor(datasets: CatalogDataset[], opts?: AdapterOptions);
    setDatasets(datasets: CatalogDataset[]): void;
    capabilities(): SourceCapabilities;
    catalog(): Promise<CatalogDataset[]>;
    forecasts(request?: ForecastQuery, signal?: AbortSignal): Promise<ForecastObservation[]>;
    private fallbackForecasts;
    query(request: ObservationQuery, signal?: AbortSignal): Promise<SeriesFrame>;
}
/**
 * Kalshi public market data adapter (with automatic static snapshot fallback for CORS-restricted browsers).
 */
export declare class KalshiSource implements ObservationSource {
    readonly id = "kalshi";
    readonly kind: "kalshi";
    private readonly fetchImpl;
    private readonly snapshotBaseUrl;
    private datasets;
    constructor(datasets: CatalogDataset[], opts?: AdapterOptions);
    setDatasets(datasets: CatalogDataset[]): void;
    capabilities(): SourceCapabilities;
    catalog(): Promise<CatalogDataset[]>;
    forecasts(_request?: ForecastQuery, signal?: AbortSignal): Promise<ForecastObservation[]>;
    private fallbackForecasts;
    query(request: ObservationQuery, signal?: AbortSignal): Promise<SeriesFrame>;
}
/**
 * Manifold Markets public confidence & prediction market adapter (CORS-native JSON API).
 */
export declare class ManifoldSource implements ObservationSource {
    readonly id = "manifold";
    readonly kind: "manifold";
    private readonly fetchImpl;
    private readonly snapshotBaseUrl;
    private datasets;
    constructor(datasets: CatalogDataset[], opts?: AdapterOptions);
    setDatasets(datasets: CatalogDataset[]): void;
    capabilities(): SourceCapabilities;
    catalog(): Promise<CatalogDataset[]>;
    forecasts(request?: ForecastQuery, signal?: AbortSignal): Promise<ForecastObservation[]>;
    query(request: ObservationQuery, signal?: AbortSignal): Promise<SeriesFrame>;
}
//# sourceMappingURL=markets.d.ts.map