import { type Expr, type MetricCatalogEntry, type QueryPlan, type SeriesFrame, type Tag, type TagRef, type WorldFrame } from '@observatory/shared';
export interface PlannerContext {
    catalog: MetricCatalogEntry[];
    tags: Tag[];
    grafanaContext?: string;
    defaultDatasource?: string;
    defaultStart?: string;
    defaultEnd?: string;
    defaultStep?: string;
}
/**
 * Pushdown Planner (Section 12):
 * Splits an analytical R Expression AST into:
 *   1. Grafana-compatible PromQL / TraceQL pushdown queries (filtering, rate, delta, label grouping, basic aggregations)
 *   2. Local webR / RegisterRuntime steps (quantiles, registers, baselines, detectors, event-relative, arbitrary R)
 * Also runs Semantic Statistical Typing diagnostics (Section 46).
 */
export declare function planExpression(ast: Expr, ctx: PlannerContext): QueryPlan;
export declare function computeCacheKey(ast: Expr, ctx: Pick<PlannerContext, 'grafanaContext' | 'defaultDatasource'>, start: string, end: string, step: string): string;
/**
 * Converts one or more SeriesFrames into a normalized WorldFrame
 * suitable for webR `c("world_frame", "data.frame")`, UI charts, and registers.
 */
export declare function seriesFramesToWorldFrame(frames: SeriesFrame[], plan: QueryPlan, extraTags?: TagRef[]): WorldFrame;
//# sourceMappingURL=index.d.ts.map