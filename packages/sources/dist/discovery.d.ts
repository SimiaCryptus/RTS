import type { CatalogDataset, CustomCatalogEntry, DatasetFrequency, SeriesFrame, Unit } from '@observatory/shared';
export type CustomAdapterKind = 'dbnomics' | 'owid' | 'gdelt' | 'stocks' | 'manifold' | 'polymarket' | 'kalshi';
export interface ProviderLinkInfo {
    adapter: CustomAdapterKind;
    name: string;
    shortName: string;
    tagline: string;
    homepageUrl: string;
    explorerUrl: string;
    explorerLabel: string;
    docsUrl: string;
    docsLabel: string;
}
export declare const PROVIDER_CATALOG_INFO: Record<CustomAdapterKind, ProviderLinkInfo>;
export interface DiscoveredProvider {
    code: string;
    name: string;
    website?: string;
    description?: string;
}
export interface DiscoveredDataset {
    provider: string;
    code: string;
    name: string;
    nbSeries?: number;
    webUrl: string;
}
export interface DiscoveredSeriesItem {
    id: string;
    adapter: CustomAdapterKind;
    title: string;
    description?: string;
    category: string;
    provider: string;
    dataset: string;
    series?: string;
    countries?: string[];
    unit: Unit;
    frequency: DatasetFrequency;
    tags: string[];
    webUrl: string;
    source: 'live' | 'directory';
}
export interface DiscoveryResult {
    items: DiscoveredSeriesItem[];
    source: 'live' | 'directory' | 'mixed';
    total?: number;
    notice?: string;
    sampleArticles?: PreviewArticle[];
}
export interface PreviewArticle {
    title: string;
    domain: string;
    date: string;
    url: string;
    country?: string;
}
export interface CustomSeriesPreviewResult {
    entry: CustomCatalogEntry;
    dataset: CatalogDataset;
    frame: SeriesFrame;
    isLive: boolean;
    error?: string;
    notice?: string;
    sourceUrl: string;
    webUrl: string;
    officialTitle?: string;
    availableEntities?: string[];
    sampleArticles?: PreviewArticle[];
    stats: {
        seriesCount: number;
        sampleCount: number;
        startTs: number | null;
        endTs: number | null;
        latestValue: number | null;
        minValue: number | null;
        maxValue: number | null;
    };
}
export declare function getEntryWebUrl(entry: {
    adapter: CustomAdapterKind;
    provider?: string;
    dataset?: string;
    series?: string;
}): string;
export declare const CURATED_DBNOMICS_PROVIDERS: DiscoveredProvider[];
export declare const CURATED_DBNOMICS_SERIES: DiscoveredSeriesItem[];
export declare const CURATED_OWID_SERIES: DiscoveredSeriesItem[];
export declare const CURATED_GDELT_TOPICS: DiscoveredSeriesItem[];
export declare const CURATED_STOCK_SERIES: DiscoveredSeriesItem[];
export declare const CURATED_CONFIDENCE_MARKETS: DiscoveredSeriesItem[];
export declare function listDbnomicsProviders(fetchImpl?: typeof fetch, signal?: AbortSignal): Promise<{
    providers: DiscoveredProvider[];
    source: 'live' | 'directory';
}>;
export declare function listDbnomicsDatasets(provider: string, query?: string, fetchImpl?: typeof fetch, signal?: AbortSignal): Promise<{
    datasets: DiscoveredDataset[];
    source: 'live' | 'directory';
    notice?: string;
}>;
export declare function listDbnomicsSeries(provider: string, dataset: string, query?: string, fetchImpl?: typeof fetch, signal?: AbortSignal): Promise<DiscoveryResult>;
export declare function discoverSeries(opts: {
    adapter: CustomAdapterKind;
    query?: string;
    provider?: string;
    dataset?: string;
    category?: string;
}, fetchImpl?: typeof fetch, signal?: AbortSignal): Promise<DiscoveryResult>;
/**
 * Fetches a live preview of a custom series configuration before adding it to the catalog.
 * Unlike regular catalog queries, preview never silently substitutes synthetic fallback data;
 * if the live endpoint fails or returns empty observations, `isLive` is false and `error` explains why.
 */
export declare function previewCustomEntry(entry: CustomCatalogEntry, fetchImpl?: typeof fetch, signal?: AbortSignal): Promise<CustomSeriesPreviewResult>;
//# sourceMappingURL=discovery.d.ts.map