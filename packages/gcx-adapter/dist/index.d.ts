export * from './types.js';
export * from './gcx-source.js';
export * from './demo-source.js';
import type { AlertDefinition, AppConfig, DataSource, Event, MetricCatalogEntry, PromQuery, SeriesFrame, TraceQuery } from '@observatory/shared';
import type { GrafanaSource } from './types.js';
export declare class HybridGrafanaSource implements GrafanaSource {
    private demo;
    private gcx;
    private currentMode;
    constructor(config: Pick<AppConfig, 'mode' | 'gcxBinaryPath' | 'grafanaContext' | 'defaultDatasource'>);
    get mode(): 'demo' | 'gcx';
    reconfigure(config: Pick<AppConfig, 'mode' | 'gcxBinaryPath' | 'grafanaContext' | 'defaultDatasource'>): void;
    private active;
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
//# sourceMappingURL=index.d.ts.map