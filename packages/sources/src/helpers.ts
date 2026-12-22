import {
  OBSERVATORY_RUNTIME_VERSION,
  randomId,
  SEMANTIC_SCHEMA_VERSION,
  type CatalogDataset,
  type MetricSeries,
  type Provenance,
  type SeriesFrame,
  type SourceRef,
  type TimePoint,
} from '@observatory/shared';

export type FetchLike = typeof fetch;

export interface AdapterOptions {
  fetchImpl?: FetchLike;
  snapshotBaseUrl?: string;
}

export function buildProvenance(
  source: SourceRef[],
  expressionId: string,
  parameters: Record<string, unknown> = {},
): Provenance {
  return {
    id: randomId(),
    source,
    expressionId,
    expressionVersion: '1',
    evaluatedAt: new Date().toISOString(),
    runtimeVersion: OBSERVATORY_RUNTIME_VERSION,
    tagSchemaVersion: SEMANTIC_SCHEMA_VERSION,
    parameters,
  };
}

export function buildSeriesFrame(
  series: MetricSeries[],
  provenance: Provenance,
  stepSeconds = 86400,
): SeriesFrame {
  const allTs = series.flatMap((s) => s.samples.map((p) => p.timestamp));
  const minTs = allTs.length > 0 ? Math.min(...allTs) : Date.now() - 86400_000 * 30;
  const maxTs = allTs.length > 0 ? Math.max(...allTs) : Date.now();
  return {
    series,
    time: {
      start: new Date(minTs).toISOString(),
      end: new Date(maxTs).toISOString(),
      stepSeconds,
    },
    provenance,
  };
}

export function resolveSourceTimeBound(
  input: string | undefined,
  defaultMs: number,
  nowMs = Date.now(),
): number {
  if (!input) return defaultMs;
  const trimmed = input.trim();
  if (!trimmed) return defaultMs;
  if (trimmed === 'all' || trimmed === '*') return -Infinity;
  if (trimmed === 'now') return nowMs;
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
  const parsed = parseIsoOrPeriodTimestamp(trimmed);
  return parsed ?? defaultMs;
}

export function filterSeriesFrameByTimeRange(
  frame: SeriesFrame,
  start?: string,
  end?: string,
  nowMs = Date.now(),
): SeriesFrame {
  const startUnbounded = !start || start.trim() === '' || start.trim() === 'all' || start.trim() === '*';
  const endUnbounded = !end || end.trim() === '' || end.trim() === 'now' || end.trim() === 'all' || end.trim() === '*';
  if (startUnbounded && endUnbounded) return frame;

  const startMs = startUnbounded ? -Infinity : resolveSourceTimeBound(start, -Infinity, nowMs);
  const endMs = endUnbounded ? nowMs : resolveSourceTimeBound(end, nowMs, nowMs);

  const filteredSeries = frame.series.map((s) => ({
    ...s,
    samples: s.samples.filter((p) => p.timestamp >= startMs && p.timestamp <= endMs),
  }));

  const allTs = filteredSeries.flatMap((s) => s.samples.map((p) => p.timestamp));
  const minTs = allTs.length > 0 ? Math.min(...allTs) : Number.isFinite(startMs) ? startMs : Date.parse(frame.time.start);
  const maxTs = allTs.length > 0 ? Math.max(...allTs) : Number.isFinite(endMs) ? endMs : Date.parse(frame.time.end);

  return {
    ...frame,
    series: filteredSeries,
    time: {
      start: new Date(Number.isFinite(minTs) ? minTs : nowMs).toISOString(),
      end: new Date(Number.isFinite(maxTs) ? maxTs : nowMs).toISOString(),
      stepSeconds: frame.time.stepSeconds,
    },
  };
}

export function parseIsoOrPeriodTimestamp(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  // Year-only "2024"
  if (/^\d{4}$/.test(s)) return Date.UTC(Number(s), 0, 1);
  // Year-month "2024-05"
  if (/^\d{4}-\d{2}$/.test(s)) {
    const [y, m] = s.split('-').map(Number);
    return Date.UTC(y, m - 1, 1);
  }
  // Quarter "2024-Q2"
  const qMatch = /^(\d{4})-Q([1-4])$/i.exec(s);
  if (qMatch) {
    return Date.UTC(Number(qMatch[1]), (Number(qMatch[2]) - 1) * 3, 1);
  }
  // GDELT compact timestamp "20261120T000000Z" or "20261120000000"
  const gdeltMatch = /^(\d{4})(\d{2})(\d{2})T?(\d{2})?(\d{2})?(\d{2})?Z?$/.exec(s);
  if (gdeltMatch) {
    return Date.UTC(
      Number(gdeltMatch[1]),
      Number(gdeltMatch[2]) - 1,
      Number(gdeltMatch[3]),
      Number(gdeltMatch[4] ?? 0),
      Number(gdeltMatch[5] ?? 0),
      Number(gdeltMatch[6] ?? 0),
    );
  }
  const parsed = Date.parse(s);
  return Number.isNaN(parsed) ? null : parsed;
}

function parseSnapshotPointList(
  rawPoints: Array<{ t?: number | string; timestamp?: number | string; v?: number; value?: number }>,
): TimePoint[] {
  const out: TimePoint[] = [];
  for (const p of rawPoints) {
    const rawT = p.timestamp ?? p.t;
    const rawV = p.value ?? p.v;
    if (rawT === undefined || rawV === undefined || !Number.isFinite(Number(rawV))) continue;
    const ts = typeof rawT === 'number' ? rawT : parseIsoOrPeriodTimestamp(String(rawT));
    if (ts !== null) out.push({ timestamp: ts, value: Number(rawV) });
  }
  return out.sort((a, b) => a.timestamp - b.timestamp);
}

export async function fetchSnapshotFallback(
  dataset: CatalogDataset,
  fetchImpl: FetchLike,
  snapshotBaseUrl = '',
  signal?: AbortSignal,
): Promise<TimePoint[] | null> {
  if (!dataset.snapshotUrl) return null;
  const url = dataset.snapshotUrl.startsWith('http')
    ? dataset.snapshotUrl
    : `${snapshotBaseUrl.replace(/\/+$/, '')}${dataset.snapshotUrl}`;
  try {
    const res = await fetchImpl(url, { signal });
    if (!res.ok) return null;
    const json = (await res.json()) as { points?: Array<{ t?: number | string; timestamp?: number | string; v?: number; value?: number }> };
    if (!Array.isArray(json.points)) return null;
    return parseSnapshotPointList(json.points);
  } catch {
    return null;
  }
}

export async function fetchMultiSeriesSnapshot(
  dataset: CatalogDataset,
  fetchImpl: FetchLike,
  snapshotBaseUrl = '',
  signal?: AbortSignal,
): Promise<Record<string, TimePoint[]> | null> {
  if (!dataset.snapshotUrl) return null;
  const url = dataset.snapshotUrl.startsWith('http')
    ? dataset.snapshotUrl
    : `${snapshotBaseUrl.replace(/\/+$/, '')}${dataset.snapshotUrl}`;
  try {
    const res = await fetchImpl(url, { signal });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      series?: Record<string, Array<{ t?: number | string; timestamp?: number | string; v?: number; value?: number }>>;
      points?: Array<{ t?: number | string; timestamp?: number | string; v?: number; value?: number }>;
    };
    if (json.series && typeof json.series === 'object') {
      const out: Record<string, TimePoint[]> = {};
      for (const [code, pts] of Object.entries(json.series)) {
        if (Array.isArray(pts)) out[code] = parseSnapshotPointList(pts);
      }
      return out;
    }
    if (Array.isArray(json.points)) {
      return { [dataset.series ?? dataset.id]: parseSnapshotPointList(json.points) };
    }
    return null;
  } catch {
    return null;
  }
}

export function generateDeterministicFallbackSeries(
  dataset: CatalogDataset,
  points = 60,
  variantKey = '',
): TimePoint[] {
  // Deterministic fallback when completely offline and no snapshot file exists
  const seedStr = variantKey ? `${dataset.id}:${variantKey}` : dataset.id;
  let seed = 0;
  for (let i = 0; i < seedStr.length; i++) {
    seed = (seed * 31 + seedStr.charCodeAt(i)) >>> 0;
  }
  const now = Date.now();
  const stepMs =
    dataset.frequency === 'annual'
      ? 365 * 86400_000
      : dataset.frequency === 'quarterly'
        ? 91 * 86400_000
        : dataset.frequency === 'monthly'
          ? 30 * 86400_000
          : dataset.frequency === 'hourly'
            ? 3600_000
            : 86400_000;

  const base = dataset.unit === 'probability' ? 0.35 + (seed % 40) / 100 : dataset.unit === 'percent' ? 3.2 + (seed % 5) : 100 + (seed % 50);
  const amp = dataset.unit === 'probability' ? 0.12 : dataset.unit === 'percent' ? 0.8 : 12;
  const out: TimePoint[] = [];
  for (let i = points - 1; i >= 0; i--) {
    const t = now - i * stepMs;
    const wave = Math.sin((points - i) * 0.22 + (seed % 7)) * amp * 0.6 + Math.cos((points - i) * 0.08) * amp * 0.4;
    let v = base + wave;
    if (dataset.unit === 'probability') v = Math.min(0.98, Math.max(0.02, v));
    out.push({ timestamp: t, value: Math.round(v * 1000) / 1000 });
  }
  return out;
}
