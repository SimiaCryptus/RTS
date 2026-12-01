import type { BaselineResult, Dashboard, DataLoadLogEntry, DetectionEvent, MetricSeries, SemanticDiagnostic, StatisticalRegister } from '@observatory/shared';
import type { CliRuntime } from './runtime.js';
export interface PanelRunResult {
    id: string;
    title: string;
    expressionId: string;
    sourceFile?: string | undefined;
    ok: boolean;
    error?: string | undefined;
    durationMs: number;
    unit?: string | undefined;
    yLabel?: string | undefined;
    seriesCount: number;
    sampleCount: number;
    series: MetricSeries[];
    registers: StatisticalRegister[];
    baselines: BaselineResult[];
    detections: DetectionEvent[];
    diagnostics: SemanticDiagnostic[];
    loadEvents: DataLoadLogEntry[];
}
export interface DashboardRunResult {
    ok: boolean;
    id: string;
    title: string;
    description?: string | undefined;
    sourceFile?: string | undefined;
    tags: string[];
    range: {
        start: string;
        end: string;
        step?: string | undefined;
    };
    durationMs: number;
    panelCount: number;
    okPanelCount: number;
    failedPanelCount: number;
    totalDetections: number;
    panels: PanelRunResult[];
}
export interface DashboardRunOptions {
    start?: string | undefined;
    end?: string | undefined;
    step?: string | undefined;
    includeBaseline?: boolean | undefined;
    includeDetections?: boolean | undefined;
}
export declare function runDashboard(dashboard: Dashboard, runtime: CliRuntime, opts?: DashboardRunOptions): Promise<DashboardRunResult>;
//# sourceMappingURL=dashboard.d.ts.map