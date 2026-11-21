import crypto from 'node:crypto';
import { R_PACKAGE_VERSION, SEMANTIC_SCHEMA_VERSION, } from '@observatory/shared';
function unwrapPipeline(expr) {
    const steps = [];
    let cur = expr;
    while (cur.kind !== 'MetricExpr' &&
        cur.kind !== 'TraceExpr' &&
        cur.kind !== 'EventsExpr') {
        steps.unshift(cur);
        cur = cur.input;
    }
    return { source: cur, steps };
}
function resolveMetricsForSelector(selector, catalog, tags) {
    const trimmed = selector.trim();
    if (trimmed.startsWith('#')) {
        const tagLower = trimmed.toLowerCase();
        // Collect tag + descendant tags
        const matchedTagIds = new Set([tagLower]);
        let changed = true;
        while (changed) {
            changed = false;
            for (const t of tags) {
                if (t.parents.some((p) => matchedTagIds.has(p.toLowerCase())) && !matchedTagIds.has(t.id.toLowerCase())) {
                    matchedTagIds.add(t.id.toLowerCase());
                    changed = true;
                }
            }
        }
        const metrics = catalog.filter((m) => m.tags.some((tg) => matchedTagIds.has(tg.toLowerCase())));
        const resolvedTags = Array.from(matchedTagIds);
        return { metrics, resolvedTags };
    }
    const exact = catalog.find((m) => m.name === trimmed);
    if (exact) {
        return { metrics: [exact], resolvedTags: exact.tags };
    }
    // Raw PromQL or unlisted metric name
    return {
        metrics: [
            {
                name: trimmed,
                description: 'Direct metric selector',
                metricType: trimmed.endsWith('_total') ? 'counter' : 'gauge',
                unit: 'unknown',
                tags: [],
                labels: ['service', 'env'],
                services: [],
                datasource: 'prom-prod',
            },
        ],
        resolvedTags: [],
    };
}
function formatLabelMatchers(filters) {
    const labelFilters = filters.filter((f) => ['=', '!=', '=~'].includes(f.op) && f.field !== 'value');
    if (labelFilters.length === 0)
        return '';
    return `{${labelFilters.map((f) => `${f.field}${f.op}"${String(f.value).replace(/"/g, '\\"')}"`).join(', ')}}`;
}
/**
 * Pushdown Planner (Section 12):
 * Splits an analytical R Expression AST into:
 *   1. Grafana-compatible PromQL / TraceQL pushdown queries (filtering, rate, delta, label grouping, basic aggregations)
 *   2. Local webR / RegisterRuntime steps (quantiles, registers, baselines, detectors, event-relative, arbitrary R)
 * Also runs Semantic Statistical Typing diagnostics (Section 46).
 */
export function planExpression(ast, ctx) {
    const { source, steps } = unwrapPipeline(ast);
    const diagnostics = [];
    const localSteps = [];
    const start = ('start' in source && source.start) || ctx.defaultStart || 'now-1h';
    const end = ('end' in source && source.end) || ctx.defaultEnd || 'now';
    const step = ('step' in source && source.step) || ctx.defaultStep || '30s';
    const datasource = ('datasource' in source && source.datasource) || ctx.defaultDatasource;
    if (source.kind === 'EventsExpr') {
        const cacheKey = computeCacheKey(ast, ctx, start, end, step);
        return {
            cacheKey,
            mode: 'events',
            pushedQueries: [
                {
                    metricName: source.selector,
                    promql: `events("${source.selector}")`,
                    start,
                    end,
                    step,
                    datasource,
                },
            ],
            localSteps: steps.map((s) => s.kind),
            resolvedMetrics: [],
            resolvedTags: source.selector.startsWith('#') ? [source.selector] : [],
            diagnostics,
            originalAst: ast,
        };
    }
    const { metrics, resolvedTags } = resolveMetricsForSelector(source.selector, ctx.catalog, ctx.tags);
    if (metrics.length === 0) {
        diagnostics.push({
            severity: 'warning',
            code: 'NO_MATCHING_METRICS',
            message: `Selector "${source.selector}" matched 0 metrics in the catalog.`,
            suggestion: 'Check tag name in tags/infrastructure.yaml or use an explicit metric name.',
        });
    }
    // Inspect pipeline steps to see what pushes down to PromQL
    const labelPredicates = [];
    let rateWindow = null;
    let deltaWindow = null;
    let groupBy = [];
    let pushAgg = null;
    let pushedStopped = false;
    for (const s of steps) {
        if (!pushedStopped) {
            if (s.kind === 'FilterExpr') {
                const labelOnes = s.predicates.filter((p) => p.field !== 'value' && ['=', '!=', '=~'].includes(p.op));
                const valOnes = s.predicates.filter((p) => p.field === 'value' || !['=', '!=', '=~'].includes(p.op));
                labelPredicates.push(...labelOnes);
                if (valOnes.length > 0) {
                    localSteps.push(`where(${valOnes.map((p) => `${p.field} ${p.op} ${p.value}`).join(', ')})`);
                    pushedStopped = true;
                }
                continue;
            }
            if (s.kind === 'RateExpr' && !rateWindow) {
                rateWindow = s.window;
                continue;
            }
            if (s.kind === 'DeltaExpr' && !deltaWindow) {
                deltaWindow = s.window;
                continue;
            }
            if (s.kind === 'GroupExpr') {
                groupBy = s.by;
                continue;
            }
            if (s.kind === 'AggregateExpr' && (s.fn === 'mean' || s.fn === 'sum' || s.fn === 'min' || s.fn === 'max')) {
                // Only push down aggregation if it's purely spatial over labels, otherwise keep local for full time-series
                const promFn = s.fn === 'mean' ? 'avg' : s.fn;
                pushAgg = { fn: promFn, by: groupBy };
                // Also note for semantic diagnostics below
                for (const m of metrics) {
                    if (m.metricType === 'counter' && !rateWindow && !deltaWindow && s.fn === 'mean') {
                        diagnostics.push({
                            severity: 'warning',
                            code: 'COUNTER_WITHOUT_RATE',
                            message: `Applying mean() directly to counter metric "${m.name}" without rate() or delta().`,
                            suggestion: `Insert |> rate("1m") before mean() for statistically meaningful counter rates.`,
                        });
                    }
                    if (m.metricType === 'histogram' && s.fn === 'mean') {
                        diagnostics.push({
                            severity: 'info',
                            code: 'HISTOGRAM_MEAN_CAUTION',
                            message: `Aggregating histogram/distribution metric "${m.name}" with mean(); consider quantile(.95) or distribution() to preserve tail behavior.`,
                        });
                    }
                }
                continue;
            }
        }
        // Anything else stays in local R / RegisterRuntime
        pushedStopped = true;
        switch (s.kind) {
            case 'AggregateExpr':
                localSteps.push(`${s.fn}(${s.params ? JSON.stringify(s.params) : ''})`);
                for (const m of metrics) {
                    if (m.metricType === 'counter' && !rateWindow && !deltaWindow) {
                        diagnostics.push({
                            severity: 'warning',
                            code: 'COUNTER_WITHOUT_RATE',
                            message: `Applying ${s.fn}() to cumulative counter "${m.name}" without rate() or delta().`,
                            suggestion: `Add |> rate("1m") before ${s.fn}().`,
                        });
                    }
                }
                break;
            case 'RegisterExpr':
                localSteps.push(`register(${s.windows.join(', ')})`);
                break;
            case 'BaselineExpr':
                localSteps.push(`baseline(seasonal=${s.seasonal ?? 'none'})`);
                break;
            case 'DetectorExpr':
                localSteps.push(`anomaly(${s.detector.kind})`);
                break;
            case 'AroundExpr':
                localSteps.push(`around(${s.anchor}, -${s.before}/+${s.after})`);
                break;
            case 'WindowExpr':
                localSteps.push(`window(${s.duration})`);
                break;
            case 'MonitorExpr':
                localSteps.push(`monitor(${s.name ?? 'unnamed'})`);
                break;
            case 'PlotExpr':
                localSteps.push(`plot(${s.chartType ?? 'timeseries'})`);
                break;
            default:
                localSteps.push(s.kind);
        }
    }
    const matcherStr = formatLabelMatchers(labelPredicates);
    const pushedQueries = metrics.map((m) => {
        let q = m.name.includes('{') || m.name.includes('(') ? m.name : `${m.name}${matcherStr}`;
        if (rateWindow) {
            q = `rate(${q}[${rateWindow}])`;
        }
        else if (deltaWindow) {
            q = `delta(${q}[${deltaWindow}])`;
        }
        if (pushAgg) {
            const byClause = pushAgg.by.length > 0 ? ` by (${pushAgg.by.join(', ')})` : '';
            q = `${pushAgg.fn}${byClause} (${q})`;
        }
        return {
            metricName: m.name,
            promql: q,
            start,
            end,
            step,
            datasource: datasource || m.datasource,
        };
    });
    const cacheKey = computeCacheKey(ast, ctx, start, end, step);
    return {
        cacheKey,
        mode: source.kind === 'TraceExpr' ? 'traceql' : 'promql',
        pushedQueries,
        localSteps,
        resolvedMetrics: metrics.map((m) => m.name),
        resolvedTags,
        diagnostics,
        originalAst: ast,
    };
}
export function computeCacheKey(ast, ctx, start, end, step) {
    const payload = JSON.stringify({
        ast,
        grafanaContext: ctx.grafanaContext ?? 'default',
        datasource: ctx.defaultDatasource ?? 'default',
        start,
        end,
        step,
        semanticSchemaVersion: SEMANTIC_SCHEMA_VERSION,
        rPackageVersion: R_PACKAGE_VERSION,
    });
    return crypto.createHash('sha256').update(payload).digest('hex').slice(0, 24);
}
/**
 * Converts one or more SeriesFrames into a normalized WorldFrame
 * suitable for webR `c("world_frame", "data.frame")`, UI charts, and registers.
 */
export function seriesFramesToWorldFrame(frames, plan, extraTags = []) {
    const allSeries = frames.flatMap((f) => f.series);
    const rows = [];
    const tagSet = new Set([...plan.resolvedTags, ...extraTags]);
    const units = {};
    for (const s of allSeries) {
        for (const t of s.tags)
            tagSet.add(t);
        if (s.unit)
            units[s.name] = s.unit;
        for (const pt of s.samples) {
            rows.push({
                timestamp: pt.timestamp,
                time: new Date(pt.timestamp).toISOString(),
                metric: s.name,
                series_id: s.id,
                service: s.scope.service ?? s.labels.service ?? 'all',
                env: s.scope.env ?? s.labels.env ?? 'prod',
                region: s.scope.region ?? s.labels.region ?? 'us-east-1',
                value: pt.value,
            });
        }
    }
    // Sort chronologically for clean tabular/R semantics
    rows.sort((a, b) => Number(a.timestamp) - Number(b.timestamp));
    const firstFrame = frames[0];
    const provenance = firstFrame?.provenance ?? {
        id: crypto.randomUUID(),
        source: plan.pushedQueries.map((q) => ({
            kind: 'grafana-promql',
            datasource: q.datasource,
            query: q.promql,
            start: q.start,
            end: q.end,
            step: q.step,
        })),
        expressionId: plan.cacheKey,
        expressionVersion: '1',
        evaluatedAt: new Date().toISOString(),
        runtimeVersion: '0.1.0',
        rPackageVersion: R_PACKAGE_VERSION,
        tagSchemaVersion: SEMANTIC_SCHEMA_VERSION,
        parameters: { localSteps: plan.localSteps },
    };
    return {
        id: `wf_${plan.cacheKey}`,
        schema: [
            { name: 'timestamp', type: 'timestamp' },
            { name: 'time', type: 'string' },
            { name: 'metric', type: 'string' },
            { name: 'series_id', type: 'string' },
            { name: 'service', type: 'string' },
            { name: 'env', type: 'string' },
            { name: 'region', type: 'string' },
            { name: 'value', type: 'number', unit: allSeries[0]?.unit },
        ],
        rows,
        series: allSeries,
        tags: Array.from(tagSet),
        scope: {
            env: allSeries[0]?.scope.env ?? 'prod',
            service: allSeries.length === 1 ? allSeries[0].scope.service : undefined,
        },
        time: firstFrame?.time,
        units,
        source: provenance,
        derivation: plan.originalAst,
        semanticType: 'timeseries',
        diagnostics: plan.diagnostics,
    };
}
//# sourceMappingURL=index.js.map