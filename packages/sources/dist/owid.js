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
 * Queries remote Parquet via DuckDB-WASM HTTP range requests when available,
 * or falls back to OWID Grapher CSV / static snapshots.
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
        const targetCountry = countryFilter ? String(countryFilter) : ds.geography ?? 'World';
        let samples = [];
        let usedFallback = false;
        try {
            if (ds.sourceUrl.endsWith('.parquet') && this.parquetQueryFn) {
                const res = await this.parquetQueryFn(ds.sourceUrl, { limit: 2000 });
                for (const r of res.rows) {
                    const entity = String(r.country ?? r.Entity ?? r.entity ?? 'World');
                    if (targetCountry !== 'GLOBAL' && entity.toLowerCase() !== targetCountry.toLowerCase())
                        continue;
                    const rawTime = r.year ?? r.Year ?? r.date ?? r.Date;
                    const valKey = ds.series && r[ds.series] !== undefined ? ds.series : res.columns[res.columns.length - 1];
                    const val = Number(r[valKey]);
                    const ts = rawTime !== undefined ? parseIsoOrPeriodTimestamp(String(rawTime)) : null;
                    if (ts !== null && Number.isFinite(val)) {
                        samples.push({ timestamp: ts, value: val });
                    }
                }
            }
            else {
                const res = await this.fetchImpl(ds.sourceUrl, { signal });
                if (!res.ok)
                    throw new Error(`OWID HTTP ${res.status}`);
                const csv = await res.text();
                const rows = parseSimpleCsv(csv);
                const valueCol = ds.series || (rows[0] ? Object.keys(rows[0])[Object.keys(rows[0]).length - 1] : '');
                for (const r of rows) {
                    const entity = r.Entity ?? r.country ?? r.Code ?? 'World';
                    if (targetCountry !== 'GLOBAL' &&
                        entity.toLowerCase() !== targetCountry.toLowerCase() &&
                        (r.Code ?? '').toLowerCase() !== targetCountry.toLowerCase()) {
                        continue;
                    }
                    const ts = parseIsoOrPeriodTimestamp(r.Year ?? r.Day ?? r.Date ?? '');
                    const val = Number(r[valueCol]);
                    if (ts !== null && Number.isFinite(val)) {
                        samples.push({ timestamp: ts, value: val });
                    }
                }
            }
            samples.sort((a, b) => a.timestamp - b.timestamp);
        }
        catch {
            const snap = await fetchSnapshotFallback(ds, this.fetchImpl, this.snapshotBaseUrl, signal);
            samples = snap && snap.length > 0 ? snap : generateDeterministicFallbackSeries(ds, 40);
            usedFallback = true;
        }
        if (samples.length === 0) {
            const snap = await fetchSnapshotFallback(ds, this.fetchImpl, this.snapshotBaseUrl, signal);
            samples = snap && snap.length > 0 ? snap : generateDeterministicFallbackSeries(ds, 40);
            usedFallback = true;
        }
        const provenance = buildProvenance([
            {
                kind: usedFallback ? 'snapshot' : 'owid-parquet',
                datasource: 'OWID',
                query: `${ds.dataset} (${targetCountry})`,
                sourceUrl: ds.sourceUrl,
            },
        ], ds.id, { country: targetCountry, fallback: usedFallback });
        const series = {
            id: `${ds.id}:${targetCountry}`,
            name: ds.id,
            samples,
            labels: {
                provider: 'OWID',
                dataset: ds.dataset,
                country: targetCountry,
            },
            tags: ds.tags,
            unit: ds.unit,
            metricType: ds.metricType ?? 'gauge',
            scope: {
                provider: 'OWID',
                country: targetCountry,
                region: targetCountry,
            },
            provenance,
        };
        return buildSeriesFrame([series], provenance, 31_536_000);
    }
}
//# sourceMappingURL=owid.js.map