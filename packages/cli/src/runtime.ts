import {
  randomId,
  type BaselineResult,
  type CatalogDataset,
  type DataLoadLogEntry,
  type DetectionEvent,
  type DetectorSpec,
  type Event,
  type Expr,
  type MetricCatalogEntry,
  type QueryPlan,
  type RegisterMetricByUrlInput,
  type RegisterMetricByUrlResult,
  type StatisticalRegister,
  type Tag,
  type WorldFrame,
} from '@observatory/shared';
import { DemoGrafanaSource } from '@observatory/gcx-adapter/demo';
import { SourceRegistry } from '@observatory/sources';
import { planExpression, seriesFramesToWorldFrame } from '@observatory/query-planner';
import { computeBaseline, computeStatisticalRegister, runDetector } from '@observatory/register-runtime';

export interface PlanExecutionResult {
  plan: QueryPlan;
  worldFrame: WorldFrame;
  registers: StatisticalRegister[];
  baselines: BaselineResult[];
  detections: DetectionEvent[];
  events?: Event[] | undefined;
  loadEvents: DataLoadLogEntry[];
}

export interface CliRuntime {
  executePlan(body: {
    ast: Expr;
    start?: string | undefined;
    end?: string | undefined;
    step?: string | undefined;
    includeBaseline?: boolean | undefined;
    includeDetections?: boolean | undefined;
    detector?: DetectorSpec | undefined;
  }): Promise<PlanExecutionResult>;
  registerMetricByUrl(input: RegisterMetricByUrlInput): Promise<RegisterMetricByUrlResult>;
  listCatalog(): Promise<{ datasets: CatalogDataset[]; metrics: MetricCatalogEntry[] }>;
}

export interface CliRuntimeOptions {
  allowNetwork?: boolean | undefined;
  tags?: Tag[] | undefined;
  defaultDatasource?: string | undefined;
  fetchImpl?: typeof fetch | undefined;
}

const blockedFetch: typeof fetch = () =>
  Promise.reject(new Error('Network data fetches are disabled (--offline mode).'));

export function createCliRuntime(options: CliRuntimeOptions = {}): CliRuntime {
  const allowNetwork = options.allowNetwork !== false;
  const tags = options.tags ?? [];
  const defaultDatasource = options.defaultDatasource ?? 'prom-prod';
  const rawFetch = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const demoSource = new DemoGrafanaSource();
  const sourceRegistry = new SourceRegistry({
    fetchImpl: allowNetwork ? rawFetch : blockedFetch,
  });

  const cache = new Map<string, { value: Awaited<ReturnType<SourceRegistry['queryDataset']>>; expiresAt: number }>();

  return {
    async listCatalog() {
      const [datasets, metrics] = await Promise.all([
        sourceRegistry.listDatasets(),
        demoSource.listMetricCatalog(),
      ]);
      return { datasets, metrics };
    },

    async registerMetricByUrl(input: RegisterMetricByUrlInput): Promise<RegisterMetricByUrlResult> {
      const isSynthetic = input.url.startsWith('synthetic://');
      if (!allowNetwork && !isSynthetic) {
        // Still allow idempotent registration of already-known curated datasets without network
        const existing = (await sourceRegistry.listDatasets()).find((d) => d.id === input.id);
        if (!existing) {
          throw new Error(`register_metric("${input.id}") requires network access, which is disabled in --offline mode.`);
        }
      }
      return sourceRegistry.registerMetricByUrl(input);
    },

    async executePlan(body): Promise<PlanExecutionResult> {
      const [catalog, datasets] = await Promise.all([
        demoSource.listMetricCatalog(),
        sourceRegistry.listDatasets(),
      ]);

      const plan = planExpression(body.ast, {
        catalog,
        datasets,
        tags,
        defaultDatasource,
        defaultStart: body.start ?? 'now-5y',
        defaultEnd: body.end ?? 'now',
        defaultStep: body.step ?? '30s',
      });

      if (plan.mode === 'events') {
        const q = plan.pushedQueries[0];
        const events = await sourceRegistry.queryEvents({
          selector: q?.metricName ?? '*',
          start: q?.start ?? body.start ?? 'now-6h',
          end: q?.end ?? body.end ?? 'now',
        });
        const sorted = [...events].sort((a, b) => b.start.localeCompare(a.start));
        const wf: WorldFrame = {
          id: `wf_${plan.cacheKey}`,
          schema: [
            { name: 'timestamp', type: 'timestamp' },
            { name: 'time', type: 'string' },
            { name: 'title', type: 'string' },
            { name: 'tags', type: 'string' },
            { name: 'severity', type: 'number' },
            { name: 'probability', type: 'number' },
          ],
          rows: sorted.map((ev) => ({
            timestamp: Date.parse(ev.start),
            time: ev.start,
            title: ev.title,
            tags: ev.tags.join(', '),
            severity: ev.severity ?? 0.5,
            probability: ev.probability,
          })),
          tags: plan.resolvedTags,
          scope: {},
          source: {
            id: randomId(),
            source: [{ kind: 'demo-synthetic', query: q?.promql ?? 'events(*)' }],
            expressionId: plan.cacheKey,
            expressionVersion: '1',
            evaluatedAt: new Date().toISOString(),
            runtimeVersion: '0.1.0',
            parameters: {},
          },
          derivation: body.ast,
          semanticType: 'event_frame',
          diagnostics: plan.diagnostics,
        };
        return {
          plan,
          worldFrame: wf,
          registers: [],
          baselines: [],
          detections: [],
          events: sorted,
          loadEvents: [],
        };
      }

      const loadEvents: DataLoadLogEntry[] = [];
      const frames = await Promise.all(
        plan.pushedQueries.map(async (q) => {
          const qStart = performance.now();
          if (q.datasetId) {
            const dsMeta = datasets.find((d) => d.id === q.datasetId);
            const cacheKey = `ds:${q.datasetId}:${q.start}:${q.end}`;
            const now = Date.now();
            const hit = cache.get(cacheKey);
            if (hit && hit.expiresAt > now && hit.value) {
              const sampleCount = hit.value.series.reduce((acc, s) => acc + s.samples.length, 0);
              loadEvents.push({
                datasetId: q.datasetId,
                adapter: dsMeta?.adapter ?? 'catalog',
                url: dsMeta?.sourceUrl ?? q.promql,
                operation: 'cache-hit (memory)',
                cacheStatus: 'hit',
                cacheKey,
                cacheTtlSeconds: 300,
                seriesCount: hit.value.series.length,
                sampleCount,
                durationMs: Math.round(performance.now() - qStart),
              });
              return hit.value;
            }
            const dsFrame = await sourceRegistry.queryDataset({
              selector: q.metricName,
              datasetId: q.datasetId,
              start: q.start,
              end: q.end,
              step: q.step,
            });
            if (dsFrame) {
              cache.set(cacheKey, { value: dsFrame, expiresAt: now + 300_000 });
              const sampleCount = dsFrame.series.reduce((acc, s) => acc + s.samples.length, 0);
              loadEvents.push({
                datasetId: q.datasetId,
                adapter: dsMeta?.adapter ?? 'catalog',
                url: dsMeta?.sourceUrl ?? q.promql,
                operation: dsMeta?.adapter === 'synthetic' ? 'synthetic-local' : 'dataset-query',
                cacheStatus: 'miss',
                cacheKey,
                cacheTtlSeconds: 300,
                seriesCount: dsFrame.series.length,
                sampleCount,
                durationMs: Math.round(performance.now() - qStart),
              });
              return dsFrame;
            }
          }

          return plan.mode === 'traceql'
            ? demoSource.queryTraceMetrics({
                expr: q.promql,
                datasource: q.datasource,
                start: q.start,
                end: q.end,
                step: q.step,
              })
            : demoSource.queryMetrics({
                expr: q.promql,
                datasource: q.datasource,
                start: q.start,
                end: q.end,
                step: q.step,
              });
        }),
      );

      const worldFrame = seriesFramesToWorldFrame(frames, plan);
      const allSeries = frames.flatMap((f) => f.series);
      const registers: StatisticalRegister[] = allSeries.map((s) =>
        computeStatisticalRegister(s, body.start ?? '1h'),
      );
      const baselines: BaselineResult[] =
        body.includeBaseline === false ? [] : allSeries.map((s) => computeBaseline(s));
      const detector: DetectorSpec = body.detector ?? { kind: 'robust_zscore', threshold: 2.5 };
      const detections: DetectionEvent[] =
        body.includeDetections === false
          ? []
          : allSeries.flatMap((s) => runDetector(s, detector, { monitorId: `cli_${plan.cacheKey}` }));

      return { plan, worldFrame, registers, baselines, detections, loadEvents };
    },
  };
}
