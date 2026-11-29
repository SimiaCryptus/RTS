import { randomId, } from '@observatory/shared';
import { buildProvenance, buildSeriesFrame } from './helpers.js';
export const SYNTHETIC_WORLDS = [
    {
        id: 'coordinated-omission',
        title: 'Coordinated Omission Trap',
        description: 'Sampled server latency looks calm while client timeout events surge and queue age climbs — demonstrating that instrumentation itself can lie.',
        tags: ['#incident-lab', '#latency', '#queue-depth', '#coordinated-omission'],
    },
    {
        id: 'simpsons-paradox',
        title: "Simpson's Paradox in Service Health",
        description: 'Aggregate latency improves after a traffic mix shift while the enterprise checkout tenant deteriorates sharply; grouping by tenant reverses the conclusion.',
        tags: ['#incident-lab', '#latency', '#simpsons-paradox'],
    },
    {
        id: 'delayed-deploy-leak',
        title: 'Delayed Deploy Memory Regression',
        description: 'A silent deployment causes gradual heap growth, GC pause escalation, and eventual OOM restart 90 minutes later — visible via event-relative alignment.',
        tags: ['#incident-lab', '#deploy', '#memory', '#latency'],
    },
];
/**
 * Curated offline-ready synthetic causal worlds that reward Observatory's statistical operators.
 */
export class SyntheticWorldsSource {
    id = 'synthetic-worlds';
    kind = 'synthetic';
    datasets;
    constructor(datasets) {
        this.datasets = datasets.filter((d) => d.adapter === 'synthetic');
    }
    setDatasets(datasets) {
        this.datasets = datasets.filter((d) => d.adapter === 'synthetic');
    }
    capabilities() {
        return {
            supportsPushdownRate: false,
            supportsPushdownFilter: true,
            supportsPushdownAgg: false,
            supportsTimeRange: true,
            supportsEvents: true,
            supportsForecasts: false,
            supportsRevisions: false,
            supportsParquetRange: false,
        };
    }
    async catalog() {
        return this.datasets;
    }
    async query(request) {
        const ds = this.datasets.find((d) => d.id === request.datasetId || d.id === request.selector) ??
            this.datasets[0];
        if (!ds)
            throw new Error(`Synthetic dataset not found: ${request.selector}`);
        const now = Date.now();
        const stepMs = 60_000;
        const n = 120; // 2 hours
        const startMs = now - n * stepMs;
        const seriesList = [];
        const provenance = buildProvenance([{ kind: 'demo-synthetic', datasource: 'synthetic-worlds', query: ds.id }], ds.id);
        if (ds.id === 'syn_simpsons_latency') {
            // Two cohorts: enterprise deteriorates sharply, mobile-fast improves and grows share
            const cohorts = [
                { name: 'enterprise', fn: (i) => 0.18 + (i > 45 ? (i - 45) * 0.0085 : 0) + Math.sin(i * 0.3) * 0.015 },
                { name: 'mobile-cached', fn: (i) => 0.045 - (i > 45 ? 0.012 : 0) + Math.cos(i * 0.25) * 0.005 },
                { name: 'aggregate', fn: (i) => (i > 45 ? 0.095 - (i - 45) * 0.0004 : 0.12) + Math.sin(i * 0.2) * 0.008 },
            ];
            for (const c of cohorts) {
                const samples = [];
                for (let i = 0; i < n; i++) {
                    samples.push({ timestamp: startMs + i * stepMs, value: Math.round(c.fn(i) * 10000) / 10000 });
                }
                seriesList.push({
                    id: `${ds.id}:${c.name}`,
                    name: ds.id,
                    samples,
                    labels: { service: c.name, cohort: c.name, provider: 'Synthetic' },
                    tags: ds.tags,
                    unit: ds.unit,
                    metricType: 'histogram',
                    scope: { service: c.name, provider: 'Synthetic' },
                    provenance,
                });
            }
        }
        else if (ds.id === 'syn_omission_queue_age') {
            const samples = [];
            for (let i = 0; i < n; i++) {
                const surge = i > 50 && i < 95 ? Math.exp(-(((i - 72) / 14) ** 2)) * 18.5 : 0;
                const val = 0.25 + surge + Math.abs(Math.sin(i * 0.4)) * 0.15;
                samples.push({ timestamp: startMs + i * stepMs, value: Math.round(val * 1000) / 1000 });
            }
            seriesList.push({
                id: ds.id,
                name: ds.id,
                samples,
                labels: { service: 'edge-proxy', provider: 'Synthetic' },
                tags: ds.tags,
                unit: ds.unit,
                metricType: 'gauge',
                scope: { service: 'edge-proxy', provider: 'Synthetic' },
                provenance,
            });
        }
        else {
            // Sampled latency (looks deceptively calm during coordinated omission) or memory leak ramp
            const isLeak = ds.id.includes('leak') || ds.id.includes('memory');
            const samples = [];
            for (let i = 0; i < n; i++) {
                let val;
                if (isLeak) {
                    const cycle = i % 90;
                    val = 420 + cycle * 6.8 + Math.sin(i * 0.5) * 12;
                }
                else {
                    // Deceptively flat sampled latency during timeout blackout
                    const dip = i > 55 && i < 90 ? -0.015 : 0;
                    val = 0.085 + dip + Math.sin(i * 0.35) * 0.008;
                }
                samples.push({ timestamp: startMs + i * stepMs, value: Math.round(val * 10000) / 10000 });
            }
            seriesList.push({
                id: ds.id,
                name: ds.id,
                samples,
                labels: { service: isLeak ? 'billing-worker' : 'edge-proxy', provider: 'Synthetic' },
                tags: ds.tags,
                unit: ds.unit,
                metricType: 'gauge',
                scope: { service: isLeak ? 'billing-worker' : 'edge-proxy', provider: 'Synthetic' },
                provenance,
            });
        }
        return buildSeriesFrame(seriesList, provenance, 60);
    }
    async events(request = {}) {
        const now = Date.now();
        const provenance = buildProvenance([{ kind: 'demo-synthetic', query: 'synthetic-events' }], 'synthetic-events');
        const all = [
            {
                id: `syn_ev_${randomId().slice(0, 8)}`,
                title: 'Client Timeout Wave (Coordinated Omission)',
                description: 'Clients timed out before reaching server histogram instrumentation; queue age spiked to 18s.',
                type: ['#coordinated-omission', '#incident-lab'],
                start: new Date(now - 52 * 60_000).toISOString(),
                end: new Date(now - 35 * 60_000).toISOString(),
                participants: ['edge-proxy', 'client-sdk'],
                tags: ['#coordinated-omission', '#incident-lab', '#latency'],
                status: 'observed',
                probability: 1,
                severity: 0.9,
                evidence: [],
                provenance,
            },
            {
                id: `syn_ev_${randomId().slice(0, 8)}`,
                title: 'Deploy v4.18.0 (billing-worker)',
                description: 'Introduced slow LRU cache leak culminating in OOM restart 90m later.',
                type: ['#deploy', '#incident-lab'],
                start: new Date(now - 95 * 60_000).toISOString(),
                participants: ['billing-worker'],
                tags: ['#deploy', '#incident-lab', '#memory'],
                status: 'observed',
                probability: 1,
                severity: 0.75,
                evidence: [],
                provenance,
            },
        ];
        if (!request.selector || request.selector === '*')
            return all;
        const sel = request.selector.toLowerCase();
        return all.filter((e) => e.tags.some((t) => t.toLowerCase() === sel));
    }
}
//# sourceMappingURL=synthetic-worlds.js.map