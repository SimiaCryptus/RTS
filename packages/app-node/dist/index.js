import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { detectGcx, HybridGrafanaSource } from '@observatory/gcx-adapter';
import { planExpression, seriesFramesToWorldFrame } from '@observatory/query-planner';
import { computeBaseline, computeEventRelative, computeStatisticalRegister, correlateSeries, runDetector, } from '@observatory/register-runtime';
import { buildDependencyGraph, ObservatoryStore, TagGraph, WorkspaceFiles } from '@observatory/workspace/node';
import { MonitorEngine } from '@observatory/monitor-runtime';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..', '..');
const defaultWorkspaceDir = process.env.OBSERVATORY_WORKSPACE_DIR || path.join(repoRoot, 'observatory');
const dbPath = process.env.OBSERVATORY_DB_PATH || path.join(defaultWorkspaceDir, '.observatory', 'runtime.sqlite');
const rSourceDir = path.join(repoRoot, 'r', 'R');
function seedDefaultMonitors(store) {
    if (store.listMonitors().length > 0)
        return;
    const now = new Date().toISOString();
    const defaults = [
        {
            id: 'mon-checkout-latency',
            name: 'Checkout Latency Tail Anomaly',
            description: 'Detects sustained checkout ingress latency deviations above daily robust baseline.',
            sourceFile: 'analysis/checkout-latency.R',
            rCode: `checkout_latency <- metrics("http_request_duration_seconds") |>
  where(service == "checkout") |>
  since("1h")

monitor(
  checkout_latency |>
    anomaly(detector = baseline_deviation(2.4) & quantile_exceedance(0.90)),
  name = "Checkout Latency Tail Anomaly",
  cadence = "60s"
)`,
            expressionAst: {
                kind: 'FilterExpr',
                predicates: [{ field: 'service', op: '=', value: 'checkout' }],
                input: {
                    kind: 'MetricExpr',
                    selector: 'http_request_duration_seconds',
                    start: 'now-1h',
                    end: 'now',
                    step: '30s',
                },
            },
            detector: {
                kind: 'and',
                detectors: [
                    { kind: 'baseline_deviation', sigma: 2.4 },
                    { kind: 'quantile_exceedance', q: 0.9 },
                ],
            },
            cadenceSeconds: 60,
            lookback: 'now-1h',
            enabled: true,
            alertPolicy: { minSeverity: 0.65, debounceMinutes: 10, route: 'inbox' },
            tags: ['#latency', '#checkout', '#service-health'],
            lastState: 'never_run',
            createdAt: now,
            updatedAt: now,
        },
        {
            id: 'mon-capacity-pressure',
            name: 'Checkout Capacity Pressure',
            description: 'Composed trend + quantile exceedance detector over container CPU rate.',
            sourceFile: 'monitor/capacity-pressure.R',
            rCode: `capacity_cpu <- metrics("container_cpu_usage_seconds_total") |>
  where(service == "checkout") |>
  rate("1m") |>
  since("1h")

monitor(
  capacity_cpu |> anomaly(detector = trend() & quantile_exceedance(0.90)),
  name = "Checkout Capacity Pressure",
  cadence = "60s"
)`,
            expressionAst: {
                kind: 'RateExpr',
                window: '1m',
                input: {
                    kind: 'FilterExpr',
                    predicates: [{ field: 'service', op: '=', value: 'checkout' }],
                    input: {
                        kind: 'MetricExpr',
                        selector: 'container_cpu_usage_seconds_total',
                        start: 'now-1h',
                        end: 'now',
                        step: '30s',
                    },
                },
            },
            detector: {
                kind: 'and',
                detectors: [
                    { kind: 'trend', minSlope: 0.0005, windowPoints: 6 },
                    { kind: 'quantile_exceedance', q: 0.88 },
                ],
            },
            cadenceSeconds: 60,
            lookback: 'now-1h',
            enabled: true,
            alertPolicy: { minSeverity: 0.6, debounceMinutes: 10, route: 'inbox' },
            tags: ['#cpu', '#capacity-pressure', '#autoscaling-signal', '#checkout'],
            lastState: 'never_run',
            createdAt: now,
            updatedAt: now,
        },
        {
            id: 'mon-queue-surge',
            name: 'Checkout Queue Depth Surge',
            description: 'Alerts when request queue depth exhibits robust z-score > 2.8.',
            sourceFile: 'analysis/checkout-latency.R',
            rCode: `checkout_queue <- metrics("service_queue_depth") |>
  where(service == "checkout") |>
  since("1h")

monitor(
  checkout_queue |> anomaly(detector = zscore(2.8)),
  name = "Checkout Queue Depth Surge",
  cadence = "90s"
)`,
            expressionAst: {
                kind: 'FilterExpr',
                predicates: [{ field: 'service', op: '=', value: 'checkout' }],
                input: {
                    kind: 'MetricExpr',
                    selector: 'service_queue_depth',
                    start: 'now-1h',
                    end: 'now',
                    step: '30s',
                },
            },
            detector: { kind: 'robust_zscore', threshold: 2.8 },
            cadenceSeconds: 90,
            lookback: 'now-1h',
            enabled: true,
            alertPolicy: { minSeverity: 0.7, debounceMinutes: 15, route: 'inbox' },
            tags: ['#queue-depth', '#capacity-pressure', '#checkout'],
            lastState: 'never_run',
            createdAt: now,
            updatedAt: now,
        },
    ];
    for (const m of defaults) {
        store.upsertMonitor(m);
    }
}
async function readJsonBody(req) {
    return new Promise((resolve, reject) => {
        let body = '';
        req.on('data', (chunk) => {
            body += chunk.toString('utf8');
            if (body.length > 5_000_000) {
                reject(new Error('Request body too large'));
            }
        });
        req.on('end', () => {
            if (!body.trim())
                return resolve({});
            try {
                resolve(JSON.parse(body));
            }
            catch (err) {
                reject(new Error(`Invalid JSON body: ${err instanceof Error ? err.message : String(err)}`));
            }
        });
        req.on('error', reject);
    });
}
function sendJson(res, status, data) {
    const payload = JSON.stringify(data);
    res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
    });
    res.end(payload);
}
function loadBundledRSource() {
    const order = ['world_frame.R', 'expressions.R', 'statistics.R', 'registers.R'];
    const files = [];
    for (const name of order) {
        const full = path.join(rSourceDir, name);
        if (fs.existsSync(full)) {
            files.push({ name, code: fs.readFileSync(full, 'utf8') });
        }
    }
    return {
        version: '0.1.0',
        files,
        combined: files.map((f) => `# === ${f.name} ===\n${f.code}`).join('\n\n'),
    };
}
export async function createServerContext() {
    const workspace = new WorkspaceFiles(defaultWorkspaceDir);
    const store = new ObservatoryStore(dbPath);
    const savedCfg = store.getConfig();
    const config = {
        mode: savedCfg?.mode ?? 'demo',
        grafanaContext: savedCfg?.grafanaContext ?? 'default',
        defaultDatasource: savedCfg?.defaultDatasource ?? 'prom-prod',
        gcxBinaryPath: savedCfg?.gcxBinaryPath ?? 'gcx',
        workspaceDir: defaultWorkspaceDir,
        schedulerEnabled: savedCfg?.schedulerEnabled ?? true,
    };
    const grafana = new HybridGrafanaSource(config);
    const getTagGraph = () => new TagGraph(workspace.loadTags());
    const monitorEngine = new MonitorEngine(grafana, store, () => getTagGraph().list());
    seedDefaultMonitors(store);
    // Initial warm evaluation so monitors, registers, and inbox have live baseline state on boot
    const monitors = store.listMonitors();
    for (const m of monitors) {
        if (m.lastState === 'never_run') {
            try {
                await monitorEngine.evaluateMonitor(m.id);
            }
            catch (err) {
                console.warn(`[Observatory] Initial monitor eval failed for ${m.id}:`, err);
            }
        }
    }
    if (config.schedulerEnabled) {
        monitorEngine.start(30_000);
    }
    return { config, store, workspace, grafana, monitorEngine, getTagGraph };
}
export function createHttpServer(ctx) {
    const webDistDir = path.join(repoRoot, 'packages', 'app-web', 'dist');
    return http.createServer(async (req, res) => {
        if (req.method === 'OPTIONS') {
            res.writeHead(204, {
                'Access-Control-Allow-Origin': '*',
                'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
                'Access-Control-Allow-Headers': 'Content-Type',
            });
            res.end();
            return;
        }
        const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
        const pathname = url.pathname;
        try {
            // --- Health & Config ---
            if (pathname === '/api/health' && req.method === 'GET') {
                const gcxStatus = await detectGcx(ctx.config.gcxBinaryPath);
                return sendJson(res, 200, {
                    ok: true,
                    mode: ctx.grafana.mode,
                    gcx: gcxStatus,
                    store: ctx.store.getStats(),
                    timestamp: new Date().toISOString(),
                });
            }
            if (pathname === '/api/gcx/status' && req.method === 'GET') {
                const bin = url.searchParams.get('binary') || ctx.config.gcxBinaryPath || 'gcx';
                const status = await detectGcx(bin);
                return sendJson(res, 200, status);
            }
            if (pathname === '/api/config' && req.method === 'GET') {
                return sendJson(res, 200, ctx.config);
            }
            if (pathname === '/api/config' && req.method === 'PUT') {
                const patch = await readJsonBody(req);
                if (patch.mode === 'demo' || patch.mode === 'gcx')
                    ctx.config.mode = patch.mode;
                if (typeof patch.grafanaContext === 'string')
                    ctx.config.grafanaContext = patch.grafanaContext;
                if (typeof patch.defaultDatasource === 'string')
                    ctx.config.defaultDatasource = patch.defaultDatasource;
                if (typeof patch.gcxBinaryPath === 'string')
                    ctx.config.gcxBinaryPath = patch.gcxBinaryPath;
                if (typeof patch.schedulerEnabled === 'boolean') {
                    ctx.config.schedulerEnabled = patch.schedulerEnabled;
                    if (patch.schedulerEnabled)
                        ctx.monitorEngine.start(30_000);
                    else
                        ctx.monitorEngine.stop();
                }
                ctx.grafana.reconfigure(ctx.config);
                ctx.store.saveConfig(ctx.config);
                return sendJson(res, 200, ctx.config);
            }
            // --- R package bundle for webR ---
            if (pathname === '/api/r-package' && req.method === 'GET') {
                return sendJson(res, 200, loadBundledRSource());
            }
            // --- Grafana Adapter endpoints ---
            if (pathname === '/api/grafana/datasources' && req.method === 'GET') {
                const datasources = await ctx.grafana.inspectDatasources();
                return sendJson(res, 200, { mode: ctx.grafana.mode, datasources });
            }
            if (pathname === '/api/grafana/metrics' && req.method === 'GET') {
                const catalog = await ctx.grafana.listMetricCatalog();
                return sendJson(res, 200, { mode: ctx.grafana.mode, metrics: catalog });
            }
            if (pathname === '/api/grafana/alerts' && req.method === 'GET') {
                const alerts = await ctx.grafana.inspectAlerts();
                return sendJson(res, 200, { mode: ctx.grafana.mode, alerts });
            }
            if (pathname === '/api/grafana/events' && req.method === 'GET') {
                const selector = url.searchParams.get('selector') || '*';
                const start = url.searchParams.get('start') || 'now-6h';
                const end = url.searchParams.get('end') || 'now';
                const platformEvents = await ctx.grafana.queryEvents({ selector, start, end });
                const detections = ctx.store.listDetectionEvents(undefined, 50).map((d) => ({
                    id: d.id,
                    title: d.monitorName ? `[Detection] ${d.monitorName}` : '[Detection] Anomaly',
                    description: d.summary,
                    type: ['#detection', '#anomaly'],
                    start: d.start,
                    end: d.end,
                    participants: d.scope.service ? [d.scope.service] : [],
                    tags: d.tags,
                    status: 'detected',
                    probability: d.severity,
                    severity: d.severity,
                    evidence: d.evidence,
                    provenance: d.provenance,
                }));
                const merged = [...platformEvents, ...detections].sort((a, b) => Date.parse(b.start) - Date.parse(a.start));
                return sendJson(res, 200, { events: merged });
            }
            if (pathname === '/api/grafana/query' && req.method === 'POST') {
                const body = await readJsonBody(req);
                const query = {
                    expr: body.expr,
                    datasource: body.datasource || ctx.config.defaultDatasource,
                    start: body.start || 'now-1h',
                    end: body.end || 'now',
                    step: body.step || '30s',
                };
                const frame = body.kind === 'traces'
                    ? await ctx.grafana.queryTraceMetrics(query)
                    : await ctx.grafana.queryMetrics(query);
                ctx.store.recordProvenance(frame.provenance);
                return sendJson(res, 200, frame);
            }
            // --- Pushdown Query Planner & Execution ---
            if (pathname === '/api/planner/plan' && req.method === 'POST') {
                const body = await readJsonBody(req);
                const catalog = await ctx.grafana.listMetricCatalog();
                const plan = planExpression(body.ast, {
                    catalog,
                    tags: ctx.getTagGraph().list(),
                    grafanaContext: ctx.config.grafanaContext,
                    defaultDatasource: ctx.config.defaultDatasource,
                    defaultStart: body.start || 'now-1h',
                    defaultEnd: body.end || 'now',
                    defaultStep: body.step || '30s',
                });
                return sendJson(res, 200, { plan });
            }
            if (pathname === '/api/planner/execute' && req.method === 'POST') {
                const body = await readJsonBody(req);
                const catalog = await ctx.grafana.listMetricCatalog();
                const plan = planExpression(body.ast, {
                    catalog,
                    tags: ctx.getTagGraph().list(),
                    grafanaContext: ctx.config.grafanaContext,
                    defaultDatasource: ctx.config.defaultDatasource,
                    defaultStart: body.start || 'now-1h',
                    defaultEnd: body.end || 'now',
                    defaultStep: body.step || '30s',
                });
                if (plan.mode === 'events') {
                    const evs = await ctx.grafana.queryEvents({
                        selector: plan.pushedQueries[0]?.metricName ?? '*',
                        start: plan.pushedQueries[0]?.start,
                        end: plan.pushedQueries[0]?.end,
                    });
                    return sendJson(res, 200, {
                        plan,
                        worldFrame: {
                            id: `wf_${plan.cacheKey}`,
                            schema: [
                                { name: 'id', type: 'string' },
                                { name: 'title', type: 'string' },
                                { name: 'start', type: 'string' },
                                { name: 'status', type: 'string' },
                                { name: 'severity', type: 'number' },
                            ],
                            rows: evs.map((e) => ({
                                id: e.id,
                                title: e.title,
                                start: e.start,
                                status: e.status,
                                severity: e.severity ?? 0,
                            })),
                            tags: plan.resolvedTags,
                            scope: {},
                            source: evs[0]?.provenance ?? {
                                id: crypto.randomUUID(),
                                source: [],
                                expressionId: plan.cacheKey,
                                expressionVersion: '1',
                                evaluatedAt: new Date().toISOString(),
                                runtimeVersion: '0.1.0',
                                parameters: {},
                            },
                            semanticType: 'event_frame',
                            diagnostics: plan.diagnostics,
                        },
                        events: evs,
                        registers: [],
                        baselines: [],
                        detections: [],
                    });
                }
                const frames = await Promise.all(plan.pushedQueries.map((q) => plan.mode === 'traceql'
                    ? ctx.grafana.queryTraceMetrics({
                        expr: q.promql,
                        datasource: q.datasource,
                        start: q.start,
                        end: q.end,
                        step: q.step,
                    })
                    : ctx.grafana.queryMetrics({
                        expr: q.promql,
                        datasource: q.datasource,
                        start: q.start,
                        end: q.end,
                        step: q.step,
                    })));
                const worldFrame = seriesFramesToWorldFrame(frames, plan);
                ctx.store.recordProvenance(worldFrame.source);
                const registers = (worldFrame.series ?? []).map((s) => {
                    const reg = computeStatisticalRegister(s, body.start?.replace('now-', '') || '1h');
                    ctx.store.upsertRegister(reg);
                    return reg;
                });
                const baselines = body.includeBaseline
                    ? (worldFrame.series ?? []).map((s) => computeBaseline(s, { seasonal: 'daily' }))
                    : [];
                const detections = body.includeDetections
                    ? (worldFrame.series ?? []).flatMap((s) => runDetector(s, body.detector ?? { kind: 'baseline_deviation', sigma: 2.4 }))
                    : [];
                return sendJson(res, 200, {
                    plan,
                    worldFrame,
                    registers,
                    baselines,
                    detections,
                });
            }
            // --- Semantic Tags ---
            if (pathname === '/api/tags' && req.method === 'GET') {
                const tg = ctx.getTagGraph();
                return sendJson(res, 200, { tags: tg.list() });
            }
            if (pathname === '/api/tags/inspect' && req.method === 'GET') {
                const id = url.searchParams.get('id') || '';
                const tg = ctx.getTagGraph();
                const tag = tg.get(id);
                if (!tag)
                    return sendJson(res, 404, { error: `Tag not found: ${id}` });
                const catalog = await ctx.grafana.listMetricCatalog();
                const events = await ctx.grafana.queryEvents({ selector: tag.id });
                const inspection = {
                    tag,
                    ancestors: tg.getAncestors(tag.id),
                    children: tg.getChildren(tag.id),
                    neighbors: tg.getNeighbors(tag.id, 5),
                    metrics: catalog.filter((m) => m.tags.some((t) => t.toLowerCase() === tag.id.toLowerCase())),
                    registers: ctx.store
                        .listRegisters(100)
                        .filter((r) => r.tags.some((t) => t.toLowerCase() === tag.id.toLowerCase())),
                    monitors: ctx.store
                        .listMonitors()
                        .filter((m) => m.tags.some((t) => t.toLowerCase() === tag.id.toLowerCase())),
                    recentEvents: events,
                };
                return sendJson(res, 200, inspection);
            }
            // --- Workspace Files & Expression Dependency DAG ---
            if (pathname === '/api/workspace/files' && req.method === 'GET') {
                const files = ctx.workspace.listFiles();
                return sendJson(res, 200, { files });
            }
            if (pathname === '/api/workspace/file' && req.method === 'GET') {
                const rel = url.searchParams.get('path') || '';
                const file = ctx.workspace.readFile(rel);
                if (!file)
                    return sendJson(res, 404, { error: `File not found: ${rel}` });
                return sendJson(res, 200, { file });
            }
            if (pathname === '/api/workspace/file' && (req.method === 'PUT' || req.method === 'POST')) {
                const body = await readJsonBody(req);
                if (!body.path)
                    return sendJson(res, 400, { error: 'path is required' });
                const file = ctx.workspace.writeFile(body.path, body.content ?? '');
                const dag = buildDependencyGraph(ctx.workspace.listFiles());
                return sendJson(res, 200, { file, dag });
            }
            if (pathname === '/api/workspace/file' && req.method === 'DELETE') {
                const rel = url.searchParams.get('path') || '';
                const ok = ctx.workspace.deleteFile(rel);
                return sendJson(res, ok ? 200 : 404, { deleted: ok });
            }
            if (pathname === '/api/workspace/dag' && req.method === 'GET') {
                const dag = buildDependencyGraph(ctx.workspace.listFiles());
                return sendJson(res, 200, { dag });
            }
            // --- Analytics (Correlate, Event-Relative, Registers) ---
            if (pathname === '/api/registers' && req.method === 'GET') {
                return sendJson(res, 200, { registers: ctx.store.listRegisters(100) });
            }
            if (pathname === '/api/analytics/correlate' && req.method === 'POST') {
                const body = await readJsonBody(req);
                const start = body.start || 'now-1h';
                const end = body.end || 'now';
                const step = body.step || '30s';
                const svcFilter = body.service ? `{service="${body.service}"}` : '';
                const catalog = await ctx.grafana.listMetricCatalog();
                const targetEntry = catalog.find((c) => c.name === body.targetMetric);
                const targetExpr = targetEntry?.metricType === 'counter'
                    ? `rate(${body.targetMetric}${svcFilter}[1m])`
                    : `${body.targetMetric}${svcFilter}`;
                const targetFrame = await ctx.grafana.queryMetrics({ expr: targetExpr, start, end, step });
                const targetSeries = targetFrame.series[0];
                if (!targetSeries)
                    return sendJson(res, 404, { error: 'No target series returned' });
                const candFrames = await Promise.all(catalog
                    .filter((c) => c.datasource === 'prom-prod')
                    .map((c) => {
                    const q = c.metricType === 'counter' ? `rate(${c.name}${svcFilter}[1m])` : `${c.name}${svcFilter}`;
                    return ctx.grafana.queryMetrics({ expr: q, start, end, step });
                }));
                const candidates = candFrames.flatMap((f) => f.series);
                const matches = correlateSeries(targetSeries, candidates, { maxLagMinutes: body.maxLagMinutes ?? 20 });
                return sendJson(res, 200, { target: targetSeries.id, matches });
            }
            if (pathname === '/api/analytics/event-relative' && req.method === 'POST') {
                const body = await readJsonBody(req);
                const start = body.start || 'now-2h';
                const end = body.end || 'now';
                const svcFilter = body.service ? `{service="${body.service}"}` : '';
                const catalog = await ctx.grafana.listMetricCatalog();
                const entry = catalog.find((c) => c.name === body.metric);
                const promExpr = entry?.metricType === 'counter' ? `rate(${body.metric}${svcFilter}[1m])` : `${body.metric}${svcFilter}`;
                const [frame, events] = await Promise.all([
                    ctx.grafana.queryMetrics({ expr: promExpr, start, end, step: '30s' }),
                    ctx.grafana.queryEvents({ selector: body.eventTag || '#scale-up', start, end }),
                ]);
                const targetSeries = frame.series[0];
                if (!targetSeries)
                    return sendJson(res, 404, { error: 'No series found' });
                const result = computeEventRelative(targetSeries, events, {
                    eventTag: body.eventTag,
                    beforeMinutes: body.beforeMinutes ?? 10,
                    afterMinutes: body.afterMinutes ?? 20,
                });
                return sendJson(res, 200, { result });
            }
            // --- Dashboards ---
            if (pathname === '/api/dashboards' && req.method === 'GET') {
                return sendJson(res, 200, { dashboards: ctx.workspace.loadDashboards() });
            }
            if (pathname === '/api/dashboards' && req.method === 'PUT') {
                const body = await readJsonBody(req);
                const saved = ctx.workspace.saveDashboard(body.dashboard);
                return sendJson(res, 200, { dashboard: saved });
            }
            // --- Monitors & Alerts ---
            if (pathname === '/api/monitors' && req.method === 'GET') {
                const monitors = ctx.store.listMonitors().map((m) => ({
                    ...m,
                    summary: ctx.monitorEngine.summarizeMonitor(m.id),
                }));
                return sendJson(res, 200, { monitors });
            }
            if (pathname === '/api/monitors' && req.method === 'POST') {
                const body = await readJsonBody(req);
                const now = new Date().toISOString();
                const mon = {
                    id: body.id || `mon-${crypto.randomUUID().slice(0, 8)}`,
                    name: body.name || 'New Statistical Monitor',
                    description: body.description || '',
                    sourceFile: body.sourceFile,
                    rCode: body.rCode || `metrics("${body.name || 'http_request_duration_seconds'}") |> anomaly()`,
                    expressionAst: body.expressionAst || {
                        kind: 'MetricExpr',
                        selector: 'http_request_duration_seconds',
                        start: 'now-1h',
                        end: 'now',
                        step: '30s',
                    },
                    detector: body.detector || { kind: 'baseline_deviation', sigma: 2.5 },
                    cadenceSeconds: body.cadenceSeconds || 60,
                    lookback: body.lookback || 'now-1h',
                    enabled: body.enabled ?? true,
                    alertPolicy: body.alertPolicy || { minSeverity: 0.7, debounceMinutes: 10, route: 'inbox' },
                    tags: body.tags || ['#monitor'],
                    lastState: 'never_run',
                    createdAt: now,
                    updatedAt: now,
                };
                ctx.store.upsertMonitor(mon);
                const evalResult = await ctx.monitorEngine.evaluateMonitor(mon.id);
                return sendJson(res, 201, {
                    monitor: evalResult.monitor,
                    evaluation: evalResult,
                    summary: ctx.monitorEngine.summarizeMonitor(mon.id),
                });
            }
            const monRunMatch = /^\/api\/monitors\/([^/]+)\/run$/.exec(pathname);
            if (monRunMatch && req.method === 'POST') {
                const id = decodeURIComponent(monRunMatch[1]);
                const evaluation = await ctx.monitorEngine.evaluateMonitor(id);
                return sendJson(res, 200, {
                    evaluation,
                    summary: ctx.monitorEngine.summarizeMonitor(id),
                });
            }
            const monDetailMatch = /^\/api\/monitors\/([^/]+)\/detail$/.exec(pathname);
            if (monDetailMatch && req.method === 'GET') {
                const id = decodeURIComponent(monDetailMatch[1]);
                const monitor = ctx.store.getMonitor(id);
                if (!monitor)
                    return sendJson(res, 404, { error: 'Monitor not found' });
                const runs = ctx.store.listMonitorRuns(id, 30);
                const detections = ctx.store.listDetectionEvents(id, 50);
                const summary = ctx.monitorEngine.summarizeMonitor(id);
                // Fetch live series + baseline preview for Monitor UI
                const catalog = await ctx.grafana.listMetricCatalog();
                const plan = planExpression(monitor.expressionAst, {
                    catalog,
                    tags: ctx.getTagGraph().list(),
                    defaultStart: monitor.lookback || 'now-1h',
                    defaultEnd: 'now',
                    defaultStep: '30s',
                });
                const frames = await Promise.all(plan.pushedQueries.map((q) => ctx.grafana.queryMetrics({ expr: q.promql, datasource: q.datasource, start: q.start, end: q.end, step: q.step })));
                const series = frames.flatMap((f) => f.series);
                const baselines = series.map((s) => computeBaseline(s, { seasonal: 'daily' }));
                return sendJson(res, 200, { monitor, runs, detections, summary, plan, series, baselines });
            }
            const monDelMatch = /^\/api\/monitors\/([^/]+)$/.exec(pathname);
            if (monDelMatch && req.method === 'DELETE') {
                ctx.store.deleteMonitor(decodeURIComponent(monDelMatch[1]));
                return sendJson(res, 200, { deleted: true });
            }
            const feedbackMatch = /^\/api\/monitors\/events\/([^/]+)\/feedback$/.exec(pathname);
            if (feedbackMatch && req.method === 'POST') {
                const eventId = decodeURIComponent(feedbackMatch[1]);
                const body = await readJsonBody(req);
                const updated = ctx.store.setDetectionFeedback(eventId, body.feedback);
                if (!updated)
                    return sendJson(res, 404, { error: 'Detection event not found' });
                return sendJson(res, 200, {
                    event: updated,
                    summary: ctx.monitorEngine.summarizeMonitor(updated.monitorId),
                });
            }
            if (pathname === '/api/alerts/inbox' && req.method === 'GET') {
                return sendJson(res, 200, { alerts: ctx.store.listAlertInbox(100) });
            }
            const ackMatch = /^\/api\/alerts\/inbox\/([^/]+)\/ack$/.exec(pathname);
            if (ackMatch && req.method === 'POST') {
                const updated = ctx.store.acknowledgeAlert(decodeURIComponent(ackMatch[1]));
                return sendJson(res, updated ? 200 : 404, { alert: updated });
            }
            // --- Provenance (Reproducibility, Section 38) ---
            if (pathname === '/api/provenance' && req.method === 'GET') {
                return sendJson(res, 200, { records: ctx.store.listRecentProvenance(30) });
            }
            const provMatch = /^\/api\/provenance\/([^/]+)$/.exec(pathname);
            if (provMatch && req.method === 'GET') {
                const rec = ctx.store.getProvenance(decodeURIComponent(provMatch[1]));
                return sendJson(res, rec ? 200 : 404, { provenance: rec });
            }
            // --- Static web UI fallback (for production build) ---
            if (fs.existsSync(webDistDir) && req.method === 'GET' && !pathname.startsWith('/api/')) {
                const candidate = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
                const full = path.join(webDistDir, candidate);
                const target = fs.existsSync(full) && fs.statSync(full).isFile() ? full : path.join(webDistDir, 'index.html');
                const ext = path.extname(target);
                const mime = {
                    '.html': 'text/html; charset=utf-8',
                    '.js': 'application/javascript; charset=utf-8',
                    '.css': 'text/css; charset=utf-8',
                    '.svg': 'image/svg+xml',
                    '.json': 'application/json',
                    '.wasm': 'application/wasm',
                };
                res.writeHead(200, { 'Content-Type': mime[ext] || 'application/octet-stream' });
                fs.createReadStream(target).pipe(res);
                return;
            }
            sendJson(res, 404, { error: `Not found: ${req.method} ${pathname}` });
        }
        catch (err) {
            console.error(`[API Error] ${req.method} ${pathname}:`, err);
            sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
        }
    });
}
const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
    const port = Number(process.env.OBSERVATORY_PORT || 4173);
    const host = process.env.OBSERVATORY_HOST || '127.0.0.1';
    createServerContext()
        .then((ctx) => {
        const server = createHttpServer(ctx);
        server.listen(port, host, () => {
            console.log(`[Observatory Node Runtime] Listening on http://${host}:${port} (mode=${ctx.grafana.mode})`);
            console.log(`[Observatory Workspace] ${ctx.config.workspaceDir}`);
        });
    })
        .catch((err) => {
        console.error('[Observatory] Fatal boot error:', err);
        process.exit(1);
    });
}
//# sourceMappingURL=index.js.map