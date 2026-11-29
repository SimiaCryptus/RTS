import type { AlertDefinition, DataSource, Event, MetricCatalogEntry, PromQuery, SeriesFrame, TraceQuery } from '@observatory/shared';
export interface GrafanaSource {
    readonly mode: 'demo' | 'gcx';
    queryMetrics(query: PromQuery): Promise<SeriesFrame>;
    queryTraceMetrics(query: TraceQuery): Promise<SeriesFrame>;
    inspectDatasources(): Promise<DataSource[]>;
    inspectAlerts(): Promise<AlertDefinition[]>;
    inspectResources(type: string): Promise<unknown[]>;
    listMetricCatalog(): Promise<MetricCatalogEntry[]>;
    queryEvents(opts?: {
        selector?: string;
        start?: string;
        end?: string;
    }): Promise<Event[]>;
}
/**
 * Parses relative time strings like "now", "now-1h", "now-30m", "now-2d", "now-5y", "all", or ISO strings to Unix ms.
 */
export declare function resolveTimeBound(input: string | undefined, nowMs?: number): number;
export declare function parseDurationSeconds(input: string | undefined, fallback?: number): number;
//# sourceMappingURL=types.d.ts.map