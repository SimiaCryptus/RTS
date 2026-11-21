import crypto from 'node:crypto';
import { OBSERVATORY_RUNTIME_VERSION, SEMANTIC_SCHEMA_VERSION, } from '@observatory/shared';
import { parseDurationSeconds, resolveTimeBound } from './types.js';
const SERVICES = ['checkout', 'payments', 'inventory', 'api-gateway', 'auth'];
export const DEMO_METRIC_CATALOG = [
    {
        name: 'http_request_duration_seconds',
        description: 'HTTP request latency observed at service ingress',
        metricType: 'histogram',
        unit: 'seconds',
        tags: ['#latency', '#service-health', '#checkout', '#response-time'],
        labels: ['service', 'env', 'region', 'endpoint'],
        services: [...SERVICES],
        datasource: 'prom-prod',
    },
    {
        name: 'http_requests_total',
        description: 'Cumulative HTTP requests served by service',
        metricType: 'counter',
        unit: 'requests_per_second',
        tags: ['#requests', '#request-rate', '#service-health', '#traffic', '#checkout'],
        labels: ['service', 'env', 'region', 'status'],
        services: [...SERVICES],
        datasource: 'prom-prod',
    },
    {
        name: 'container_cpu_usage_seconds_total',
        description: 'Container CPU utilization seconds across service pods',
        metricType: 'counter',
        unit: 'ratio',
        tags: ['#cpu', '#utilization', '#compute', '#capacity', '#capacity-signal', '#autoscaling-signal', '#checkout'],
        labels: ['service', 'env', 'region', 'cluster'],
        services: [...SERVICES],
        datasource: 'prom-prod',
    },
    {
        name: 'service_queue_depth',
        description: 'In-flight request queue depth waiting for worker capacity',
        metricType: 'gauge',
        unit: 'count',
        tags: ['#queue-depth', '#capacity-pressure', '#capacity-signal', '#capacity', '#checkout'],
        labels: ['service', 'env', 'region'],
        services: [...SERVICES],
        datasource: 'prom-prod',
    },
    {
        name: 'kube_deployment_status_replicas',
        description: 'Active replica count managed by HorizontalPodAutoscaler',
        metricType: 'gauge',
        unit: 'count',
        tags: ['#replica-count', '#capacity', '#autoscaling-signal', '#checkout'],
        labels: ['service', 'env', 'region', 'cluster'],
        services: [...SERVICES],
        datasource: 'prom-prod',
    },
    {
        name: 'container_memory_working_set_bytes',
        description: 'Resident container memory working set',
        metricType: 'gauge',
        unit: 'bytes',
        tags: ['#memory', '#utilization', '#compute', '#resource'],
        labels: ['service', 'env', 'region'],
        services: [...SERVICES],
        datasource: 'prom-prod',
    },
    {
        name: 'http_errors_total',
        description: 'HTTP 5xx server error counter by service',
        metricType: 'counter',
        unit: 'count',
        tags: ['#errors', '#service-health', '#reliability'],
        labels: ['service', 'env', 'region'],
        services: [...SERVICES],
        datasource: 'prom-prod',
    },
    {
        name: 'traces_spanmetrics_duration_milliseconds',
        description: 'Tempo TraceQL span duration metrics across service RPCs',
        metricType: 'histogram',
        unit: 'milliseconds',
        tags: ['#latency', '#traces', '#service-health'],
        labels: ['service', 'env', 'region'],
        services: [...SERVICES],
        datasource: 'tempo-prod',
    },
];
// Deterministic pseudo-random noise for reproducible demo time series
function hashNoise(seed) {
    const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
    return (x - Math.floor(x)) * 2 - 1;
}
function gaussian(x, mu, sigma) {
    const z = (x - mu) / sigma;
    return Math.exp(-0.5 * z * z);
}
/**
 * Computes realistic checkout-autoscaling scenario values anchored relative to `anchorNowMs`:
 * - Traffic surge hits `checkout` around T-48m to T-26m (peaking around T-38m)
 * - CPU utilization climbs past 0.85, queue depth spikes nonlinearly, latency jumps 4.5x
 * - At T-34m, HPA triggers a `#scale-up` event (replicas 4 -> 8)
 * - Latency & queue depth subside by T-25m; secondary mild pressure wave at T-12m for active monitor testing
 */
function generateMetricValue(metricName, service, tsMs, anchorNowMs, isRateApplied) {
    const minutesAgo = (anchorNowMs - tsMs) / 60_000;
    const phase = (tsMs / 3_600_000) * Math.PI * 2;
    const svcSeed = service.split('').reduce((a, c) => a + c.charCodeAt(0), 0);
    const bucket = Math.floor(tsMs / 15_000);
    const noise = hashNoise(bucket * 1.37 + svcSeed * 7.13);
    // Surge envelope around T-38m (checkout primary incident) and mild current wave around T-8m
    const primarySurge = gaussian(minutesAgo, 38, 6.5);
    const preScaleSaturation = minutesAgo >= 33 && minutesAgo <= 46 ? gaussian(minutesAgo, 37.5, 4.2) : 0;
    const postScaleRelief = minutesAgo < 33 ? 1 - Math.exp(-(33 - minutesAgo) / 3.5) : 0;
    const recentWave = gaussian(minutesAgo, 7, 4.5);
    const isCheckout = service === 'checkout';
    const isPayments = service === 'payments';
    const isGateway = service === 'api-gateway';
    const svcFactor = isCheckout ? 1.0 : isPayments ? 0.45 : isGateway ? 0.6 : 0.18;
    switch (metricName) {
        case 'http_requests_total': {
            const baseRps = isGateway ? 520 : isCheckout ? 240 : isPayments ? 130 : 95;
            const diurnal = 1 + 0.14 * Math.sin(phase * 0.25 + svcSeed * 0.1);
            const rps = baseRps * diurnal +
                (isCheckout ? 210 * primarySurge + 85 * recentWave : baseRps * 0.45 * svcFactor * primarySurge) +
                noise * (baseRps * 0.04);
            if (isRateApplied)
                return Math.max(5, Number(rps.toFixed(2)));
            // Raw monotonic counter simulation if rate() wasn't pushed
            const elapsedSec = Math.max(0, (tsMs - (anchorNowMs - 86_400_000)) / 1000);
            return Number((elapsedSec * Math.max(10, rps)).toFixed(1));
        }
        case 'container_cpu_usage_seconds_total': {
            const baseCpu = isCheckout ? 0.46 : isPayments ? 0.34 : isGateway ? 0.41 : 0.24;
            const scaleRelief = isCheckout ? 0.24 * postScaleRelief : 0;
            const util = baseCpu +
                0.04 * Math.sin(phase * 0.5 + svcSeed) +
                (isCheckout
                    ? 0.48 * primarySurge - scaleRelief * primarySurge + 0.31 * recentWave
                    : 0.22 * svcFactor * primarySurge + 0.08 * svcFactor * recentWave) +
                noise * 0.025;
            const clamped = Math.min(0.99, Math.max(0.05, util));
            if (isRateApplied)
                return Number(clamped.toFixed(4));
            const elapsedSec = Math.max(0, (tsMs - (anchorNowMs - 86_400_000)) / 1000);
            return Number((elapsedSec * clamped).toFixed(2));
        }
        case 'service_queue_depth': {
            const baseQ = isCheckout ? 6 : isPayments ? 3 : 2;
            const spike = isCheckout
                ? 58 * preScaleSaturation + 24 * primarySurge * (1 - 0.65 * postScaleRelief) + 19 * recentWave
                : 12 * svcFactor * primarySurge;
            return Math.max(0, Number((baseQ + spike + noise * 1.8).toFixed(2)));
        }
        case 'kube_deployment_status_replicas': {
            if (isCheckout) {
                if (minutesAgo > 34)
                    return 4;
                if (minutesAgo > 31)
                    return 6;
                if (minutesAgo > 18)
                    return 8;
                return 6;
            }
            if (isPayments) {
                return minutesAgo <= 32 && minutesAgo >= 20 ? 5 : 3;
            }
            if (isGateway)
                return 6;
            return 3;
        }
        case 'http_request_duration_seconds': {
            const baseLat = isCheckout ? 0.115 : isPayments ? 0.145 : isGateway ? 0.045 : 0.065;
            const spike = isCheckout
                ? 0.46 * preScaleSaturation + 0.18 * primarySurge * (1 - 0.7 * postScaleRelief) + 0.16 * recentWave
                : isPayments
                    ? 0.14 * primarySurge + 0.04 * recentWave
                    : 0.04 * svcFactor * primarySurge;
            return Math.max(0.01, Number((baseLat + spike + noise * 0.012).toFixed(4)));
        }
        case 'traces_spanmetrics_duration_milliseconds': {
            const latSec = generateMetricValue('http_request_duration_seconds', service, tsMs, anchorNowMs, true);
            return Number((latSec * 1000 * (1 + noise * 0.03)).toFixed(2));
        }
        case 'container_memory_working_set_bytes': {
            const baseMb = isCheckout ? 620 : isPayments ? 480 : 340;
            const drift = (60 - Math.min(60, minutesAgo)) * (isCheckout ? 1.4 : 0.4);
            const mb = baseMb + drift + (isCheckout ? 95 * primarySurge : 20 * svcFactor * primarySurge) + noise * 12;
            return Math.round(mb * 1024 * 1024);
        }
        case 'http_errors_total': {
            const baseErr = isCheckout ? 0.25 : 0.1;
            const errSpike = isCheckout ? 6.8 * preScaleSaturation + 1.4 * recentWave : 1.1 * svcFactor * primarySurge;
            const rateVal = Math.max(0, baseErr + errSpike + Math.abs(noise) * 0.15);
            if (isRateApplied)
                return Number(rateVal.toFixed(3));
            const elapsedSec = Math.max(0, (tsMs - (anchorNowMs - 86_400_000)) / 1000);
            return Number((elapsedSec * rateVal).toFixed(1));
        }
        default: {
            const val = 50 + 15 * Math.sin(phase + svcSeed) + 25 * primarySurge * svcFactor + noise * 4;
            return Number(val.toFixed(3));
        }
    }
}
function parsePromExpression(expr) {
    const clean = expr.trim();
    const hasRate = /\b(rate|irate|increase|delta)\s*\(/.test(clean);
    const aggMatch = /^\s*(avg|sum|max|min)\s*(?:by\s*\(([^)]+)\))?\s*\(/i.exec(clean);
    const aggFn = aggMatch ? aggMatch[1].toLowerCase() : undefined;
    const groupBy = aggMatch?.[2]
        ? aggMatch[2]
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
    // Extract metric name
    let metricName = 'http_request_duration_seconds';
    for (const entry of DEMO_METRIC_CATALOG) {
        if (clean.includes(entry.name)) {
            metricName = entry.name;
            break;
        }
    }
    // Extract label matchers {service="checkout", env="prod"}
    const labelFilters = {};
    const braceMatch = /\{([^}]+)\}/.exec(clean);
    if (braceMatch) {
        const matcherRe = /([a-zA-Z_][a-zA-Z0-9_]*)\s*(=~?)\s*"([^"]*)"/g;
        let m;
        while ((m = matcherRe.exec(braceMatch[1])) !== null) {
            labelFilters[m[1]] = m[3];
        }
    }
    return { metricName, labelFilters, hasRate, aggFn, groupBy };
}
export class DemoGrafanaSource {
    mode = 'demo';
    anchorNowMs;
    constructor(anchorNowMs) {
        // Round anchor to nearest minute so demo data stays coherent across rapid requests
        this.anchorNowMs = anchorNowMs ?? Math.floor(Date.now() / 60_000) * 60_000;
    }
    getAnchorMs() {
        // Gently refresh anchor every 5 minutes if running live
        const currentRounded = Math.floor(Date.now() / 60_000) * 60_000;
        if (currentRounded - this.anchorNowMs > 300_000) {
            this.anchorNowMs = currentRounded;
        }
        return this.anchorNowMs;
    }
    async queryMetrics(query) {
        const nowMs = this.getAnchorMs();
        const startMs = resolveTimeBound(query.start, nowMs);
        const endMs = resolveTimeBound(query.end, nowMs);
        const stepSeconds = parseDurationSeconds(query.step, Math.max(30, Math.round((endMs - startMs) / 1000 / 120)));
        const stepMs = stepSeconds * 1000;
        const parsed = parsePromExpression(query.expr);
        const catalog = DEMO_METRIC_CATALOG.find((m) => m.name === parsed.metricName);
        let services = [...SERVICES];
        if (parsed.labelFilters.service) {
            const pattern = parsed.labelFilters.service;
            services = services.filter((s) => s === pattern || new RegExp(pattern).test(s));
            if (services.length === 0)
                services = [pattern];
        }
        const provenance = {
            id: crypto.randomUUID(),
            source: [
                {
                    kind: 'demo-synthetic',
                    datasource: query.datasource ?? catalog?.datasource ?? 'prom-prod',
                    query: query.expr,
                    start: new Date(startMs).toISOString(),
                    end: new Date(endMs).toISOString(),
                    step: `${stepSeconds}s`,
                },
            ],
            expressionId: query.expr,
            expressionVersion: 'demo-v1',
            evaluatedAt: new Date().toISOString(),
            runtimeVersion: OBSERVATORY_RUNTIME_VERSION,
            tagSchemaVersion: SEMANTIC_SCHEMA_VERSION,
            parameters: { stepSeconds, services, mode: 'demo' },
        };
        // For counter metrics, treat rate/irate/increase or default demo visualization appropriately
        const useRate = parsed.hasRate || catalog?.metricType !== 'counter';
        const rawSeries = services.map((service) => {
            const samples = [];
            for (let t = startMs; t <= endMs; t += stepMs) {
                samples.push({
                    timestamp: t,
                    value: generateMetricValue(parsed.metricName, service, t, nowMs, useRate),
                });
            }
            const labels = {
                __name__: parsed.metricName,
                service,
                env: parsed.labelFilters.env ?? 'prod',
                region: parsed.labelFilters.region ?? 'us-east-1',
                cluster: 'prod-eks-01',
            };
            return {
                id: `${parsed.metricName}{service="${service}"}`,
                name: parsed.metricName,
                samples,
                labels,
                tags: catalog?.tags ?? [],
                unit: catalog?.unit ?? 'unknown',
                metricType: catalog?.metricType ?? 'gauge',
                scope: {
                    service,
                    env: labels.env,
                    region: labels.region,
                    cluster: labels.cluster,
                    labels,
                },
                provenance,
            };
        });
        // If aggregation without groupBy service (e.g. sum(metric) across all services)
        let finalSeries = rawSeries;
        if (parsed.aggFn && parsed.groupBy.length === 0 && rawSeries.length > 1) {
            const count = rawSeries[0].samples.length;
            const aggSamples = [];
            for (let i = 0; i < count; i++) {
                const vals = rawSeries.map((s) => s.samples[i]?.value ?? 0);
                let value = 0;
                if (parsed.aggFn === 'sum')
                    value = vals.reduce((a, b) => a + b, 0);
                else if (parsed.aggFn === 'avg')
                    value = vals.reduce((a, b) => a + b, 0) / vals.length;
                else if (parsed.aggFn === 'max')
                    value = Math.max(...vals);
                else if (parsed.aggFn === 'min')
                    value = Math.min(...vals);
                aggSamples.push({ timestamp: rawSeries[0].samples[i].timestamp, value: Number(value.toFixed(4)) });
            }
            finalSeries = [
                {
                    id: `${parsed.aggFn}(${parsed.metricName})`,
                    name: parsed.metricName,
                    samples: aggSamples,
                    labels: { __name__: parsed.metricName, env: 'prod', region: 'us-east-1' },
                    tags: catalog?.tags ?? [],
                    unit: catalog?.unit ?? 'unknown',
                    metricType: catalog?.metricType ?? 'gauge',
                    scope: { env: 'prod', region: 'us-east-1' },
                    provenance,
                },
            ];
        }
        return {
            series: finalSeries,
            time: {
                start: new Date(startMs).toISOString(),
                end: new Date(endMs).toISOString(),
                stepSeconds,
            },
            provenance,
        };
    }
    async queryTraceMetrics(query) {
        return this.queryMetrics({
            ...query,
            expr: query.expr.includes('traces_spanmetrics')
                ? query.expr
                : `traces_spanmetrics_duration_milliseconds{service="checkout"}`,
            datasource: query.datasource ?? 'tempo-prod',
        });
    }
    async inspectDatasources() {
        return [
            { uid: 'prom-prod', name: 'Prometheus (Production Demo)', type: 'prometheus', isDefault: true, url: 'demo://prometheus' },
            { uid: 'tempo-prod', name: 'Tempo Traces (Production Demo)', type: 'tempo', isDefault: false, url: 'demo://tempo' },
            { uid: 'loki-prod', name: 'Loki Logs (Production Demo)', type: 'loki', isDefault: false, url: 'demo://loki' },
        ];
    }
    async inspectAlerts() {
        return [
            {
                uid: 'alert-checkout-p95',
                title: 'Checkout Latency p95 Elevated',
                folder: 'Platform SLOs',
                condition: 'http_request_duration_seconds{service="checkout"} > 0.35',
                state: 'normal',
                labels: { service: 'checkout', severity: 'warning' },
            },
            {
                uid: 'alert-cpu-saturation',
                title: 'Container CPU Saturation > 85%',
                folder: 'Compute Capacity',
                condition: 'rate(container_cpu_usage_seconds_total[1m]) > 0.85',
                state: 'pending',
                labels: { service: 'checkout', severity: 'high' },
            },
        ];
    }
    async inspectResources(type) {
        if (type === 'datasources')
            return this.inspectDatasources();
        if (type === 'alerts')
            return this.inspectAlerts();
        return [];
    }
    async listMetricCatalog() {
        return DEMO_METRIC_CATALOG;
    }
    async queryEvents(opts) {
        const nowMs = this.getAnchorMs();
        const startMs = opts?.start ? resolveTimeBound(opts.start, nowMs) : nowMs - 6 * 3_600_000;
        const endMs = opts?.end ? resolveTimeBound(opts.end, nowMs) : nowMs;
        const prov = {
            id: 'demo-events-prov',
            source: [{ kind: 'demo-synthetic', query: opts?.selector ?? '*' }],
            expressionId: 'events',
            expressionVersion: 'demo-v1',
            evaluatedAt: new Date().toISOString(),
            runtimeVersion: OBSERVATORY_RUNTIME_VERSION,
            parameters: {},
        };
        const events = [
            {
                id: 'evt-deploy-checkout-218',
                title: 'Deploy checkout v2.18.4',
                description: 'Canary rollout completed for checkout payment serialization patch',
                type: ['#deploy'],
                start: new Date(nowMs - 52 * 60_000).toISOString(),
                end: new Date(nowMs - 49 * 60_000).toISOString(),
                participants: ['checkout', 'prod-eks-01'],
                tags: ['#deploy', '#checkout', '#release'],
                status: 'observed',
                probability: 1.0,
                severity: 0.2,
                evidence: [{ kind: 'metric-window', label: 'Rollout revision 218' }],
                provenance: prov,
            },
            {
                id: 'evt-traffic-promo',
                title: 'Flash Checkout Traffic Surge (+88% RPS)',
                description: 'Marketing campaign push triggered sustained ingress surge on checkout & api-gateway',
                type: ['#traffic-surge'],
                start: new Date(nowMs - 43 * 60_000).toISOString(),
                end: new Date(nowMs - 29 * 60_000).toISOString(),
                participants: ['checkout', 'api-gateway'],
                tags: ['#traffic-surge', '#requests', '#checkout'],
                status: 'observed',
                probability: 1.0,
                severity: 0.65,
                evidence: [{ kind: 'metric-window', label: 'http_requests_total rate +88%' }],
                provenance: prov,
            },
            {
                id: 'evt-hpa-scaleup-1',
                title: 'HPA Scale-Up: checkout 4 → 8 replicas',
                description: 'HorizontalPodAutoscaler triggered scale-up after CPU utilization exceeded 80% target',
                type: ['#scale-up'],
                start: new Date(nowMs - 34 * 60_000).toISOString(),
                end: new Date(nowMs - 31 * 60_000).toISOString(),
                participants: ['checkout', 'prod-eks-01'],
                tags: ['#scale-up', '#autoscaling-signal', '#capacity', '#checkout'],
                status: 'observed',
                probability: 1.0,
                severity: 0.55,
                evidence: [
                    { kind: 'metric-window', label: 'kube_deployment_status_replicas: 4 -> 8' },
                    { kind: 'metric-window', label: 'container_cpu_usage_seconds_total: 0.91' },
                ],
                provenance: prov,
            },
            {
                id: 'evt-hpa-scaleup-payments',
                title: 'HPA Scale-Up: payments 3 → 5 replicas',
                description: 'Downstream payments workers scaled up following checkout surge',
                type: ['#scale-up'],
                start: new Date(nowMs - 32 * 60_000).toISOString(),
                end: new Date(nowMs - 30 * 60_000).toISOString(),
                participants: ['payments', 'prod-eks-01'],
                tags: ['#scale-up', '#autoscaling-signal', '#payments'],
                status: 'observed',
                probability: 1.0,
                severity: 0.4,
                evidence: [{ kind: 'metric-window', label: 'kube_deployment_status_replicas: 3 -> 5' }],
                provenance: prov,
            },
            {
                id: 'evt-hpa-scaledown',
                title: 'HPA Scale-Down: checkout 8 → 6 replicas',
                description: 'Autoscaler stabilized replicas after traffic subsided',
                type: ['#scale-down'],
                start: new Date(nowMs - 18 * 60_000).toISOString(),
                participants: ['checkout', 'prod-eks-01'],
                tags: ['#scale-down', '#autoscaling-signal', '#checkout'],
                status: 'observed',
                probability: 1.0,
                severity: 0.15,
                evidence: [{ kind: 'metric-window', label: 'kube_deployment_status_replicas: 8 -> 6' }],
                provenance: prov,
            },
        ];
        return events.filter((ev) => {
            const t = Date.parse(ev.start);
            if (t < startMs || t > endMs)
                return false;
            if (opts?.selector && opts.selector !== '*') {
                const sel = opts.selector.toLowerCase();
                return ev.tags.some((tg) => tg.toLowerCase() === sel) || ev.type.some((tg) => tg.toLowerCase() === sel);
            }
            return true;
        });
    }
}
//# sourceMappingURL=demo-source.js.map