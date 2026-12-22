import { buildProvenance, buildSeriesFrame, fetchMultiSeriesSnapshot, fetchSnapshotFallback, generateDeterministicFallbackSeries, parseIsoOrPeriodTimestamp, } from './helpers.js';
export class DbnomicsSource {
    id = 'dbnomics';
    kind = 'dbnomics';
    fetchImpl;
    snapshotBaseUrl;
    datasets;
    constructor(datasets, opts = {}) {
        this.datasets = datasets.filter((d) => d.adapter === 'dbnomics');
        this.fetchImpl = opts.fetchImpl ?? globalThis.fetch.bind(globalThis);
        this.snapshotBaseUrl = opts.snapshotBaseUrl ?? '';
    }
    setDatasets(datasets) {
        this.datasets = datasets.filter((d) => d.adapter === 'dbnomics');
    }
    capabilities() {
        return {
            supportsPushdownRate: false,
            supportsPushdownFilter: false,
            supportsPushdownAgg: false,
            supportsTimeRange: true,
            supportsEvents: false,
            supportsForecasts: false,
            supportsRevisions: true,
            supportsParquetRange: false,
        };
    }
    async catalog() {
        return this.datasets;
    }
    async fetchSingleSeries(ds, member, signal) {
        const provider = member.provider || ds.provider;
        const dataset = member.dataset || ds.dataset;
        const url = `https://api.db.nomics.world/v22/series/${provider}/${dataset}/${member.code}?observations=1&format=json`;
        let samples = [];
        let usedFallback = false;
        try {
            const res = await this.fetchImpl(url, { signal });
            if (!res.ok)
                throw new Error(`DBnomics HTTP ${res.status}`);
            const json = (await res.json());
            const doc = json.series?.docs?.[0];
            if (doc && Array.isArray(doc.period) && Array.isArray(doc.value)) {
                for (let i = 0; i < Math.min(doc.period.length, doc.value.length); i++) {
                    const v = Number(doc.value[i]);
                    if (!Number.isFinite(v))
                        continue;
                    const ts = parseIsoOrPeriodTimestamp(String(doc.period[i]));
                    if (ts !== null)
                        samples.push({ timestamp: ts, value: v });
                }
                samples.sort((a, b) => a.timestamp - b.timestamp);
            }
        }
        catch {
            const snap = !ds.seriesMembers
                ? await fetchSnapshotFallback(ds, this.fetchImpl, this.snapshotBaseUrl, signal)
                : null;
            samples =
                snap && snap.length > 0
                    ? snap
                    : generateDeterministicFallbackSeries(ds, ds.frequency === 'annual' ? 25 : 60, member.code);
            usedFallback = true;
        }
        if (samples.length === 0) {
            const snap = !ds.seriesMembers
                ? await fetchSnapshotFallback(ds, this.fetchImpl, this.snapshotBaseUrl, signal)
                : null;
            samples =
                snap && snap.length > 0
                    ? snap
                    : generateDeterministicFallbackSeries(ds, ds.frequency === 'annual' ? 25 : 60, member.code);
            usedFallback = true;
        }
        return { samples, usedFallback, url };
    }
    async query(request, signal) {
        const ds = this.datasets.find((d) => d.id === request.datasetId || d.id === request.selector || d.series === request.selector) ??
            this.datasets[0];
        if (!ds) {
            throw new Error(`DBnomics dataset not found for selector: ${request.selector}`);
        }
        const members = ds.seriesMembers && ds.seriesMembers.length > 0
            ? ds.seriesMembers
            : [
                {
                    code: ds.series ?? '',
                    label: ds.title,
                    provider: ds.provider,
                    dataset: ds.dataset,
                    geography: ds.geography,
                },
            ];
        let results;
        if (request.preferSnapshot && ds.snapshotUrl) {
            const multiSnap = await fetchMultiSeriesSnapshot(ds, this.fetchImpl, this.snapshotBaseUrl, signal);
            if (multiSnap && members.every((m) => (multiSnap[m.code]?.length ?? 0) > 0)) {
                results = members.map((m) => ({
                    samples: multiSnap[m.code],
                    usedFallback: true,
                    url: ds.snapshotUrl,
                }));
            }
            else {
                results = await Promise.all(members.map((m) => this.fetchSingleSeries(ds, m, signal)));
            }
        }
        else {
            results = await Promise.all(members.map((m) => this.fetchSingleSeries(ds, m, signal)));
        }
        const anyFallback = results.some((r) => r.usedFallback);
        const provenance = buildProvenance(results.map((r, i) => ({
            kind: r.usedFallback ? 'snapshot' : 'dbnomics',
            datasource: members[i].provider || ds.provider,
            query: `${members[i].provider || ds.provider}/${members[i].dataset || ds.dataset}/${members[i].code}`,
            sourceUrl: r.url,
        })), ds.id, { fallback: anyFallback, frequency: ds.frequency, seriesCount: members.length });
        const seriesList = results.map((r, i) => {
            const m = members[i];
            const isMulti = members.length > 1;
            const geo = m.geography ?? ds.geography ?? 'GLOBAL';
            return {
                id: isMulti ? `${ds.id}:${m.label}` : ds.id,
                name: isMulti ? `${ds.id} (${m.label})` : ds.id,
                samples: r.samples,
                labels: {
                    provider: m.provider || ds.provider,
                    dataset: m.dataset || ds.dataset,
                    country: geo,
                    series: m.label,
                    frequency: ds.frequency,
                },
                tags: ds.tags,
                unit: ds.unit,
                metricType: ds.metricType ?? 'gauge',
                scope: {
                    provider: m.provider || ds.provider,
                    country: geo,
                    region: geo,
                },
                provenance,
            };
        });
        const stepSec = ds.frequency === 'annual' ? 31_536_000 : ds.frequency === 'monthly' ? 2_592_000 : 86_400;
        return buildSeriesFrame(seriesList, provenance, stepSec);
    }
}
//# sourceMappingURL=dbnomics.js.map