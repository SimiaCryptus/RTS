import { randomId, } from '@observatory/shared';
import { buildProvenance, buildSeriesFrame, fetchSnapshotFallback, generateDeterministicFallbackSeries, parseIsoOrPeriodTimestamp, } from './helpers.js';
/**
 * Public GDELT 2.0 DOC API source adapter (keyless).
 * Exposes media coverage volume timelines, article tone timelines, and news event lists.
 */
export class GdeltSource {
    id = 'gdelt';
    kind = 'gdelt';
    fetchImpl;
    snapshotBaseUrl;
    datasets;
    constructor(datasets, opts = {}) {
        this.datasets = datasets.filter((d) => d.adapter === 'gdelt');
        this.fetchImpl = opts.fetchImpl ?? globalThis.fetch.bind(globalThis);
        this.snapshotBaseUrl = opts.snapshotBaseUrl ?? '';
    }
    setDatasets(datasets) {
        this.datasets = datasets.filter((d) => d.adapter === 'gdelt');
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
    async query(request, signal) {
        const ds = this.datasets.find((d) => d.id === request.datasetId || d.id === request.selector) ??
            this.datasets[0];
        if (!ds)
            throw new Error(`GDELT dataset not found: ${request.selector}`);
        const mode = ds.unit === 'tone' ? 'timelinetone' : 'timelinevolraw';
        const qTerm = encodeURIComponent(ds.series || ds.dataset || 'inflation');
        const url = ds.sourceUrl.includes('api.gdeltproject.org')
            ? ds.sourceUrl
            : `https://api.gdeltproject.org/api/v2/doc/doc?query=${qTerm}&mode=${mode}&format=json&timespan=3m`;
        let samples = [];
        let usedFallback = false;
        try {
            const res = await this.fetchImpl(url, { signal });
            if (!res.ok)
                throw new Error(`GDELT HTTP ${res.status}`);
            const json = (await res.json());
            const pts = json.timeline?.[0]?.data ?? [];
            for (const p of pts) {
                const ts = p.date ? parseIsoOrPeriodTimestamp(p.date) : null;
                const v = Number(p.value);
                if (ts !== null && Number.isFinite(v)) {
                    samples.push({ timestamp: ts, value: v });
                }
            }
            samples.sort((a, b) => a.timestamp - b.timestamp);
        }
        catch {
            const snap = await fetchSnapshotFallback(ds, this.fetchImpl, this.snapshotBaseUrl, signal);
            samples = snap && snap.length > 0 ? snap : generateDeterministicFallbackSeries(ds, 60);
            usedFallback = true;
        }
        if (samples.length === 0) {
            const snap = await fetchSnapshotFallback(ds, this.fetchImpl, this.snapshotBaseUrl, signal);
            samples = snap && snap.length > 0 ? snap : generateDeterministicFallbackSeries(ds, 60);
            usedFallback = true;
        }
        const provenance = buildProvenance([
            {
                kind: usedFallback ? 'snapshot' : 'gdelt-doc',
                datasource: 'GDELT',
                query: `${mode}(${ds.series ?? ds.dataset})`,
                sourceUrl: url,
            },
        ], ds.id, { mode, fallback: usedFallback });
        const series = {
            id: ds.id,
            name: ds.id,
            samples,
            labels: {
                provider: 'GDELT',
                mode,
                country: ds.geography ?? 'GLOBAL',
            },
            tags: ds.tags,
            unit: ds.unit,
            metricType: 'gauge',
            scope: {
                provider: 'GDELT',
                country: ds.geography,
            },
            provenance,
        };
        return buildSeriesFrame([series], provenance, 86400);
    }
    async events(request, signal) {
        const queryTerm = (request.selector && request.selector !== '*' ? request.selector.replace(/^#/, '') : 'economy OR conflict');
        const url = `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(queryTerm)}&mode=artlist&maxrecords=15&format=json&timespan=7d`;
        try {
            const res = await this.fetchImpl(url, { signal });
            if (!res.ok)
                return [];
            const json = (await res.json());
            const provenance = buildProvenance([{ kind: 'gdelt-doc', datasource: 'GDELT', query: queryTerm, sourceUrl: url }], `gdelt-events:${queryTerm}`);
            return (json.articles ?? []).map((art) => {
                const ts = art.seendate ? parseIsoOrPeriodTimestamp(art.seendate) : Date.now();
                return {
                    id: `gdelt_${randomId().slice(0, 10)}`,
                    title: art.title || 'GDELT Media Event',
                    description: `${art.domain ?? 'news'} (${art.sourcecountry ?? 'global'}) — ${art.url ?? ''}`,
                    type: ['#media-attention', '#geopolitics'],
                    start: new Date(ts ?? Date.now()).toISOString(),
                    participants: [art.domain ?? 'media', art.sourcecountry ?? 'GLOBAL'],
                    tags: ['#media-attention', '#geopolitics', ...(request.selector?.startsWith('#') ? [request.selector] : [])],
                    status: 'observed',
                    probability: 1,
                    severity: 0.45,
                    evidence: [{ kind: 'metric-window', label: 'source_url', value: art.url ?? '' }],
                    provenance,
                };
            });
        }
        catch {
            return [];
        }
    }
}
//# sourceMappingURL=gdelt.js.map