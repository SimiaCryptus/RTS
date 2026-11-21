import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import {
  OBSERVATORY_RUNTIME_VERSION,
  SEMANTIC_SCHEMA_VERSION,
  type AlertDefinition,
  type DataSource,
  type Event,
  type GcxStatus,
  type MetricCatalogEntry,
  type MetricSeries,
  type PromQuery,
  type SeriesFrame,
  type TraceQuery,
} from '@observatory/shared';
import { parseDurationSeconds, resolveTimeBound, type GrafanaSource } from './types.js';

/**
 * Strictly whitelisted gcx command categories (Section 40).
 * No arbitrary CLI argument passthrough is permitted, and verbose
 * credential-logging flags (--debug-http, -vvv, etc.) are never passed.
 */
export type AllowedGcxCommand =
  | { kind: 'Version' }
  | { kind: 'MetricsQuery'; query: PromQuery }
  | { kind: 'TraceMetricsQuery'; query: TraceQuery }
  | { kind: 'DatasourcesList' }
  | { kind: 'AlertsList' }
  | { kind: 'ResourceInspect'; resourceType: 'dashboards' | 'folders' | 'datasources' | 'alerts' };

const ALLOWED_RESOURCE_TYPES = new Set(['dashboards', 'folders', 'datasources', 'alerts']);

export interface GcxAdapterOptions {
  binaryPath?: string;
  context?: string;
  defaultDatasource?: string;
  timeoutMs?: number;
}

export function buildWhitelistedArgs(cmd: AllowedGcxCommand, context?: string): string[] {
  const base: string[] = [];
  if (context && /^[a-zA-Z0-9._-]+$/.test(context)) {
    base.push('--context', context);
  }

  switch (cmd.kind) {
    case 'Version':
      return ['--version'];
    case 'MetricsQuery': {
      const args = [
        ...base,
        'metrics',
        'query',
        cmd.query.expr,
        '--from',
        cmd.query.start,
        '--to',
        cmd.query.end,
        '--output',
        'json',
      ];
      if (cmd.query.datasource) args.push('--datasource', cmd.query.datasource);
      if (cmd.query.step) args.push('--step', cmd.query.step);
      return args;
    }
    case 'TraceMetricsQuery': {
      const args = [
        ...base,
        'traces',
        'metrics',
        cmd.query.expr,
        '--from',
        cmd.query.start,
        '--to',
        cmd.query.end,
        '--output',
        'json',
      ];
      if (cmd.query.datasource) args.push('--datasource', cmd.query.datasource);
      if (cmd.query.step) args.push('--step', cmd.query.step);
      return args;
    }
    case 'DatasourcesList':
      return [...base, 'datasources', 'list', '--output', 'json'];
    case 'AlertsList':
      return [...base, 'alerts', 'list', '--output', 'json'];
    case 'ResourceInspect': {
      if (!ALLOWED_RESOURCE_TYPES.has(cmd.resourceType)) {
        throw new Error(`Disallowed gcx resource type: ${cmd.resourceType}`);
      }
      return [...base, cmd.resourceType, 'list', '--output', 'json'];
    }
  }
}

export async function runGcxProcess(
  binaryPath: string,
  args: string[],
  timeoutMs = 20_000,
): Promise<{ stdout: string; stderr: string; code: number }> {
  return new Promise((resolve, reject) => {
    // Never use shell: true; arguments are strictly passed as an array.
    const child = spawn(binaryPath, args, {
      shell: false,
      windowsHide: true,
      env: { ...process.env },
    });

    let stdout = '';
    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill();
        reject(new Error(`gcx command timed out after ${timeoutMs}ms`));
      }
    }, timeoutMs);

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    });
    child.on('close', (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ stdout, stderr, code: code ?? 1 });
      }
    });
  });
}

export async function detectGcx(binaryPath = 'gcx'): Promise<GcxStatus> {
  try {
    const res = await runGcxProcess(binaryPath, buildWhitelistedArgs({ kind: 'Version' }), 5000);
    if (res.code === 0) {
      return {
        available: true,
        binaryPath,
        version: (res.stdout || res.stderr).trim().split(/\r?\n/)[0] || 'detected',
      };
    }
    return {
      available: false,
      binaryPath,
      error: res.stderr.trim() || `gcx exited with code ${res.code}`,
    };
  } catch (err) {
    return {
      available: false,
      binaryPath,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

interface RawPromResultItem {
  metric?: Record<string, string>;
  values?: Array<[number, string | number]>;
  value?: [number, string | number];
}

function parseGcxPromPayload(
  rawJson: unknown,
  query: PromQuery,
  kind: 'grafana-promql' | 'grafana-traceql',
): SeriesFrame {
  const startMs = resolveTimeBound(query.start);
  const endMs = resolveTimeBound(query.end);
  const stepSeconds = parseDurationSeconds(query.step, 60);
  const provenanceId = crypto.randomUUID();
  const provenance = {
    id: provenanceId,
    source: [
      {
        kind,
        datasource: query.datasource,
        query: query.expr,
        start: new Date(startMs).toISOString(),
        end: new Date(endMs).toISOString(),
        step: `${stepSeconds}s`,
      },
    ],
    expressionId: query.expr,
    expressionVersion: 'gcx-direct',
    evaluatedAt: new Date().toISOString(),
    runtimeVersion: OBSERVATORY_RUNTIME_VERSION,
    tagSchemaVersion: SEMANTIC_SCHEMA_VERSION,
    parameters: { datasource: query.datasource ?? 'default', stepSeconds },
  };

  const payload = rawJson as Record<string, unknown>;
  const dataObj = (payload?.data as Record<string, unknown>) ?? payload;
  const results: RawPromResultItem[] = Array.isArray(dataObj?.result)
    ? (dataObj.result as RawPromResultItem[])
    : Array.isArray(payload?.series)
      ? (payload.series as RawPromResultItem[])
      : [];

  const series: MetricSeries[] = results.map((item, idx) => {
    const labels = item.metric ?? {};
    const metricName = labels.__name__ ?? query.expr;
    const rawPairs = item.values ?? (item.value ? [item.value] : []);
    const samples = rawPairs
      .map(([ts, val]) => ({
        timestamp: ts > 1e12 ? ts : Math.round(ts * 1000),
        value: Number(val),
      }))
      .filter((pt) => Number.isFinite(pt.value));

    const labelSig = Object.entries(labels)
      .filter(([k]) => k !== '__name__')
      .map(([k, v]) => `${k}=${v}`)
      .join(',');

    return {
      id: `${metricName}${labelSig ? `{${labelSig}}` : `#${idx}`}`,
      name: metricName,
      samples,
      labels,
      tags: [],
      scope: {
        service: labels.service ?? labels.app ?? labels.job,
        env: labels.env ?? labels.environment,
        region: labels.region,
        cluster: labels.cluster,
        instance: labels.instance,
        labels,
      },
      provenance,
    };
  });

  return {
    series,
    time: {
      start: new Date(startMs).toISOString(),
      end: new Date(endMs).toISOString(),
      stepSeconds,
    },
    provenance,
  };
}

export class GcxGrafanaSource implements GrafanaSource {
  readonly mode = 'gcx' as const;
  private binaryPath: string;
  private context?: string;
  private defaultDatasource?: string;
  private timeoutMs: number;

  constructor(opts: GcxAdapterOptions = {}) {
    this.binaryPath = opts.binaryPath || 'gcx';
    this.context = opts.context;
    this.defaultDatasource = opts.defaultDatasource;
    this.timeoutMs = opts.timeoutMs ?? 20_000;
  }

  private async execJson(cmd: AllowedGcxCommand): Promise<unknown> {
    const args = buildWhitelistedArgs(cmd, this.context);
    const res = await runGcxProcess(this.binaryPath, args, this.timeoutMs);
    if (res.code !== 0) {
      throw new Error(`gcx failed (${res.code}): ${res.stderr.trim() || res.stdout.trim()}`);
    }
    try {
      return JSON.parse(res.stdout);
    } catch (err) {
      throw new Error(`Failed to parse gcx JSON output: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async queryMetrics(query: PromQuery): Promise<SeriesFrame> {
    const q: PromQuery = {
      ...query,
      datasource: query.datasource || this.defaultDatasource,
    };
    const json = await this.execJson({ kind: 'MetricsQuery', query: q });
    return parseGcxPromPayload(json, q, 'grafana-promql');
  }

  async queryTraceMetrics(query: TraceQuery): Promise<SeriesFrame> {
    const q: TraceQuery = {
      ...query,
      datasource: query.datasource || this.defaultDatasource,
    };
    const json = await this.execJson({ kind: 'TraceMetricsQuery', query: q });
    return parseGcxPromPayload(json, q, 'grafana-traceql');
  }

  async inspectDatasources(): Promise<DataSource[]> {
    const json = await this.execJson({ kind: 'DatasourcesList' });
    const arr = Array.isArray(json) ? json : [];
    return arr.map((item: Record<string, unknown>) => ({
      uid: String(item.uid ?? item.id ?? ''),
      name: String(item.name ?? 'unnamed'),
      type: String(item.type ?? 'unknown'),
      isDefault: Boolean(item.isDefault),
      url: item.url ? String(item.url) : undefined,
    }));
  }

  async inspectAlerts(): Promise<AlertDefinition[]> {
    const json = await this.execJson({ kind: 'AlertsList' });
    const arr = Array.isArray(json) ? json : [];
    return arr.map((item: Record<string, unknown>) => ({
      uid: String(item.uid ?? item.id ?? ''),
      title: String(item.title ?? 'Alert'),
      folder: item.folderUID ? String(item.folderUID) : undefined,
      state: 'normal',
      labels: (item.labels as Record<string, string>) ?? {},
    }));
  }

  async inspectResources(type: string): Promise<unknown[]> {
    if (!ALLOWED_RESOURCE_TYPES.has(type)) {
      throw new Error(`Unsupported resource type: ${type}`);
    }
    const json = await this.execJson({
      kind: 'ResourceInspect',
      resourceType: type as 'dashboards' | 'folders' | 'datasources' | 'alerts',
    });
    return Array.isArray(json) ? json : [json];
  }

  async listMetricCatalog(): Promise<MetricCatalogEntry[]> {
    // Query label values for __name__ via PromQL instant query when live
    const frame = await this.queryMetrics({
      expr: 'group by (__name__) ({__name__=~".+"})',
      start: 'now-5m',
      end: 'now',
      step: '60s',
    });
    const names = new Set<string>();
    const entries: MetricCatalogEntry[] = [];
    for (const s of frame.series) {
      const name = s.labels.__name__ || s.name;
      if (!names.has(name)) {
        names.add(name);
        entries.push({
          name,
          description: `Grafana metric (${this.defaultDatasource ?? 'prometheus'})`,
          metricType: name.endsWith('_total') ? 'counter' : 'gauge',
          unit: name.includes('seconds') ? 'seconds' : name.includes('bytes') ? 'bytes' : 'unknown',
          tags: [],
          labels: Object.keys(s.labels),
          services: s.scope.service ? [s.scope.service] : [],
          datasource: this.defaultDatasource ?? 'prometheus',
        });
      }
    }
    return entries;
  }

  async queryEvents(): Promise<Event[]> {
    // Grafana annotations can be integrated here; return empty list until configured.
    return [];
  }
}
