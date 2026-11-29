import { buildMetricSets, flattenEnabledMetricSets } from './metric-sets.js';
/**
 * Default curated semantic catalog built from the default enabled Metric Sets.
 */
export const CURATED_CATALOG_DATASETS = flattenEnabledMetricSets(buildMetricSets());
//# sourceMappingURL=curated-catalog.js.map