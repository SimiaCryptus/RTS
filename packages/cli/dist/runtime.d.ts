import { type BaselineResult, type CatalogDataset, type DataLoadLogEntry, type DetectionEvent, type DetectorSpec, type Event, type Expr, type MetricCatalogEntry, type QueryPlan, type RegisterMetricByUrlInput, type RegisterMetricByUrlResult, type StatisticalRegister, type Tag, type WorldFrame } from '@observatory/shared';
export interface PlanExecutionResult {
    plan: QueryPlan;
    worldFrame: WorldFrame;
    registers: StatisticalRegister[];
    baselines: BaselineResult[];
    detections: DetectionEvent[];
    events?: Event[] | undefined;
    loadEvents: DataLoadLogEntry[];
}
export interface CliRuntime {
    executePlan(body: {
        ast: Expr;
        start?: string | undefined;
        end?: string | undefined;
        step?: string | undefined;
        includeBaseline?: boolean | undefined;
        includeDetections?: boolean | undefined;
        detector?: DetectorSpec | undefined;
    }): Promise<PlanExecutionResult>;
    registerMetricByUrl(input: RegisterMetricByUrlInput): Promise<RegisterMetricByUrlResult>;
    listCatalog(): Promise<{
        datasets: CatalogDataset[];
        metrics: MetricCatalogEntry[];
    }>;
}
export interface CliRuntimeOptions {
    allowNetwork?: boolean | undefined;
    tags?: Tag[] | undefined;
    defaultDatasource?: string | undefined;
    fetchImpl?: typeof fetch | undefined;
}
export declare function createCliRuntime(options?: CliRuntimeOptions): CliRuntime;
//# sourceMappingURL=runtime.d.ts.map