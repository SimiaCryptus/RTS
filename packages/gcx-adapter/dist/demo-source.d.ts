import { type AlertDefinition, type DataSource, type Event, type MetricCatalogEntry, type PromQuery, type SeriesFrame, type TraceQuery } from '@observatory/shared';
import { type GrafanaSource } from './types.js';
export declare const DEMO_METRIC_CATALOG: MetricCatalogEntry[];
export declare class DemoGrafanaSource implements GrafanaSource {
    readonly mode: "demo";
    private anchorNowMs;
    constructor(anchorNowMs?: number);
    private getAnchorMs;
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
//# sourceMappingURL=demo-source.d.ts.map