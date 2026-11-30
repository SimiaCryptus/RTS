import { randomId, } from '@observatory/shared';
import { DemoGrafanaSource } from '@observatory/gcx-adapter/demo';
import { SourceRegistry } from '@observatory/sources';
import { planExpression, seriesFramesToWorldFrame } from '@observatory/query-planner';
import { computeBaseline, computeStatisticalRegister, runDetector } from '@observatory/register-runtime';
export const DEFAULT_PROXY_BASE_URL = 'https://rts.cognotik.com';
const PROXY_HOSTS = [
    { origin: 'https://api.gdeltproject.org', prefix: '/proxy/gdelt' },
    { origin: 'https://gamma-api.polymarket.com', prefix: '/proxy/polymarket' },
    { origin: 'https://clob.polymarket.com', prefix: '/proxy/polymarket-clob' },
    { origin: 'https://api.elections.kalshi.com', prefix: '/proxy/kalshi' },
    { origin: 'https://query1.finance.yahoo.com', prefix: '/proxy/yahoo' },
    { origin: 'https://stooq.com', prefix: '/proxy/stooq' },
    { origin: 'https://api.manifold.markets', prefix: '/proxy/manifold' },
];
export function rewriteProxyUrl(rawUrl, proxyBaseUrl) {
    if (!proxyBaseUrl)
        return rawUrl;
    const normBase = proxyBaseUrl.replace(/\/+$/, '');
    const rule = PROXY_HOSTS.find((r) => rawUrl.startsWith(r.origin));
    if (!rule)
        return rawUrl;
    return `${normBase}${rule.prefix}${rawUrl.slice(rule.origin.length)}`;
}
function createProxiedEmbedFetch(baseFetch, proxyBaseUrl) {
    if (!proxyBaseUrl)
        return baseFetch;
    return async (input, init) => {
        const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const proxied = rewriteProxyUrl(rawUrl, proxyBaseUrl);
        if (proxied !== rawUrl) {
            return baseFetch(proxied, init);
        }
        return baseFetch(input, init);
    };
}
const blockedFetch = () => Promise.reject(new Error('Network data fetches are disabled in this embedded R sandbox (offline mode).'));
/**
 * Creates a lightweight, sandbox-safe Observatory runtime that requires zero
 * backend server, zero localStorage, and zero IndexedDB.
 */
export function createEmbedRuntime(options = {}) {
    const allowNetwork = options.allowNetwork !== false;
    const defaultDatasource = options.defaultDatasource ?? 'prom-prod';
    const proxyBaseUrl = options.proxyBaseUrl !== undefined
        ? options.proxyBaseUrl
        : typeof window !== 'undefined'
            ? DEFAULT_PROXY_BASE_URL
            : '';
    const rawFetch = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    const demoSource = new DemoGrafanaSource();
    const sourceRegistry = new SourceRegistry({
        fetchImpl: allowNetwork ? createProxiedEmbedFetch(rawFetch, proxyBaseUrl) : blockedFetch,
    });
    const cache = new Map();
    return {
        async registerMetricByUrl(input) {
            if (!allowNetwork) {
                throw new Error('register_metric() requires network access, which is disabled in this embedded sandbox.');
            }
            return sourceRegistry.registerMetricByUrl(input);
        },
        async executePlan(body) {
            const [catalog, datasets] = await Promise.all([
                demoSource.listMetricCatalog(),
                sourceRegistry.listDatasets(),
            ]);
            const plan = planExpression(body.ast, {
                catalog,
                datasets,
                tags: [],
                defaultDatasource,
                defaultStart: body.start ?? 'now-5y',
                defaultEnd: body.end ?? 'now',
                defaultStep: body.step ?? '30s',
            });
            if (plan.mode === 'events') {
                const q = plan.pushedQueries[0];
                const events = await sourceRegistry.queryEvents({
                    selector: q?.metricName ?? '*',
                    start: q?.start ?? body.start ?? 'now-6h',
                    end: q?.end ?? body.end ?? 'now',
                });
                const sorted = [...events].sort((a, b) => b.start.localeCompare(a.start));
                const wf = {
                    id: `wf_${plan.cacheKey}`,
                    schema: [
                        { name: 'timestamp', type: 'timestamp' },
                        { name: 'time', type: 'string' },
                        { name: 'title', type: 'string' },
                        { name: 'tags', type: 'string' },
                        { name: 'severity', type: 'number' },
                        { name: 'probability', type: 'number' },
                    ],
                    rows: sorted.map((ev) => ({
                        timestamp: Date.parse(ev.start),
                        time: ev.start,
                        title: ev.title,
                        tags: ev.tags.join(', '),
                        severity: ev.severity ?? 0.5,
                        probability: ev.probability,
                    })),
                    tags: plan.resolvedTags,
                    scope: {},
                    source: {
                        id: randomId(),
                        source: [{ kind: 'demo-synthetic', query: q?.promql ?? 'events(*)' }],
                        expressionId: plan.cacheKey,
                        expressionVersion: '1',
                        evaluatedAt: new Date().toISOString(),
                        runtimeVersion: '0.1.0',
                        parameters: {},
                    },
                    derivation: body.ast,
                    semanticType: 'event_frame',
                    diagnostics: plan.diagnostics,
                };
                return { plan, worldFrame: wf, registers: [], baselines: [], detections: [], events: sorted };
            }
            const loadEvents = [];
            const frames = await Promise.all(plan.pushedQueries.map(async (q) => {
                const qStart = performance.now();
                if (q.datasetId) {
                    const dsMeta = datasets.find((d) => d.id === q.datasetId);
                    const cacheKey = `ds:${q.datasetId}:${q.start}:${q.end}`;
                    const now = Date.now();
                    const hit = cache.get(cacheKey);
                    if (hit && hit.expiresAt > now && hit.value) {
                        const sampleCount = hit.value.series.reduce((acc, s) => acc + s.samples.length, 0);
                        loadEvents.push({
                            datasetId: q.datasetId,
                            adapter: dsMeta?.adapter ?? 'catalog',
                            url: dsMeta?.sourceUrl ?? q.promql,
                            operation: 'cache-hit (memory)',
                            cacheStatus: 'hit',
                            cacheKey,
                            cacheTtlSeconds: 300,
                            seriesCount: hit.value.series.length,
                            sampleCount,
                            durationMs: Math.round(performance.now() - qStart),
                        });
                        return hit.value;
                    }
                    const dsFrame = await sourceRegistry.queryDataset({
                        selector: q.metricName,
                        datasetId: q.datasetId,
                        start: q.start,
                        end: q.end,
                        step: q.step,
                    });
                    if (dsFrame) {
                        cache.set(cacheKey, { value: dsFrame, expiresAt: now + 300_000 });
                        const sampleCount = dsFrame.series.reduce((acc, s) => acc + s.samples.length, 0);
                        loadEvents.push({
                            datasetId: q.datasetId,
                            adapter: dsMeta?.adapter ?? 'catalog',
                            url: dsMeta?.sourceUrl ?? q.promql,
                            operation: dsMeta?.adapter === 'synthetic' ? 'synthetic-local' : 'dataset-query',
                            cacheStatus: 'miss',
                            cacheKey,
                            cacheTtlSeconds: 300,
                            seriesCount: dsFrame.series.length,
                            sampleCount,
                            durationMs: Math.round(performance.now() - qStart),
                        });
                        return dsFrame;
                    }
                }
                return plan.mode === 'traceql'
                    ? demoSource.queryTraceMetrics({
                        expr: q.promql,
                        datasource: q.datasource,
                        start: q.start,
                        end: q.end,
                        step: q.step,
                    })
                    : demoSource.queryMetrics({
                        expr: q.promql,
                        datasource: q.datasource,
                        start: q.start,
                        end: q.end,
                        step: q.step,
                    });
            }));
            const worldFrame = seriesFramesToWorldFrame(frames, plan);
            const allSeries = frames.flatMap((f) => f.series);
            const registers = allSeries.map((s) => computeStatisticalRegister(s, body.start ?? '1h'));
            const baselines = body.includeBaseline === false ? [] : allSeries.map((s) => computeBaseline(s));
            const detector = body.detector ?? { kind: 'robust_zscore', threshold: 2.5 };
            const detections = body.includeDetections === false
                ? []
                : allSeries.flatMap((s) => runDetector(s, detector, { monitorId: `embed_${plan.cacheKey}` }));
            return { plan, worldFrame, registers, baselines, detections, loadEvents };
        },
    };
}
//# sourceMappingURL=runtime.js.map