import type {
  AlertDefinition,
  DataSource,
  Event,
  MetricCatalogEntry,
  PromQuery,
  SeriesFrame,
  TraceQuery,
} from '@observatory/shared';

export interface GrafanaSource {
  readonly mode: 'demo' | 'gcx';
  queryMetrics(query: PromQuery): Promise<SeriesFrame>;
  queryTraceMetrics(query: TraceQuery): Promise<SeriesFrame>;
  inspectDatasources(): Promise<DataSource[]>;
  inspectAlerts(): Promise<AlertDefinition[]>;
  inspectResources(type: string): Promise<unknown[]>;
  listMetricCatalog(): Promise<MetricCatalogEntry[]>;
  queryEvents(opts?: { selector?: string; start?: string; end?: string }): Promise<Event[]>;
}

/**
 * Parses relative time strings like "now", "now-1h", "now-30m", "now-2d", "now-5y", "all", or ISO strings to Unix ms.
 */
export function resolveTimeBound(input: string | undefined, nowMs = Date.now()): number {
  if (!input || input === 'now') return nowMs;
  const trimmed = input.trim();
  if (trimmed === 'all' || trimmed === '*') return 0;
  const rel = /^(?:now-)?(\d+)(mo|[smhdwy])$/i.exec(trimmed);
  if (rel) {
    const qty = Number(rel[1]);
    const unit = rel[2].toLowerCase();
    const mult: Record<string, number> = {
      s: 1000,
      m: 60_000,
      h: 3_600_000,
      d: 86_400_000,
      w: 604_800_000,
      mo: 30 * 86_400_000,
      y: 365 * 86_400_000,
    };
    return nowMs - qty * (mult[unit] ?? 60_000);
  }
  const parsed = Date.parse(trimmed);
  if (!Number.isNaN(parsed)) return parsed;
  return nowMs;
}

export function parseDurationSeconds(input: string | undefined, fallback = 60): number {
  if (!input) return fallback;
  const match = /^(\d+(?:\.\d+)?)([smhd])$/i.exec(input.trim());
  if (!match) {
    const num = Number(input);
    return Number.isFinite(num) && num > 0 ? num : fallback;
  }
  const val = Number(match[1]);
  const unit = match[2].toLowerCase();
  const mult: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400 };
  return Math.max(1, Math.round(val * (mult[unit] ?? 60)));
}
