import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AlertInboxItem,
  AppConfig,
  DetectionEvent,
  MonitorDefinition,
  MonitorRun,
  Provenance,
  StatisticalRegister,
} from '@observatory/shared';

export class ObservatoryStore {
  private db: DatabaseSync;

  constructor(dbPath: string) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;

      CREATE TABLE IF NOT EXISTS app_config (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS register_state (
        id TEXT PRIMARY KEY,
        metric TEXT NOT NULL,
        tag TEXT NOT NULL,
        window TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS monitor (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        last_state TEXT NOT NULL DEFAULT 'never_run',
        last_run_at TEXT,
        payload_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS monitor_run (
        id TEXT PRIMARY KEY,
        monitor_id TEXT NOT NULL,
        ran_at TEXT NOT NULL,
        duration_ms INTEGER NOT NULL,
        status TEXT NOT NULL,
        detections_count INTEGER NOT NULL,
        max_severity REAL NOT NULL,
        max_score REAL NOT NULL,
        error_message TEXT,
        provenance_id TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_monitor_run_mid ON monitor_run(monitor_id, ran_at DESC);

      CREATE TABLE IF NOT EXISTS detection_event (
        id TEXT PRIMARY KEY,
        monitor_id TEXT NOT NULL,
        start_time TEXT NOT NULL,
        severity REAL NOT NULL,
        feedback TEXT NOT NULL DEFAULT 'unreviewed',
        payload_json TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_detection_mid ON detection_event(monitor_id, start_time DESC);

      CREATE TABLE IF NOT EXISTS alert_inbox (
        id TEXT PRIMARY KEY,
        monitor_id TEXT NOT NULL,
        event_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        severity REAL NOT NULL,
        acknowledged INTEGER NOT NULL DEFAULT 0,
        payload_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS provenance_log (
        id TEXT PRIMARY KEY,
        expression_id TEXT NOT NULL,
        evaluated_at TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS query_cache (
        cache_key TEXT PRIMARY KEY,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );
    `);
  }

  // --- Config ---
  getConfig(): Partial<AppConfig> | null {
    const row = this.db.prepare('SELECT value_json FROM app_config WHERE key = ?').get('main') as
      | { value_json: string }
      | undefined;
    return row ? (JSON.parse(row.value_json) as Partial<AppConfig>) : null;
  }

  saveConfig(cfg: Partial<AppConfig>): void {
    this.db
      .prepare(
        `INSERT INTO app_config (key, value_json, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
      )
      .run('main', JSON.stringify(cfg), new Date().toISOString());
  }

  // --- Registers ---
  upsertRegister(reg: StatisticalRegister): void {
    this.db
      .prepare(
        `INSERT INTO register_state (id, metric, tag, window, payload_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           payload_json = excluded.payload_json,
           updated_at = excluded.updated_at`,
      )
      .run(reg.id, reg.metric, reg.tag, reg.window, JSON.stringify(reg), reg.updatedAt);
  }

  listRegisters(limit = 100): StatisticalRegister[] {
    const rows = this.db
      .prepare('SELECT payload_json FROM register_state ORDER BY updated_at DESC LIMIT ?')
      .all(limit) as Array<{ payload_json: string }>;
    return rows.map((r) => JSON.parse(r.payload_json) as StatisticalRegister);
  }

  // --- Monitors ---
  upsertMonitor(mon: MonitorDefinition): void {
    this.db
      .prepare(
        `INSERT INTO monitor (id, name, enabled, last_state, last_run_at, payload_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           enabled = excluded.enabled,
           last_state = excluded.last_state,
           last_run_at = excluded.last_run_at,
           payload_json = excluded.payload_json,
           updated_at = excluded.updated_at`,
      )
      .run(
        mon.id,
        mon.name,
        mon.enabled ? 1 : 0,
        mon.lastState,
        mon.lastRunAt ?? null,
        JSON.stringify(mon),
        mon.updatedAt,
      );
  }

  listMonitors(): MonitorDefinition[] {
    const rows = this.db.prepare('SELECT payload_json FROM monitor ORDER BY updated_at DESC').all() as Array<{
      payload_json: string;
    }>;
    return rows.map((r) => JSON.parse(r.payload_json) as MonitorDefinition);
  }

  getMonitor(id: string): MonitorDefinition | null {
    const row = this.db.prepare('SELECT payload_json FROM monitor WHERE id = ?').get(id) as
      | { payload_json: string }
      | undefined;
    return row ? (JSON.parse(row.payload_json) as MonitorDefinition) : null;
  }

  deleteMonitor(id: string): void {
    this.db.prepare('DELETE FROM monitor WHERE id = ?').run(id);
  }

  // --- Monitor Runs ---
  recordMonitorRun(run: MonitorRun): void {
    this.db
      .prepare(
        `INSERT INTO monitor_run (id, monitor_id, ran_at, duration_ms, status, detections_count, max_severity, max_score, error_message, provenance_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        run.id,
        run.monitorId,
        run.ranAt,
        run.durationMs,
        run.status,
        run.detectionsCount,
        run.maxSeverity,
        run.maxScore,
        run.errorMessage ?? null,
        run.provenanceId,
      );
  }

  listMonitorRuns(monitorId: string, limit = 50): MonitorRun[] {
    const rows = this.db
      .prepare(
        `SELECT id, monitor_id, ran_at, duration_ms, status, detections_count, max_severity, max_score, error_message, provenance_id
         FROM monitor_run WHERE monitor_id = ? ORDER BY ran_at DESC LIMIT ?`,
      )
      .all(monitorId, limit) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      monitorId: String(r.monitor_id),
      ranAt: String(r.ran_at),
      durationMs: Number(r.duration_ms),
      status: r.status as MonitorRun['status'],
      detectionsCount: Number(r.detections_count),
      maxSeverity: Number(r.max_severity),
      maxScore: Number(r.max_score),
      errorMessage: r.error_message ? String(r.error_message) : undefined,
      provenanceId: String(r.provenance_id),
    }));
  }

  // --- Detection Events ---
  recordDetectionEvent(ev: DetectionEvent): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO detection_event (id, monitor_id, start_time, severity, feedback, payload_json)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(ev.id, ev.monitorId, ev.start, ev.severity, ev.feedback ?? 'unreviewed', JSON.stringify(ev));
  }

  listDetectionEvents(monitorId?: string, limit = 100): DetectionEvent[] {
    const rows = monitorId
      ? (this.db
          .prepare('SELECT payload_json FROM detection_event WHERE monitor_id = ? ORDER BY start_time DESC LIMIT ?')
          .all(monitorId, limit) as Array<{ payload_json: string }>)
      : (this.db
          .prepare('SELECT payload_json FROM detection_event ORDER BY start_time DESC LIMIT ?')
          .all(limit) as Array<{ payload_json: string }>);
    return rows.map((r) => JSON.parse(r.payload_json) as DetectionEvent);
  }

  setDetectionFeedback(eventId: string, feedback: 'true_positive' | 'false_positive' | 'unreviewed'): DetectionEvent | null {
    const row = this.db.prepare('SELECT payload_json FROM detection_event WHERE id = ?').get(eventId) as
      | { payload_json: string }
      | undefined;
    if (!row) return null;
    const ev = JSON.parse(row.payload_json) as DetectionEvent;
    ev.feedback = feedback;
    this.db
      .prepare('UPDATE detection_event SET feedback = ?, payload_json = ? WHERE id = ?')
      .run(feedback, JSON.stringify(ev), eventId);
    return ev;
  }

  // --- Alert Inbox ---
  recordAlertInbox(item: AlertInboxItem): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO alert_inbox (id, monitor_id, event_id, created_at, severity, acknowledged, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        item.id,
        item.monitorId,
        item.eventId,
        item.createdAt,
        item.severity,
        item.acknowledged ? 1 : 0,
        JSON.stringify(item),
      );
  }

  listAlertInbox(limit = 100): AlertInboxItem[] {
    const rows = this.db
      .prepare('SELECT payload_json FROM alert_inbox ORDER BY created_at DESC LIMIT ?')
      .all(limit) as Array<{ payload_json: string }>;
    return rows.map((r) => JSON.parse(r.payload_json) as AlertInboxItem);
  }

  acknowledgeAlert(id: string): AlertInboxItem | null {
    const row = this.db.prepare('SELECT payload_json FROM alert_inbox WHERE id = ?').get(id) as
      | { payload_json: string }
      | undefined;
    if (!row) return null;
    const item = JSON.parse(row.payload_json) as AlertInboxItem;
    item.acknowledged = true;
    this.db
      .prepare('UPDATE alert_inbox SET acknowledged = 1, payload_json = ? WHERE id = ?')
      .run(JSON.stringify(item), id);
    return item;
  }

  // --- Provenance Log ---
  recordProvenance(prov: Provenance): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO provenance_log (id, expression_id, evaluated_at, payload_json)
         VALUES (?, ?, ?, ?)`,
      )
      .run(prov.id, prov.expressionId, prov.evaluatedAt, JSON.stringify(prov));
  }

  getProvenance(id: string): Provenance | null {
    const row = this.db.prepare('SELECT payload_json FROM provenance_log WHERE id = ?').get(id) as
      | { payload_json: string }
      | undefined;
    return row ? (JSON.parse(row.payload_json) as Provenance) : null;
  }

  listRecentProvenance(limit = 30): Provenance[] {
    const rows = this.db
      .prepare('SELECT payload_json FROM provenance_log ORDER BY evaluated_at DESC LIMIT ?')
      .all(limit) as Array<{ payload_json: string }>;
    return rows.map((r) => JSON.parse(r.payload_json) as Provenance);
  }

  // --- Query Cache ---
  getCached<T>(cacheKey: string): T | null {
    const row = this.db
      .prepare('SELECT payload_json, expires_at FROM query_cache WHERE cache_key = ?')
      .get(cacheKey) as { payload_json: string; expires_at: string } | undefined;
    if (!row) return null;
    if (Date.parse(row.expires_at) < Date.now()) {
      this.db.prepare('DELETE FROM query_cache WHERE cache_key = ?').run(cacheKey);
      return null;
    }
    return JSON.parse(row.payload_json) as T;
  }

  setCached(cacheKey: string, value: unknown, ttlSeconds = 45): void {
    const now = Date.now();
    this.db
      .prepare(
        `INSERT OR REPLACE INTO query_cache (cache_key, created_at, expires_at, payload_json)
         VALUES (?, ?, ?, ?)`,
      )
      .run(cacheKey, new Date(now).toISOString(), new Date(now + ttlSeconds * 1000).toISOString(), JSON.stringify(value));
  }

  getStats(): {
    registers: number;
    monitors: number;
    monitorRuns: number;
    detections: number;
    unackedAlerts: number;
    provenanceRecords: number;
    cachedQueries: number;
  } {
    const count = (sql: string) => Number((this.db.prepare(sql).get() as { c: number }).c);
    return {
      registers: count('SELECT COUNT(*) as c FROM register_state'),
      monitors: count('SELECT COUNT(*) as c FROM monitor'),
      monitorRuns: count('SELECT COUNT(*) as c FROM monitor_run'),
      detections: count('SELECT COUNT(*) as c FROM detection_event'),
      unackedAlerts: count('SELECT COUNT(*) as c FROM alert_inbox WHERE acknowledged = 0'),
      provenanceRecords: count('SELECT COUNT(*) as c FROM provenance_log'),
      cachedQueries: count('SELECT COUNT(*) as c FROM query_cache'),
    };
  }

  close(): void {
    this.db.close();
  }
}
