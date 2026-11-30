import type {
  AlertInboxItem,
  AppConfig,
  CachePolicy,
  CatalogConfigState,
  DetectionEvent,
  MonitorDefinition,
  MonitorRun,
  Provenance,
  StatisticalRegister,
} from '@observatory/shared';
import type { IObservatoryStore, StoreStats } from '@observatory/workspace';

interface CacheEntry {
  value: unknown;
  createdAt: string;
  expiresAt: string | null; // null when pinned
  pinned?: boolean;
}

interface PersistedStoreState {
  config: Partial<AppConfig> | null;
  registers: Record<string, StatisticalRegister>;
  monitors: Record<string, MonitorDefinition>;
  monitorRuns: MonitorRun[];
  detections: DetectionEvent[];
  alertInbox: AlertInboxItem[];
  provenance: Record<string, Provenance>;
  cache: Record<string, CacheEntry>;
  cachePolicy: CachePolicy;
  catalogConfig?: CatalogConfigState;
}

const DB_NAME = 'observatory-runtime-v1';
const STORE_NAME = 'state';
const STATE_KEY = 'main';

function openIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (db: IDBDatabase | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(db);
    };
    const timer = setTimeout(() => finish(null), 2000);
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => finish(req.result);
      req.onerror = () => finish(null);
      req.onblocked = () => finish(null);
    } catch {
      finish(null);
    }
  });
}

function emptyState(): PersistedStoreState {
  return {
    config: null,
    registers: {},
    monitors: {},
    monitorRuns: [],
    detections: [],
    alertInbox: [],
    provenance: {},
    cache: {},
    cachePolicy: 'cache-if-useful',
  };
}

/**
 * Browser-side IObservatoryStore backed by synchronous in-memory state +
 * debounced IndexedDB persistence (gracefully degrades to memory-only in
 * private/incognito sessions).
 */
export class BrowserObservatoryStore implements IObservatoryStore {
  private state: PersistedStoreState = emptyState();
  private db: IDBDatabase | null = null;
  private persistTimer: ReturnType<typeof setTimeout> | null = null;
  private hydrated = false;

  async hydrate(): Promise<void> {
    if (this.hydrated) return;
    this.hydrated = true;
    this.db = await openIdb();
    if (!this.db) return;

    const loaded = await new Promise<PersistedStoreState | null>((resolve) => {
      try {
        const tx = this.db!.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(STATE_KEY);
        req.onsuccess = () => resolve((req.result as PersistedStoreState | undefined) ?? null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });

    if (loaded) {
      this.state = {
        ...emptyState(),
        ...loaded,
      };
    }
  }

  private schedulePersist(): void {
    if (!this.db) return;
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      if (!this.db) return;
      try {
        const tx = this.db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(this.state, STATE_KEY);
      } catch {
        // Ignore quota / incognito persistence errors
      }
    }, 150);
  }

  // --- Config ---
  getConfig(): Partial<AppConfig> | null {
    return this.state.config ? { ...this.state.config } : null;
  }

  saveConfig(cfg: Partial<AppConfig>): void {
    this.state.config = { ...(this.state.config ?? {}), ...cfg };
    this.schedulePersist();
  }

  getCachePolicy(): CachePolicy {
    return this.state.cachePolicy;
  }

  setCachePolicy(policy: CachePolicy): void {
    this.state.cachePolicy = policy;
    this.schedulePersist();
  }

  getCatalogConfig(): CatalogConfigState | null {
    return this.state.catalogConfig
      ? {
          sets: { ...this.state.catalogConfig.sets },
          customEntries: [...(this.state.catalogConfig.customEntries ?? [])],
        }
      : null;
  }

  saveCatalogConfig(cfg: CatalogConfigState): void {
    this.state.catalogConfig = {
      sets: { ...cfg.sets },
      customEntries: [...(cfg.customEntries ?? [])],
    };
    this.schedulePersist();
  }

  // --- Registers ---
  upsertRegister(reg: StatisticalRegister): void {
    this.state.registers[reg.id] = reg;
    this.schedulePersist();
  }

  listRegisters(limit = 100): StatisticalRegister[] {
    return Object.values(this.state.registers)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, limit);
  }

  // --- Monitors ---
  upsertMonitor(mon: MonitorDefinition): void {
    this.state.monitors[mon.id] = mon;
    this.schedulePersist();
  }

  listMonitors(): MonitorDefinition[] {
    return Object.values(this.state.monitors).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  getMonitor(id: string): MonitorDefinition | null {
    return this.state.monitors[id] ?? null;
  }

  deleteMonitor(id: string): void {
    delete this.state.monitors[id];
    this.state.monitorRuns = this.state.monitorRuns.filter((r) => r.monitorId !== id);
    this.state.detections = this.state.detections.filter((d) => d.monitorId !== id);
    this.state.alertInbox = this.state.alertInbox.filter((a) => a.monitorId !== id);
    this.schedulePersist();
  }

  // --- Monitor Runs ---
  recordMonitorRun(run: MonitorRun): void {
    this.state.monitorRuns.unshift(run);
    if (this.state.monitorRuns.length > 500) {
      this.state.monitorRuns.length = 500;
    }
    this.schedulePersist();
  }

  listMonitorRuns(monitorId: string, limit = 50): MonitorRun[] {
    return this.state.monitorRuns
      .filter((r) => r.monitorId === monitorId)
      .sort((a, b) => b.ranAt.localeCompare(a.ranAt))
      .slice(0, limit);
  }

  // --- Detections ---
  recordDetectionEvent(ev: DetectionEvent): void {
    const idx = this.state.detections.findIndex((d) => d.id === ev.id);
    if (idx >= 0) this.state.detections[idx] = ev;
    else this.state.detections.unshift(ev);
    if (this.state.detections.length > 500) {
      this.state.detections.length = 500;
    }
    this.schedulePersist();
  }

  listDetectionEvents(monitorId?: string, limit = 100): DetectionEvent[] {
    const filtered = monitorId
      ? this.state.detections.filter((d) => d.monitorId === monitorId)
      : this.state.detections;
    return [...filtered].sort((a, b) => b.start.localeCompare(a.start)).slice(0, limit);
  }

  setDetectionFeedback(
    eventId: string,
    feedback: 'true_positive' | 'false_positive' | 'unreviewed',
  ): DetectionEvent | null {
    const ev = this.state.detections.find((d) => d.id === eventId);
    if (!ev) return null;
    ev.feedback = feedback;
    this.schedulePersist();
    return { ...ev };
  }

  // --- Alert Inbox ---
  recordAlertInbox(item: AlertInboxItem): void {
    const idx = this.state.alertInbox.findIndex((a) => a.id === item.id);
    if (idx >= 0) this.state.alertInbox[idx] = item;
    else this.state.alertInbox.unshift(item);
    if (this.state.alertInbox.length > 250) {
      this.state.alertInbox.length = 250;
    }
    this.schedulePersist();
  }

  listAlertInbox(limit = 100): AlertInboxItem[] {
    return [...this.state.alertInbox]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  }

  acknowledgeAlert(id: string): AlertInboxItem | null {
    const item = this.state.alertInbox.find((a) => a.id === id);
    if (!item) return null;
    item.acknowledged = true;
    this.schedulePersist();
    return { ...item };
  }

  // --- Provenance ---
  recordProvenance(prov: Provenance): void {
    this.state.provenance[prov.id] = prov;
    const keys = Object.keys(this.state.provenance);
    if (keys.length > 200) {
      const sorted = Object.values(this.state.provenance).sort((a, b) =>
        b.evaluatedAt.localeCompare(a.evaluatedAt),
      );
      this.state.provenance = Object.fromEntries(sorted.slice(0, 200).map((p) => [p.id, p]));
    }
    this.schedulePersist();
  }

  getProvenance(id: string): Provenance | null {
    return this.state.provenance[id] ?? null;
  }

  listRecentProvenance(limit = 30): Provenance[] {
    return Object.values(this.state.provenance)
      .sort((a, b) => b.evaluatedAt.localeCompare(a.evaluatedAt))
      .slice(0, limit);
  }

  // --- Query Cache ---
  getCached<T>(cacheKey: string): T | null {
    const entry = this.state.cache[cacheKey];
    if (!entry) return null;
    if (!entry.pinned && entry.expiresAt && Date.parse(entry.expiresAt) < Date.now()) {
      delete this.state.cache[cacheKey];
      return null;
    }
    return entry.value as T;
  }

  setCached(cacheKey: string, value: unknown, ttlSeconds = 45): void {
    const now = Date.now();
    this.state.cache[cacheKey] = {
      value,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + ttlSeconds * 1000).toISOString(),
      pinned: false,
    };
    this.schedulePersist();
  }

  pinCached(cacheKey: string, value: unknown): void {
    this.state.cache[cacheKey] = {
      value,
      createdAt: new Date().toISOString(),
      expiresAt: null,
      pinned: true,
    };
    this.schedulePersist();
  }

  clearCache(includePinned = false): void {
    if (includePinned) {
      this.state.cache = {};
    } else {
      for (const [k, v] of Object.entries(this.state.cache)) {
        if (!v.pinned) delete this.state.cache[k];
      }
    }
    this.schedulePersist();
  }

  getStats(): StoreStats {
    return {
      registers: Object.keys(this.state.registers).length,
      monitors: Object.keys(this.state.monitors).length,
      monitorRuns: this.state.monitorRuns.length,
      detections: this.state.detections.length,
      unackedAlerts: this.state.alertInbox.filter((a) => !a.acknowledged).length,
      provenanceRecords: Object.keys(this.state.provenance).length,
      cachedQueries: Object.keys(this.state.cache).length,
    };
  }

  close(): void {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    this.db?.close();
    this.db = null;
  }
}
