import type { CatalogDataset, ForecastObservation, ForecastQuery, ObservationQuery, ObservationSource, SeriesFrame, SourceCapabilities } from '@observatory/shared';
import { type AdapterOptions } from './helpers.js';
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
//# sourceMappingURL=markets.d.ts.map