import { buildMetricSets, flattenEnabledMetricSets } from './metric-sets.js';
import { DbnomicsSource } from './dbnomics.js';
import { discoverSeries, listDbnomicsDatasets, listDbnomicsProviders, listDbnomicsSeries, previewCustomEntry, } from './discovery.js';
import { GdeltSource } from './gdelt.js';
import { filterSeriesFrameByTimeRange } from './helpers.js';
import { KalshiSource, ManifoldSource, PolymarketSource } from './markets.js';
import { OwidSource } from './owid.js';
import { StocksSource } from './stocks.js';
import { SyntheticWorldsSource } from './synthetic-worlds.js';
import { UserUploadSource } from './upload.js';
export class SourceRegistry {
    adapters = new Map();
    uploadSource;
    dbnomicsSource;
    owidSource;
    gdeltSource;
    stocksSource;
    polymarketSource;
    kalshiSource;
    manifoldSource;
    syntheticSource;
    fetchImpl;
    catalogConfig;
    metricSets;
    datasets;
    customStaticDatasets;
    constructor(opts = {}) {
        this.fetchImpl = opts.fetchImpl ?? globalThis.fetch.bind(globalThis);
        this.catalogConfig = opts.catalogConfig ?? { sets: {}, customEntries: [] };
        this.metricSets = buildMetricSets(this.catalogConfig);
        this.customStaticDatasets = opts.datasets;
        this.datasets = opts.datasets ? [...opts.datasets] : flattenEnabledMetricSets(this.metricSets);
        this.uploadSource = new UserUploadSource();
        const baseOpts = {
            fetchImpl: opts.fetchImpl,
            snapshotBaseUrl: opts.snapshotBaseUrl,
        };
        this.dbnomicsSource = new DbnomicsSource(this.datasets, baseOpts);
        this.owidSource = new OwidSource(this.datasets, opts);
        this.gdeltSource = new GdeltSource(this.datasets, baseOpts);
        this.stocksSource = new StocksSource(this.datasets, baseOpts);
        this.polymarketSource = new PolymarketSource(this.datasets, baseOpts);
        this.kalshiSource = new KalshiSource(this.datasets, baseOpts);
        this.manifoldSource = new ManifoldSource(this.datasets, baseOpts);
        this.syntheticSource = new SyntheticWorldsSource(this.datasets);
        this.register(this.dbnomicsSource);
        this.register(this.owidSource);
        this.register(this.gdeltSource);
        this.register(this.stocksSource);
        this.register(this.polymarketSource);
        this.register(this.kalshiSource);
        this.register(this.manifoldSource);
        this.register(this.syntheticSource);
        this.register(this.uploadSource);
    }
    syncAdapters() {
        this.dbnomicsSource.setDatasets(this.datasets);
        this.owidSource.setDatasets(this.datasets);
        this.gdeltSource.setDatasets(this.datasets);
        this.stocksSource.setDatasets(this.datasets);
        this.polymarketSource.setDatasets(this.datasets);
        this.kalshiSource.setDatasets(this.datasets);
        this.manifoldSource.setDatasets(this.datasets);
        this.syntheticSource.setDatasets(this.datasets);
    }
    getCatalogConfig() {
        return {
            sets: { ...this.catalogConfig.sets },
            customEntries: [...this.catalogConfig.customEntries],
        };
    }
    getMetricSets() {
        return this.metricSets;
    }
    updateCatalogConfig(nextConfig) {
        this.catalogConfig = {
            sets: { ...(nextConfig.sets ?? {}) },
            customEntries: [...(nextConfig.customEntries ?? [])],
        };
        this.metricSets = buildMetricSets(this.catalogConfig);
        if (!this.customStaticDatasets) {
            this.datasets = flattenEnabledMetricSets(this.metricSets);
            this.syncAdapters();
        }
        return this.metricSets;
    }
    addCustomEntry(entry) {
        const existing = this.catalogConfig.customEntries.filter((e) => e.id !== entry.id);
        return this.updateCatalogConfig({
            ...this.catalogConfig,
            customEntries: [...existing, entry],
        });
    }
    removeCustomEntry(id) {
        return this.updateCatalogConfig({
            ...this.catalogConfig,
            customEntries: this.catalogConfig.customEntries.filter((e) => e.id !== id),
        });
    }
    register(source) {
        this.adapters.set(source.kind, source);
    }
    getAdapter(kind) {
        return this.adapters.get(kind);
    }
    capabilitiesFor(datasetIdOrSelector) {
        const ds = this.findDataset(datasetIdOrSelector);
        if (!ds)
            return undefined;
        return this.adapters.get(ds.adapter)?.capabilities();
    }
    async listDatasets(filter) {
        const uploaded = await this.uploadSource.catalog();
        let all = [...this.datasets, ...uploaded];
        if (filter?.setId) {
            all = all.filter((d) => d.setId === filter.setId);
        }
        if (filter?.worldId) {
            all = all.filter((d) => d.worldIds?.includes(filter.worldId));
        }
        if (filter?.provider) {
            const p = filter.provider.toLowerCase();
            all = all.filter((d) => d.provider.toLowerCase() === p || d.adapter.toLowerCase() === p);
        }
        if (filter?.tag) {
            const tg = filter.tag.toLowerCase();
            all = all.filter((d) => d.tags.some((t) => t.toLowerCase() === tg));
        }
        if (filter?.query) {
            const q = filter.query.toLowerCase();
            all = all.filter((d) => d.id.toLowerCase().includes(q) ||
                d.title.toLowerCase().includes(q) ||
                d.description.toLowerCase().includes(q) ||
                d.tags.some((t) => t.toLowerCase().includes(q)));
        }
        return all;
    }
    findDataset(idOrSelector) {
        return this.datasets.find((d) => d.id === idOrSelector || d.series === idOrSelector);
    }
    ingestUpload(input) {
        return this.uploadSource.ingestText(input);
    }
    async queryDataset(request, signal) {
        const all = await this.listDatasets();
        const ds = all.find((d) => d.id === request.datasetId || d.id === request.selector || d.series === request.selector);
        if (!ds)
            return null;
        const adapter = this.adapters.get(ds.adapter);
        if (!adapter)
            return null;
        const frame = await adapter.query({ ...request, datasetId: ds.id }, signal);
        return filterSeriesFrameByTimeRange(frame, request.start, request.end);
    }
    async queryEvents(request = {}, signal) {
        const results = await Promise.all(Array.from(this.adapters.values())
            .filter((a) => typeof a.events === 'function')
            .map((a) => a.events(request, signal).catch(() => [])));
        return results.flat().sort((a, b) => b.start.localeCompare(a.start));
    }
    async queryForecasts(request = {}, signal) {
        const results = await Promise.all(Array.from(this.adapters.values())
            .filter((a) => typeof a.forecasts === 'function')
            .map((a) => a.forecasts(request, signal).catch(() => [])));
        return results.flat();
    }
    async discoverSeries(opts, signal) {
        return discoverSeries(opts, this.fetchImpl, signal);
    }
    async listDbnomicsProviders(signal) {
        return listDbnomicsProviders(this.fetchImpl, signal);
    }
    async listDbnomicsDatasets(provider, query, signal) {
        return listDbnomicsDatasets(provider, query, this.fetchImpl, signal);
    }
    async listDbnomicsSeries(provider, dataset, query, signal) {
        return listDbnomicsSeries(provider, dataset, query, this.fetchImpl, signal);
    }
    async previewCustomEntry(entry, signal) {
        return previewCustomEntry(entry, this.fetchImpl, signal);
    }
}
//# sourceMappingURL=registry.js.map