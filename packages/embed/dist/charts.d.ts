import type { BaselineResult, DetectionEvent, WorldFrame, WorldFrameRow } from '@observatory/shared';
/**
 * Renders a WorldFrame (+ optional baselines and anomaly detections) as a
 * responsive, zero-dependency SVG time-series chart with legend.
 */
export declare function renderWorldFrameChart(frame: WorldFrame, options?: {
    baselines?: readonly BaselineResult[] | undefined;
    detections?: readonly DetectionEvent[] | undefined;
    dark?: boolean | undefined;
    height?: number | undefined;
}): HTMLElement | null;
/**
 * Renders a tabular data frame as a clean, scrollable HTML table (textContent only, XSS-safe).
 */
export declare function renderDataFrameTable(columns: readonly string[], rows: readonly WorldFrameRow[], maxRows?: number): HTMLElement;
//# sourceMappingURL=charts.d.ts.map