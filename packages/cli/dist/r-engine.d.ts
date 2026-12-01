import type { BaselineResult, DetectionEvent, QueryPlan, StatisticalRegister, WorldFrame, WorldFrameRow } from '@observatory/shared';
import type { CliRuntime } from './runtime.js';
export type PlotFormat = 'png' | 'svg';
export interface CapturedPlot {
    index: number;
    format: PlotFormat;
    mimeType: string;
    byteLength: number;
    filePath?: string | undefined;
    dataUrl?: string | undefined;
}
export interface RScriptEvalResult {
    ok: boolean;
    source?: string | undefined;
    stdout: string;
    stderr: string;
    loadLogs: string[];
    error?: string | undefined;
    plots: CapturedPlot[];
    dataframe?: {
        columns: string[];
        rows: WorldFrameRow[];
        tags: string[];
        semanticType: string;
    } | undefined;
    worldFrames: WorldFrame[];
    plans: QueryPlan[];
    registers: StatisticalRegister[];
    baselines: BaselineResult[];
    detections: DetectionEvent[];
    durationMs: number;
}
export interface NodeWebREngineOptions {
    runtime: CliRuntime;
    webrDir?: string | undefined;
    allowNetwork?: boolean | undefined;
    includeObservatory?: boolean | undefined;
    defaultStart?: string | undefined;
    defaultEnd?: string | undefined;
    quiet?: boolean | undefined;
}
export interface NodeWebREvalOptions {
    source?: string | undefined;
    start?: string | undefined;
    end?: string | undefined;
    step?: string | undefined;
    plotDir?: string | undefined;
    plotPrefix?: string | undefined;
    plotFormat?: PlotFormat | undefined;
    plotWidth?: number | undefined;
    plotHeight?: number | undefined;
    includePlotDataUrls?: boolean | undefined;
    timeoutMs?: number | undefined;
}
export declare class NodeObservatoryREngine {
    private webR;
    private initPromise;
    private readonly runtime;
    private readonly webrDir;
    private readonly allowNetwork;
    private readonly includeObservatory;
    private readonly defaultStart;
    private readonly defaultEnd;
    private readonly quiet;
    constructor(options: NodeWebREngineOptions);
    init(): Promise<void>;
    close(): void;
    evaluate(code: string, opts?: NodeWebREvalOptions): Promise<RScriptEvalResult>;
    private resetPlotDevice;
    private collectPlots;
    private evaluateInternal;
}
//# sourceMappingURL=r-engine.d.ts.map