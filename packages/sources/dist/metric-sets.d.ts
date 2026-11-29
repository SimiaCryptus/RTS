import type { CatalogConfigState, CatalogDataset, CustomCatalogEntry, MetricSetDefinition } from '@observatory/shared';
export declare function customEntryToDataset(entry: CustomCatalogEntry): CatalogDataset;
export declare function buildMetricSets(userConfig?: CatalogConfigState): MetricSetDefinition[];
export declare function flattenEnabledMetricSets(sets: MetricSetDefinition[]): CatalogDataset[];
//# sourceMappingURL=metric-sets.d.ts.map