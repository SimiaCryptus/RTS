import type { BaselineResult, DetectionEvent, QueryPlan, StatisticalRegister, WorldFrame, WorldFrameRow } from '@observatory/shared';
import { type EmbedRuntime } from './runtime.js';
export type EmbedWebRStatus = 'idle' | 'loading' | 'ready' | 'error';
export type EmbedTheme = 'light' | 'dark';
export interface REmbedEvalResult {
    stdout: string;
    stderr: string;
    error?: string | undefined;
    plots: string[];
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
export interface EmbedEngineOptions {
    /** Custom baseUrl for webR WASM/worker assets (defaults to webR's CDN). */
    webrBaseUrl?: string | undefined;
    /** Whether to load the bundled `observatory` R package on init (default true). */
    includeObservatory?: boolean | undefined;
    /** Allow external network data fetches from Observatory sources (default false). */
    allowNetwork?: boolean | undefined;
    /** Optional custom EmbedRuntime instance. */
    runtime?: EmbedRuntime | undefined;
    /** Default time range start (default 'now-5y'). */
    defaultStart?: string | undefined;
    /** Default time range end (default 'now'). */
    defaultEnd?: string | undefined;
}
export interface EmbedEvalOptions {
    start?: string | undefined;
    end?: string | undefined;
    theme?: EmbedTheme | undefined;
    plotWidth?: number | undefined;
    plotHeight?: number | undefined;
}
/**
 * Self-contained, sandbox-safe WebR execution engine for embedded R components.
 * Supports both pure R (stats, graphics, data.frames) and the Observatory R DSL.
 */
export declare class ObservatoryEmbedEngine {
    private webR;
    private status;
    private lastError;
    private initPromise;
    private listeners;
    private readonly runtime;
    private readonly includeObservatory;
    private readonly webrBaseUrl;
    private defaultStart;
    private defaultEnd;
    private evalChain;
    constructor(options?: EmbedEngineOptions);
    getStatus(): {
        status: EmbedWebRStatus;
        error?: string | undefined;
    };
    subscribe(fn: (status: EmbedWebRStatus, error?: string) => void): () => void;
    private setStatus;
    init(): Promise<void>;
    /** Serializes concurrent evaluations on the same WebR worker cleanly. */
    evaluate(code: string, opts?: EmbedEvalOptions): Promise<REmbedEvalResult>;
    private evaluateInternal;
}
/** Returns a process/frame-shared ObservatoryEmbedEngine so repeated runs reuse the loaded WebR WASM instance. */
export declare function getSharedWebREngine(options?: EmbedEngineOptions): ObservatoryEmbedEngine;
export declare function createWebREngine(options?: EmbedEngineOptions): ObservatoryEmbedEngine;
//# sourceMappingURL=engine.d.ts.map