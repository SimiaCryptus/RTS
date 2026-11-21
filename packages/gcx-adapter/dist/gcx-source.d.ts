import { type AlertDefinition, type DataSource, type Event, type GcxStatus, type MetricCatalogEntry, type PromQuery, type SeriesFrame, type TraceQuery } from '@observatory/shared';
import { type GrafanaSource } from './types.js';
/**
 * Strictly whitelisted gcx command categories (Section 40).
 * No arbitrary CLI argument passthrough is permitted, and verbose
 * credential-logging flags (--debug-http, -vvv, etc.) are never passed.
 */
export type AllowedGcxCommand = {
    kind: 'Version';
} | {
    kind: 'MetricsQuery';
    query: PromQuery;
} | {
    kind: 'TraceMetricsQuery';
    query: TraceQuery;
} | {
    kind: 'DatasourcesList';
} | {
    kind: 'AlertsList';
} | {
    kind: 'ResourceInspect';
    resourceType: 'dashboards' | 'folders' | 'datasources' | 'alerts';
};
export interface GcxAdapterOptions {
    binaryPath?: string;
    context?: string;
    defaultDatasource?: string;
    timeoutMs?: number;
}
export declare function buildWhitelistedArgs(cmd: AllowedGcxCommand, context?: string): string[];
export declare function runGcxProcess(binaryPath: string, args: string[], timeoutMs?: number): Promise<{
    stdout: string;
    stderr: string;
    code: number;
}>;
export declare function detectGcx(binaryPath?: string): Promise<GcxStatus>;
export declare class GcxGrafanaSource implements GrafanaSource {
    readonly mode: "gcx";
    private binaryPath;
    private context?;
    private defaultDatasource?;
    private timeoutMs;
    constructor(opts?: GcxAdapterOptions);
    private execJson;
    queryMetrics(query: PromQuery): Promise<SeriesFrame>;
    queryTraceMetrics(query: TraceQuery): Promise<SeriesFrame>;
    inspectDatasources(): Promise<DataSource[]>;
    inspectAlerts(): Promise<AlertDefinition[]>;
    inspectResources(type: string): Promise<unknown[]>;
    listMetricCatalog(): Promise<MetricCatalogEntry[]>;
    queryEvents(): Promise<Event[]>;
}
//# sourceMappingURL=gcx-source.d.ts.map