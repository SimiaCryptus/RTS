import { DEFAULT_PROMQL_CAPABILITIES, R_PACKAGE_VERSION, randomId, SEMANTIC_SCHEMA_VERSION, shortHash, } from '@observatory/shared';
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
function expandTagWithDescendants(tagId, tags) {
    const matchedTagIds = new Set([tagId.toLowerCase()]);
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
    return matchedTagIds;
}
function datasetToCatalogEntry(ds) {
    return {
        name: ds.id,
        description: ds.description,
        metricType: ds.metricType ?? 'gauge',
        unit: ds.unit,
        tags: ds.tags,
        labels: ds.dimensions,
        services: ds.geography ? [ds.geography] : [],
        datasource: ds.adapter,
    };
}
function resolveMetricsForSelector(selector, catalog, tags, datasets = []) {
    const trimmed = selector.trim();
    // Support compound tag intersections like "#inflation & #us" as well as single "#cpu"
    if (trimmed.startsWith('#')) {
        const rawTerms = trimmed
            .split('&')
            .map((s) => s.trim())
            .filter((s) => s.startsWith('#'));
        const expandedSets = rawTerms.map((term) => expandTagWithDescendants(term, tags));
        const resolvedTags = Array.from(new Set(expandedSets.flatMap((s) => Array.from(s))));
        const matchesAll = (itemTags) => {
            const lower = itemTags.map((tg) => tg.toLowerCase());
            return expandedSets.every((set) => lower.some((tg) => set.has(tg)));
        };
        const matchedMetrics = catalog.filter((m) => matchesAll(m.tags));
        const matchedDatasets = datasets.filter((d) => matchesAll(d.tags));
        const existingNames = new Set(matchedMetrics.map((m) => m.name));
        const combinedMetrics = [
            ...matchedMetrics,
            ...matchedDatasets.filter((d) => !existingNames.has(d.id)).map(datasetToCatalogEntry),
        ];
        return { metrics: combinedMetrics, matchedDatasets, resolvedTags };
    }
    const exactDataset = datasets.find((d) => d.id === trimmed || d.series === trimmed);
    if (exactDataset) {
        return {
            metrics: [datasetToCatalogEntry(exactDataset)],
            matchedDatasets: [exactDataset],
            resolvedTags: exactDataset.tags,
        };
    }
    const exact = catalog.find((m) => m.name === trimmed);
    if (exact) {
        return { metrics: [exact], matchedDatasets: [], resolvedTags: exact.tags };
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
        matchedDatasets: [],
        resolvedTags: [],
    };
}
function formatLabelMatchers(filters) {
    const labelFilters = filters.filter((f) => ['=', '!=', '=~'].includes(f.op) && f.field !== 'value');
    if (labelFilters.length === 0)
        return '';
    return `{${labelFilters.map((f) => `${f.field}${f.op}"${String(f.value).replace(/"/g, '\\"')}"`).join(', ')}}`;
}
function collectPublicDatasetDiagnostics(matchedDatasets, diagnostics) {
    if (matchedDatasets.length === 0)
        return;
    const hasGdelt = matchedDatasets.some((d) => d.adapter === 'gdelt');
    if (hasGdelt) {
        diagnostics.push({
            severity: 'warning',
            code: 'GDELT_COVERAGE_NOT_FREQUENCY',
            message: 'GDELT coverage volume measures observed media publication activity, not true geopolitical event frequency. Missing coverage is not evidence that no event occurred.',
            suggestion: 'Cross-check media volume against physical or institutional measurements before inferring severity.',
        });
        const hasTone = matchedDatasets.some((d) => d.adapter === 'gdelt' && (d.unit === 'tone' || d.tags.some((t) => t.toLowerCase() === '#tone')));
        if (hasTone) {
            diagnostics.push({
                severity: 'warning',
                code: 'GDELT_TONE_NOT_SENTIMENT',
                message: 'GDELT tone measures encoded language in observed reporting, not necessarily public sentiment or actor intent.',
            });
        }
    }
    const hasPredictionMarket = matchedDatasets.some((d) => d.adapter === 'kalshi' || d.adapter === 'polymarket');
    if (hasPredictionMarket) {
        diagnostics.push({
            severity: 'info',
            code: 'MARKET_PRICE_NOT_TRUE_PROB',
            message: 'Prediction market prices reflect spread- and liquidity-constrained trader beliefs rather than calibrated objective probabilities.',
            suggestion: 'Inspect bid-ask spread, open interest, and liquidity_adjusted_probability() alongside midpoint prices.',
        });
    }
    const frequencies = new Set(matchedDatasets.map((d) => d.frequency));
    if (frequencies.size > 1) {
        diagnostics.push({
            severity: 'warning',
            code: 'MIXED_FREQUENCY_JOIN',
            message: `Resolved datasets span multiple sampling frequencies (${Array.from(frequencies).join(', ')}).`,
            suggestion: 'Align or resample series to a common cadence before computing correlations or differences.',
        });
    }
    const hasVintage = matchedDatasets.some((d) => d.timeSemantics === 'vintage-time');
    if (hasVintage) {
        diagnostics.push({
            severity: 'info',
            code: 'VINTAGE_REVISION_NOTICE',
            message: 'Series includes historical data revisions; verify whether analysis requires latest revised values or real-time point-in-time vintages.',
        });
    }
}
/**
 * Capability-Driven Pushdown Planner:
 * Splits an analytical R Expression AST into:
 *   1. Source-native pushed queries (when advertised by SourceCapabilities: PromQL/TraceQL/DuckDB/HTTP)
 *   2. Local webR / DuckDB-WASM / RegisterRuntime steps (filters/rate when not pushable, quantiles, registers, baselines, detectors)
 * Also runs Semantic Statistical Typing & Public-Data Honesty Diagnostics.
 */
export function planExpression(ast, ctx) {
    const { source, steps } = unwrapPipeline(ast);
    const diagnostics = [];
    const localSteps = [];
    const caps = ctx.capabilities ?? DEFAULT_PROMQL_CAPABILITIES;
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
    const { metrics, matchedDatasets, resolvedTags } = resolveMetricsForSelector(source.selector, ctx.catalog, ctx.tags, ctx.datasets);
    if (metrics.length === 0) {
        diagnostics.push({
            severity: 'warning',
            code: 'NO_MATCHING_METRICS',
            message: `Selector "${source.selector}" matched 0 metrics or datasets in the catalog.`,
            suggestion: 'Check tag names in the semantic catalog or use an explicit metric/dataset identifier.',
        });
    }
    collectPublicDatasetDiagnostics(matchedDatasets, diagnostics);
    // Inspect pipeline steps against SourceCapabilities
    const labelPredicates = [];
    let rateWindow = null;
    let deltaWindow = null;
    let groupBy = [];
    let pushAgg = null;
    let pushedStopped = false;
    for (const s of steps) {
        if (!pushedStopped) {
            if (s.kind === 'FilterExpr') {
                if (caps.supportsPushdownFilter) {
                    const labelOnes = s.predicates.filter((p) => p.field !== 'value' && ['=', '!=', '=~'].includes(p.op));
                    const valOnes = s.predicates.filter((p) => p.field === 'value' || !['=', '!=', '=~'].includes(p.op));
                    labelPredicates.push(...labelOnes);
                    if (valOnes.length > 0) {
                        localSteps.push(`where(${valOnes.map((p) => `${p.field} ${p.op} ${p.value}`).join(', ')})`);
                        pushedStopped = true;
                    }
                    continue;
                }
                localSteps.push(`where(${s.predicates.map((p) => `${p.field} ${p.op} ${p.value}`).join(', ')})`);
                pushedStopped = true;
                continue;
            }
            if (s.kind === 'RateExpr' && !rateWindow) {
                if (caps.supportsPushdownRate) {
                    rateWindow = s.window;
                    continue;
                }
                localSteps.push(`rate(${s.window})`);
                pushedStopped = true;
                continue;
            }
            if (s.kind === 'DeltaExpr' && !deltaWindow) {
                if (caps.supportsPushdownRate) {
                    deltaWindow = s.window;
                    continue;
                }
                localSteps.push(`delta(${s.window})`);
                pushedStopped = true;
                continue;
            }
            if (s.kind === 'GroupExpr') {
                groupBy = s.by;
                if (!caps.supportsPushdownAgg) {
                    localSteps.push(`by(${s.by.join(', ')})`);
                }
                continue;
            }
            if (s.kind === 'AggregateExpr' &&
                (s.fn === 'mean' || s.fn === 'sum' || s.fn === 'min' || s.fn === 'max') &&
                caps.supportsPushdownAgg) {
                const promFn = s.fn === 'mean' ? 'avg' : s.fn;
                pushAgg = { fn: promFn, by: groupBy };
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
        // Anything else stays in local R / DuckDB / RegisterRuntime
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
            case 'FilterExpr':
                localSteps.push(`where(${s.predicates.map((p) => `${p.field} ${p.op} ${p.value}`).join(', ')})`);
                break;
            case 'RateExpr':
                localSteps.push(`rate(${s.window})`);
                break;
            case 'DeltaExpr':
                localSteps.push(`delta(${s.window})`);
                break;
            case 'GroupExpr':
                localSteps.push(`by(${s.by.join(', ')})`);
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
    const datasetById = new Map(matchedDatasets.map((d) => [d.id, d]));
    const matcherStr = caps.supportsPushdownFilter ? formatLabelMatchers(labelPredicates) : '';
    const pushedQueries = metrics.map((m) => {
        const ds = datasetById.get(m.name);
        let q = m.name.includes('{') || m.name.includes('(') ? m.name : `${m.name}${matcherStr}`;
        if (rateWindow && caps.supportsPushdownRate) {
            q = `rate(${q}[${rateWindow}])`;
        }
        else if (deltaWindow && caps.supportsPushdownRate) {
            q = `delta(${q}[${deltaWindow}])`;
        }
        if (pushAgg && caps.supportsPushdownAgg) {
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
            datasetId: ds?.id,
            adapter: ds?.adapter,
        };
    });
    let mode = source.kind === 'TraceExpr' ? 'traceql' : 'promql';
    if (source.kind !== 'TraceExpr') {
        if (caps.supportsParquetRange || matchedDatasets.some((d) => d.adapter === 'owid')) {
            mode = 'duckdb';
        }
        else if (matchedDatasets.some((d) => ['dbnomics', 'gdelt', 'kalshi', 'polymarket'].includes(d.adapter))) {
            mode = 'http';
        }
        else if (!caps.supportsPushdownFilter && !caps.supportsPushdownRate) {
            mode = 'local';
        }
    }
    const cacheKey = computeCacheKey(ast, ctx, start, end, step);
    return {
        cacheKey,
        mode,
        pushedQueries,
        localSteps,
        resolvedMetrics: metrics.map((m) => m.name),
        resolvedTags,
        resolvedDatasets: matchedDatasets.length > 0 ? matchedDatasets.map((d) => d.id) : undefined,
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
    return shortHash(payload, 24);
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
    const hasCountry = allSeries.some((s) => Boolean(s.scope.country ?? s.labels.country));
    const hasProvider = allSeries.some((s) => Boolean(s.scope.provider ?? s.labels.provider));
    const hasMarket = allSeries.some((s) => Boolean(s.scope.market ?? s.labels.market));
    for (const s of allSeries) {
        for (const t of s.tags)
            tagSet.add(t);
        if (s.unit)
            units[s.name] = s.unit;
        for (const pt of s.samples) {
            const row = {
                timestamp: pt.timestamp,
                time: new Date(pt.timestamp).toISOString(),
                metric: s.name,
                series_id: s.id,
                service: s.scope.service ?? s.labels.service ?? 'all',
                env: s.scope.env ?? s.labels.env ?? 'prod',
                region: s.scope.region ?? s.labels.region ?? 'us-east-1',
                value: pt.value,
            };
            if (hasCountry)
                row.country = s.scope.country ?? s.labels.country ?? '';
            if (hasProvider)
                row.provider = s.scope.provider ?? s.labels.provider ?? '';
            if (hasMarket)
                row.market = s.scope.market ?? s.labels.market ?? '';
            rows.push(row);
        }
    }
    // Sort chronologically for clean tabular/R semantics
    rows.sort((a, b) => Number(a.timestamp) - Number(b.timestamp));
    const firstFrame = frames[0];
    const provenance = firstFrame?.provenance ?? {
        id: randomId(),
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
    const schema = [
        { name: 'timestamp', type: 'timestamp' },
        { name: 'time', type: 'string' },
        { name: 'metric', type: 'string' },
        { name: 'series_id', type: 'string' },
        { name: 'service', type: 'string' },
        { name: 'env', type: 'string' },
        { name: 'region', type: 'string' },
        { name: 'value', type: 'number', unit: allSeries[0]?.unit },
    ];
    if (hasCountry)
        schema.push({ name: 'country', type: 'string' });
    if (hasProvider)
        schema.push({ name: 'provider', type: 'string' });
    if (hasMarket)
        schema.push({ name: 'market', type: 'string' });
    return {
        id: `wf_${plan.cacheKey}`,
        schema,
        rows,
        series: allSeries,
        tags: Array.from(tagSet),
        scope: {
            env: allSeries[0]?.scope.env ?? 'prod',
            service: allSeries.length === 1 ? allSeries[0].scope.service : undefined,
            country: allSeries.length === 1 ? allSeries[0].scope.country : undefined,
            provider: allSeries.length === 1 ? allSeries[0].scope.provider : undefined,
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