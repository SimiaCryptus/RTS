import type { AlertInboxItem, AppConfig, Dashboard, DetectionEvent, MonitorDefinition, MonitorRun, Provenance, StatisticalRegister, Tag, WorkspaceFile } from '@observatory/shared';
export interface StoreStats {
    registers: number;
    monitors: number;
    monitorRuns: number;
    detections: number;
    unackedAlerts: number;
    provenanceRecords: number;
    cachedQueries: number;
}
export interface IObservatoryStore {
    getConfig(): Partial<AppConfig> | null;
    saveConfig(cfg: Partial<AppConfig>): void;
    upsertRegister(reg: StatisticalRegister): void;
    listRegisters(limit?: number): StatisticalRegister[];
    upsertMonitor(mon: MonitorDefinition): void;
    listMonitors(): MonitorDefinition[];
    getMonitor(id: string): MonitorDefinition | null;
    deleteMonitor(id: string): void;
    recordMonitorRun(run: MonitorRun): void;
    listMonitorRuns(monitorId: string, limit?: number): MonitorRun[];
    recordDetectionEvent(ev: DetectionEvent): void;
    listDetectionEvents(monitorId?: string, limit?: number): DetectionEvent[];
    setDetectionFeedback(eventId: string, feedback: 'true_positive' | 'false_positive' | 'unreviewed'): DetectionEvent | null;
    recordAlertInbox(item: AlertInboxItem): void;
    listAlertInbox(limit?: number): AlertInboxItem[];
    acknowledgeAlert(id: string): AlertInboxItem | null;
    recordProvenance(prov: Provenance): void;
    getProvenance(id: string): Provenance | null;
    listRecentProvenance(limit?: number): Provenance[];
    getCached<T>(cacheKey: string): T | null;
    setCached(cacheKey: string, value: unknown, ttlSeconds?: number): void;
    getStats(): StoreStats;
    close(): void;
}
export interface IWorkspaceFiles {
    listFiles(): WorkspaceFile[];
    readFile(relPath: string): WorkspaceFile | null;
    writeFile(relPath: string, content: string): WorkspaceFile;
    deleteFile(relPath: string): boolean;
    loadTags(): Tag[];
    loadDashboards(): Dashboard[];
    saveDashboard(dashboard: Dashboard): Dashboard;
}
//# sourceMappingURL=interfaces.d.ts.map