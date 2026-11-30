import { type BaselineResult, type DataLoadLogEntry, type DetectionEvent, type DetectorSpec, type Event, type Expr, type QueryPlan, type RegisterMetricByUrlInput, type RegisterMetricByUrlResult, type StatisticalRegister, type WorldFrame } from '@observatory/shared';
export interface EmbedPlanResult {
    plan: QueryPlan;
    worldFrame: WorldFrame;
    registers: StatisticalRegister[];
    baselines: BaselineResult[];
    detections: DetectionEvent[];
    events?: Event[];
    loadEvents?: DataLoadLogEntry[];
}
export interface EmbedRuntime {
    executePlan(body: {
        ast: Expr;
        start?: string | undefined;
        end?: string | undefined;
        step?: string | undefined;
        includeBaseline?: boolean | undefined;
        includeDetections?: boolean | undefined;
        detector?: DetectorSpec | undefined;
    }): Promise<EmbedPlanResult>;
    registerMetricByUrl(input: RegisterMetricByUrlInput): Promise<RegisterMetricByUrlResult>;
}
export interface EmbedRuntimeOptions {
    /**
     * When false, external network fetches from public data adapters and
     * `register_metric()` are blocked (demo telemetry and synthetic worlds still
     * work offline). Defaults to true.
     */
    allowNetwork?: boolean | undefined;
    /** Optional custom fetch implementation when allowNetwork is true. */
    fetchImpl?: typeof fetch | undefined;
    /**
     * Base URL of an Observatory host providing CORS-enabled `/proxy/<service>/*`
     * routes for non-CORS public APIs (Yahoo Finance, Stooq, GDELT, Polymarket,
     * Kalshi, Manifold). Defaults to `'https://rts.cognotik.com'` in browser
     * environments. Pass `''` to disable proxy rewriting.
     */
    proxyBaseUrl?: string | undefined;
    /** Default datasource name for PromQL pushdown planning. */
    defaultDatasource?: string | undefined;
}
export declare const DEFAULT_PROXY_BASE_URL = "https://rts.cognotik.com";
export declare function rewriteProxyUrl(rawUrl: string, proxyBaseUrl: string): string;
/**
 * Creates a lightweight, sandbox-safe Observatory runtime that requires zero
 * backend server, zero localStorage, and zero IndexedDB.
 */
export declare function createEmbedRuntime(options?: EmbedRuntimeOptions): EmbedRuntime;
//# sourceMappingURL=runtime.d.ts.map