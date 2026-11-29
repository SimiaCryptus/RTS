import { buildProvenance, buildSeriesFrame, fetchSnapshotFallback, generateDeterministicFallbackSeries, parseIsoOrPeriodTimestamp, } from './helpers.js';
function parseSimpleCsv(text) {
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2)
        return [];
    const headers = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
    const rows = [];
    for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split(',');
        if (cols.length < headers.length)
            continue;
        const row = {};
        for (let j = 0; j < headers.length; j++) {
            row[headers[j]] = (cols[j] ?? '').trim().replace(/^"|"$/g, '');
        }
        rows.push(row);
    }
    return rows;
}
/**
 * Our World in Data (OWID) source adapter.
 * Supports multi-country series extraction from a single OWID CSV or Parquet table.
 */
export class OwidSource {
    id = 'owid';
    kind = 'owid';
    fetchImpl;
    snapshotBaseUrl;
    parquetQueryFn;
    datasets;
    constructor(datasets, opts = {}) {
        this.datasets = datasets.filter((d) => d.adapter === 'owid');
        this.fetchImpl = opts.fetchImpl ?? globalThis.fetch.bind(globalThis);
        this.snapshotBaseUrl = opts.snapshotBaseUrl ?? '';
        this.parquetQueryFn = opts.parquetQueryFn;
    }
    setDatasets(datasets) {
        this.datasets = datasets.filter((d) => d.adapter === 'owid');
    }
    capabilities() {
        return {
            supportsPushdownRate: false,
            supportsPushdownFilter: Boolean(this.parquetQueryFn),
            supportsPushdownAgg: false,
            supportsTimeRange: true,
            supportsEvents: false,
            supportsForecasts: false,
            supportsRevisions: false,
            supportsParquetRange: Boolean(this.parquetQueryFn),
        };
    }
    async catalog() {
        return this.datasets;
    }
    async query(request, signal) {
        const ds = this.datasets.find((d) => d.id === request.datasetId || d.id === request.selector) ??
            this.datasets[0];
        if (!ds)
            throw new Error(`OWID dataset not found: ${request.selector}`);
        const countryFilter = request.filters?.find((f) => f.field === 'country' || f.field === 'entity')?.value;
        const targetCountries = countryFilter
            ? [String(countryFilter)]
            : ds.countries && ds.countries.length > 0
                ? ds.countries
                : [ds.geography ?? 'World'];
        const seriesMap = new Map();
        for (const c of targetCountries)
            seriesMap.set(c, []);
        let usedFallback = false;
        const matchCountry = (entity, code) => {
            const el = entity.toLowerCase();
            const cl = code.toLowerCase();
            for (const tc of targetCountries) {
                if (tc.toLowerCase() === el || tc.toLowerCase() === cl)
                    return tc;
            }
            return null;
        };
        try {
            if (ds.sourceUrl.endsWith('.parquet') && this.parquetQueryFn) {
                const res = await this.parquetQueryFn(ds.sourceUrl, { limit: 4000 });
                for (const r of res.rows) {
                    const entity = String(r.country ?? r.Entity ?? r.entity ?? 'World');
                    const code = String(r.code ?? r.Code ?? '');
                    const matched = matchCountry(entity, code);
                    if (!matched)
                        continue;
                    const rawTime = r.year ?? r.Year ?? r.date ?? r.Date;
                    const valKey = ds.series && r[ds.series] !== undefined ? ds.series : res.columns[res.columns.length - 1];
                    const val = Number(r[valKey]);
                    const ts = rawTime !== undefined ? parseIsoOrPeriodTimestamp(String(rawTime)) : null;
                    if (ts !== null && Number.isFinite(val)) {
                        seriesMap.get(matched).push({ timestamp: ts, value: val });
                    }
                }
            }
            else {
                const res = await this.fetchImpl(ds.sourceUrl, { signal });
                if (!res.ok)
                    throw new Error(`OWID HTTP ${res.status}`);
                const csv = await res.text();
                const rows = parseSimpleCsv(csv);
                const valueCol = ds.series && rows[0]?.[ds.series] !== undefined
                    ? ds.series
                    : rows[0]
                        ? Object.keys(rows[0])[Object.keys(rows[0]).length - 1]
                        : '';
                for (const r of rows) {
                    const entity = r.Entity ?? r.country ?? r.Code ?? 'World';
                    const code = r.Code ?? '';
                    const matched = matchCountry(entity, code);
                    if (!matched)
                        continue;
                    const ts = parseIsoOrPeriodTimestamp(r.Year ?? r.Day ?? r.Date ?? '');
                    const val = Number(r[valueCol]);
                    if (ts !== null && Number.isFinite(val)) {
                        seriesMap.get(matched).push({ timestamp: ts, value: val });
                    }
                }
            }
        }
        catch {
            usedFallback = true;
        }
        const totalLoaded = Array.from(seriesMap.values()).reduce((a, arr) => a + arr.length, 0);
        if (totalLoaded === 0) {
            usedFallback = true;
            const snap = await fetchSnapshotFallback(ds, this.fetchImpl, this.snapshotBaseUrl, signal);
            targetCountries.forEach((country, idx) => {
                if (idx === 0 && snap && snap.length > 0) {
                    seriesMap.set(country, snap);
                }
                else {
                    seriesMap.set(country, generateDeterministicFallbackSeries(ds, 35, country));
                }
            });
        }
        const provenance = buildProvenance([
            {
                kind: usedFallback ? 'snapshot' : 'owid-parquet',
                datasource: 'OWID',
                query: `${ds.dataset} (${targetCountries.join(', ')})`,
                sourceUrl: ds.sourceUrl,
            },
        ], ds.id, { countries: targetCountries, fallback: usedFallback });
        const seriesList = [];
        for (const country of targetCountries) {
            const pts = (seriesMap.get(country) ?? []).sort((a, b) => a.timestamp - b.timestamp);
            if (pts.length === 0)
                continue;
            seriesList.push({
                id: `${ds.id}:${country}`,
                name: targetCountries.length > 1 ? `${ds.id} (${country})` : ds.id,
                samples: pts,
                labels: {
                    provider: 'OWID',
                    dataset: ds.dataset,
                    country,
                },
                tags: ds.tags,
                unit: ds.unit,
                metricType: ds.metricType ?? 'gauge',
                scope: {
                    provider: 'OWID',
                    country,
                    region: country,
                },
                provenance,
            });
        }
        return buildSeriesFrame(seriesList, provenance, 31_536_000);
    }
}
//# sourceMappingURL=owid.js.map