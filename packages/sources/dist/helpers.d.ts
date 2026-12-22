import { type CatalogDataset, type MetricSeries, type Provenance, type SeriesFrame, type SourceRef, type TimePoint } from '@observatory/shared';
export type FetchLike = typeof fetch;
export interface AdapterOptions {
    fetchImpl?: FetchLike;
    snapshotBaseUrl?: string;
}
export declare function buildProvenance(source: SourceRef[], expressionId: string, parameters?: Record<string, unknown>): Provenance;
export declare function buildSeriesFrame(series: MetricSeries[], provenance: Provenance, stepSeconds?: number): SeriesFrame;
export declare function resolveSourceTimeBound(input: string | undefined, defaultMs: number, nowMs?: number): number;
export declare function filterSeriesFrameByTimeRange(frame: SeriesFrame, start?: string, end?: string, nowMs?: number): SeriesFrame;
export declare function parseIsoOrPeriodTimestamp(raw: string): number | null;
export declare function fetchSnapshotFallback(dataset: CatalogDataset, fetchImpl: FetchLike, snapshotBaseUrl?: string, signal?: AbortSignal): Promise<TimePoint[] | null>;
export declare function fetchMultiSeriesSnapshot(dataset: CatalogDataset, fetchImpl: FetchLike, snapshotBaseUrl?: string, signal?: AbortSignal): Promise<Record<string, TimePoint[]> | null>;
export declare function generateDeterministicFallbackSeries(dataset: CatalogDataset, points?: number, variantKey?: string): TimePoint[];
//# sourceMappingURL=helpers.d.ts.map