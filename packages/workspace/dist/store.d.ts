import type { AlertInboxItem, AppConfig, DetectionEvent, MonitorDefinition, MonitorRun, Provenance, StatisticalRegister } from '@observatory/shared';
import type { IObservatoryStore, StoreStats } from './interfaces.js';
export declare class ObservatoryStore implements IObservatoryStore {
    private db;
    constructor(dbPath: string);
    private initSchema;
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
export declare const NodeObservatoryStore: typeof ObservatoryStore;
//# sourceMappingURL=store.d.ts.map