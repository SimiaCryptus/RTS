import { type CatalogDataset, type Expr, type MetricCatalogEntry, type QueryPlan, type SeriesFrame, type SourceCapabilities, type Tag, type TagRef, type WorldFrame } from '@observatory/shared';
export interface PlannerContext {
    catalog: MetricCatalogEntry[];
    tags: Tag[];
    datasets?: CatalogDataset[];
    capabilities?: SourceCapabilities;
    grafanaContext?: string;
    defaultDatasource?: string;
    defaultStart?: string;
    defaultEnd?: string;
    defaultStep?: string;
}
/**
 * Capability-Driven Pushdown Planner:
 * Splits an analytical R Expression AST into:
 *   1. Source-native pushed queries (when advertised by SourceCapabilities: PromQL/TraceQL/DuckDB/HTTP)
 *   2. Local webR / DuckDB-WASM / RegisterRuntime steps (filters/rate when not pushable, quantiles, registers, baselines, detectors)
 * Also runs Semantic Statistical Typing & Public-Data Honesty Diagnostics.
 */
export declare function planExpression(ast: Expr, ctx: PlannerContext): QueryPlan;
export declare function computeCacheKey(ast: Expr, ctx: Pick<PlannerContext, 'grafanaContext' | 'defaultDatasource'>, start: string, end: string, step: string): string;
/**
 * Converts one or more SeriesFrames into a normalized WorldFrame
 * suitable for webR `c("world_frame", "data.frame")`, UI charts, and registers.
 */
export declare function seriesFramesToWorldFrame(frames: SeriesFrame[], plan: QueryPlan, extraTags?: TagRef[]): WorldFrame;
//# sourceMappingURL=index.d.ts.map