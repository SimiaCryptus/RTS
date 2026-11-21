import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import { OBSERVATORY_RUNTIME_VERSION, SEMANTIC_SCHEMA_VERSION, } from '@observatory/shared';
import { parseDurationSeconds, resolveTimeBound } from './types.js';
const ALLOWED_RESOURCE_TYPES = new Set(['dashboards', 'folders', 'datasources', 'alerts']);
export function buildWhitelistedArgs(cmd, context) {
    const base = [];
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
            if (cmd.query.datasource)
                args.push('--datasource', cmd.query.datasource);
            if (cmd.query.step)
                args.push('--step', cmd.query.step);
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
            if (cmd.query.datasource)
                args.push('--datasource', cmd.query.datasource);
            if (cmd.query.step)
                args.push('--step', cmd.query.step);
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
export async function runGcxProcess(binaryPath, args, timeoutMs = 20_000) {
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
        child.stdout.on('data', (chunk) => {
            stdout += chunk.toString('utf8');
        });
        child.stderr.on('data', (chunk) => {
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
export async function detectGcx(binaryPath = 'gcx') {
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
    }
    catch (err) {
        return {
            available: false,
            binaryPath,
            error: err instanceof Error ? err.message : String(err),
        };
    }
}
function parseGcxPromPayload(rawJson, query, kind) {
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
    const payload = rawJson;
    const dataObj = payload?.data ?? payload;
    const results = Array.isArray(dataObj?.result)
        ? dataObj.result
        : Array.isArray(payload?.series)
            ? payload.series
            : [];
    const series = results.map((item, idx) => {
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
export class GcxGrafanaSource {
    mode = 'gcx';
    binaryPath;
    context;
    defaultDatasource;
    timeoutMs;
    constructor(opts = {}) {
        this.binaryPath = opts.binaryPath || 'gcx';
        this.context = opts.context;
        this.defaultDatasource = opts.defaultDatasource;
        this.timeoutMs = opts.timeoutMs ?? 20_000;
    }
    async execJson(cmd) {
        const args = buildWhitelistedArgs(cmd, this.context);
        const res = await runGcxProcess(this.binaryPath, args, this.timeoutMs);
        if (res.code !== 0) {
            throw new Error(`gcx failed (${res.code}): ${res.stderr.trim() || res.stdout.trim()}`);
        }
        try {
            return JSON.parse(res.stdout);
        }
        catch (err) {
            throw new Error(`Failed to parse gcx JSON output: ${err instanceof Error ? err.message : String(err)}`);
        }
    }
    async queryMetrics(query) {
        const q = {
            ...query,
            datasource: query.datasource || this.defaultDatasource,
        };
        const json = await this.execJson({ kind: 'MetricsQuery', query: q });
        return parseGcxPromPayload(json, q, 'grafana-promql');
    }
    async queryTraceMetrics(query) {
        const q = {
            ...query,
            datasource: query.datasource || this.defaultDatasource,
        };
        const json = await this.execJson({ kind: 'TraceMetricsQuery', query: q });
        return parseGcxPromPayload(json, q, 'grafana-traceql');
    }
    async inspectDatasources() {
        const json = await this.execJson({ kind: 'DatasourcesList' });
        const arr = Array.isArray(json) ? json : [];
        return arr.map((item) => ({
            uid: String(item.uid ?? item.id ?? ''),
            name: String(item.name ?? 'unnamed'),
            type: String(item.type ?? 'unknown'),
            isDefault: Boolean(item.isDefault),
            url: item.url ? String(item.url) : undefined,
        }));
    }
    async inspectAlerts() {
        const json = await this.execJson({ kind: 'AlertsList' });
        const arr = Array.isArray(json) ? json : [];
        return arr.map((item) => ({
            uid: String(item.uid ?? item.id ?? ''),
            title: String(item.title ?? 'Alert'),
            folder: item.folderUID ? String(item.folderUID) : undefined,
            state: 'normal',
            labels: item.labels ?? {},
        }));
    }
    async inspectResources(type) {
        if (!ALLOWED_RESOURCE_TYPES.has(type)) {
            throw new Error(`Unsupported resource type: ${type}`);
        }
        const json = await this.execJson({
            kind: 'ResourceInspect',
            resourceType: type,
        });
        return Array.isArray(json) ? json : [json];
    }
    async listMetricCatalog() {
        // Query label values for __name__ via PromQL instant query when live
        const frame = await this.queryMetrics({
            expr: 'group by (__name__) ({__name__=~".+"})',
            start: 'now-5m',
            end: 'now',
            step: '60s',
        });
        const names = new Set();
        const entries = [];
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
    async queryEvents() {
        // Grafana annotations can be integrated here; return empty list until configured.
        return [];
    }
}
//# sourceMappingURL=gcx-source.js.map