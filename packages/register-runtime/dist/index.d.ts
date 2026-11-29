import { type BaselineResult, type CorrelationMatch, type DetectionEvent, type DetectorSpec, type Event, type EventRelativeResult, type MetricSeries, type Moments, type QuantileSketch, type RegisterDynamics, type StatisticalRegister, type TimePoint } from '@observatory/shared';
export declare function quantileSorted(sorted: number[], p: number): number;
export declare function computeMoments(values: number[]): Moments;
export declare function computeQuantiles(values: number[]): QuantileSketch;
export declare function computeDynamics(samples: TimePoint[]): RegisterDynamics;
/**
 * Computes a StatisticalRegister R(x, q, h) (Section 9).
 */
export declare function computeStatisticalRegister(series: MetricSeries, window?: string): StatisticalRegister;
/**
 * Computes a robust Baseline model with optional seasonal harmonics and 90/95/99% confidence bands (Section 21).
 */
export declare function computeBaseline(series: MetricSeries, options?: {
    seasonal?: 'none' | 'hourly' | 'daily' | 'weekly';
}): BaselineResult;
/**
 * Runs a detector over a MetricSeries and collapses contiguous triggered spans into DetectionEvents (Section 19, 22).
 */
export declare function runDetector(series: MetricSeries, detector: DetectorSpec, opts?: {
    monitorId?: string;
    monitorName?: string;
    persistenceMinutes?: number;
}): DetectionEvent[];
/**
 * Lagged Pearson correlation across candidate series against a target series (Section 24).
 */
export declare function correlateSeries(target: MetricSeries, candidates: MetricSeries[], opts?: {
    maxLagMinutes?: number;
}): CorrelationMatch[];
/**
 * Event-relative analysis: aligns telemetry around tau = t - t_event (Section 23).
 */
export declare function computeEventRelative(series: MetricSeries, events: Event[], opts?: {
    eventTag?: string;
    beforeMinutes?: number;
    afterMinutes?: number;
    binMinutes?: number;
}): EventRelativeResult;
//# sourceMappingURL=index.d.ts.map