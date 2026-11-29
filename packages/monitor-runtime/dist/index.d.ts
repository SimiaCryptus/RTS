import { type AlertInboxItem, type BaselineResult, type CatalogDataset, type DetectionEvent, type MetricSeries, type MonitorDefinition, type MonitorRun, type MonitorSummaryStats, type ObservationQuery, type QueryPlan, type SeriesFrame, type StatisticalRegister, type Tag } from '@observatory/shared';
import type { GrafanaSource } from '@observatory/gcx-adapter';
import type { IObservatoryStore } from '@observatory/workspace';
export interface MonitorDatasetBackend {
    listDatasets(): Promise<CatalogDataset[]>;
    queryDataset(request: ObservationQuery): Promise<SeriesFrame | null>;
}
export interface MonitorEvaluationResult {
    monitor: MonitorDefinition;
    run: MonitorRun;
    plan: QueryPlan;
    series: MetricSeries[];
    baselines: BaselineResult[];
    registers: StatisticalRegister[];
    detections: DetectionEvent[];
    alertsEmitted: AlertInboxItem[];
}
export declare class MonitorEngine {
    private readonly grafana;
    private readonly store;
    private readonly getTags;
    private readonly datasetBackend?;
    private timer;
    private lastAlertTime;
    constructor(grafana: GrafanaSource, store: IObservatoryStore, getTags: () => Tag[], datasetBackend?: MonitorDatasetBackend | undefined);
    start(intervalMs?: number): void;
    stop(): void;
    tickDueMonitors(): Promise<void>;
    evaluateMonitor(monitorId: string): Promise<MonitorEvaluationResult>;
    /**
     * Computes monitor self-statistics & calibration (Section 48: "Every monitor learns").
     */
    summarizeMonitor(monitorId: string): MonitorSummaryStats;
}
//# sourceMappingURL=index.d.ts.map