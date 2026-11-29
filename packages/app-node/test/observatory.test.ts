import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import nodeCrypto from 'node:crypto';
import { buildWhitelistedArgs, DemoGrafanaSource } from '@observatory/gcx-adapter';
import { planExpression, seriesFramesToWorldFrame } from '@observatory/query-planner';
import {
  computeBaseline,
  computeEventRelative,
  computeStatisticalRegister,
  correlateSeries,
  runDetector,
} from '@observatory/register-runtime';
import { buildDependencyGraph, ObservatoryStore, TagGraph } from '@observatory/workspace/node';
import { MonitorEngine } from '@observatory/monitor-runtime';
import {
  CURATED_CATALOG_DATASETS,
  DbnomicsSource,
  GdeltSource,
  OwidSource,
  PolymarketSource,
  SourceRegistry,
  SyntheticWorldsSource,
  UserUploadSource,
} from '@observatory/sources';
import {
  DEFAULT_LOCAL_CAPABILITIES,
  randomId,
  sha256Hex,
  type CatalogDataset,
  type Expr,
  type Tag,
  type WorkspaceFile,
} from '@observatory/shared';

const SAMPLE_TAGS: Tag[] = [
  { id: '#resource', name: 'Resource', description: 'infra', parents: [], relations: [], roles: ['infra'] },
  {
    id: '#capacity',
    name: 'Capacity',
    description: 'capacity headroom',
    parents: ['#resource'],
    relations: [],
    roles: ['capacity'],
  },
  {
    id: '#capacity-signal',
    name: 'Capacity Signal',
    description: 'cpu and queue pressure',
    parents: ['#capacity'],
    relations: [{ kind: 'signals', target: '#latency' }],
    roles: ['policy-target'],
    metrics: ['container_cpu_usage_seconds_total', 'service_queue_depth'],
  },
  {
    id: '#latency',
    name: 'Latency',
    description: 'request response duration',
    parents: [],
    relations: [],
    roles: ['slo'],
    metrics: ['http_request_duration_seconds'],
  },
];

describe('gcx-adapter security & DemoGrafanaSource', () => {
  it('constructs strictly whitelisted argument arrays without credential-logging flags', () => {
    const args = buildWhitelistedArgs(
      {
        kind: 'MetricsQuery',
        query: { expr: 'rate(container_cpu_usage_seconds_total[1m])', start: 'now-1h', end: 'now', step: '30s', datasource: 'prom-prod' },
      },
      'prod-ctx',
    );
    assert.deepEqual(args, [
      '--context',
      'prod-ctx',
      'metrics',
      'query',
      'rate(container_cpu_usage_seconds_total[1m])',
      '--from',
      'now-1h',
      '--to',
      'now',
      '--output',
      'json',
      '--datasource',
      'prom-prod',
      '--step',
      '30s',
    ]);
    assert.equal(args.some((a) => a.includes('debug') || a.includes('verbose')), false);
  });

  it('rejects non-whitelisted gcx resource types', () => {
    assert.throws(() =>
      buildWhitelistedArgs({ kind: 'ResourceInspect', resourceType: 'secrets' as 'alerts' }),
    );
  });

  it('generates realistic checkout autoscaling telemetry & scale-up events in Demo Mode', async () => {
    const demo = new DemoGrafanaSource();
    const frame = await demo.queryMetrics({
      expr: 'http_request_duration_seconds{service="checkout"}',
      start: 'now-1h',
      end: 'now',
      step: '30s',
    });
    assert.equal(frame.series.length, 1);
    assert.ok(frame.series[0].samples.length >= 100);
    const events = await demo.queryEvents({ selector: '#scale-up', start: 'now-2h', end: 'now' });
    assert.ok(events.length >= 1);
    assert.ok(events[0].tags.includes('#scale-up'));
  });
});

describe('query-planner pushdown & semantic diagnostics', () => {
  it('pushes down rate, label filters, and tag resolution to PromQL while keeping registers local', async () => {
    const demo = new DemoGrafanaSource();
    const catalog = await demo.listMetricCatalog();
    const ast: Expr = {
      kind: 'RegisterExpr',
      windows: ['5m', '1h'],
      input: {
        kind: 'RateExpr',
        window: '1m',
        input: {
          kind: 'FilterExpr',
          predicates: [{ field: 'service', op: '=', value: 'checkout' }],
          input: { kind: 'MetricExpr', selector: 'container_cpu_usage_seconds_total', start: 'now-1h', end: 'now', step: '30s' },
        },
      },
    };
    const plan = planExpression(ast, { catalog, tags: SAMPLE_TAGS });
    assert.equal(plan.pushedQueries.length, 1);
    assert.equal(plan.pushedQueries[0].promql, 'rate(container_cpu_usage_seconds_total{service="checkout"}[1m])');
    assert.deepEqual(plan.localSteps, ['register(5m, 1h)']);
    assert.equal(plan.diagnostics.length, 0);
  });

  it('emits semantic diagnostic when applying mean() to counter without rate()', async () => {
    const demo = new DemoGrafanaSource();
    const catalog = await demo.listMetricCatalog();
    const ast: Expr = {
      kind: 'AggregateExpr',
      fn: 'mean',
      input: { kind: 'MetricExpr', selector: 'http_requests_total', start: 'now-1h', end: 'now', step: '30s' },
    };
    const plan = planExpression(ast, { catalog, tags: SAMPLE_TAGS });
    assert.ok(plan.diagnostics.some((d) => d.code === 'COUNTER_WITHOUT_RATE'));
  });
});

describe('register-runtime statistics, baselines, detectors, correlation & event-relative', () => {
  it('computes register, baseline, detections, correlations, and event-relative alignment', async () => {
    const demo = new DemoGrafanaSource();
    const latFrame = await demo.queryMetrics({
      expr: 'http_request_duration_seconds{service="checkout"}',
      start: 'now-1h',
      end: 'now',
      step: '30s',
    });
    const queueFrame = await demo.queryMetrics({
      expr: 'service_queue_depth{service="checkout"}',
      start: 'now-1h',
      end: 'now',
      step: '30s',
    });

    const latSeries = latFrame.series[0];
    const reg = computeStatisticalRegister(latSeries, '1h');
    assert.ok(reg.support >= 100);
    assert.ok(reg.quantiles.p95 >= reg.quantiles.p50);
    assert.ok(reg.dynamics.autocorrelation.length > 0);

    const bl = computeBaseline(latSeries, { seasonal: 'daily' });
    assert.equal(bl.points.length, latSeries.samples.length);
    assert.ok(bl.residualScale > 0);

    const dets = runDetector(latSeries, { kind: 'baseline_deviation', sigma: 2.2 });
    assert.ok(dets.length >= 1, 'Expected checkout latency spike to trigger baseline deviation detector');

    const corrs = correlateSeries(latSeries, queueFrame.series, { maxLagMinutes: 10 });
    assert.equal(corrs.length, 1);
    assert.ok(corrs[0].correlation > 0.7, `Expected strong queue-latency correlation, got ${corrs[0].correlation}`);

    const events = await demo.queryEvents({ selector: '#scale-up', start: 'now-2h', end: 'now' });
    const er = computeEventRelative(latSeries, events, { eventTag: '#scale-up', beforeMinutes: 10, afterMinutes: 15 });
    assert.ok(er.series.length > 5);
    assert.equal(er.matchedEvents.length, events.length);

    const wf = seriesFramesToWorldFrame([latFrame], planExpression({ kind: 'MetricExpr', selector: 'http_request_duration_seconds' }, { catalog: await demo.listMetricCatalog(), tags: SAMPLE_TAGS }));
    assert.equal(wf.rows.length, latSeries.samples.length);
  });
});

describe('workspace DAG, TagGraph, SQLite store & MonitorEngine', () => {
  it('builds topological expression DAG and inspects TagGraph hierarchy & neighbors', () => {
    const files: WorkspaceFile[] = [
      {
        path: 'analysis/test.R',
        uri: 'observatory:///analysis/test.R',
        kind: 'analysis',
        updatedAt: new Date().toISOString(),
        content: `
cpu <- metrics("container_cpu_usage_seconds_total") |> rate("1m")
cpu_reg <- cpu |> register("5m")
cpu_warn <- cpu |> anomaly(detector = trend())
`,
      },
    ];
    const dag = buildDependencyGraph(files);
    assert.equal(dag.nodes.length, 3);
    assert.equal(dag.topologicalOrder[0], 'cpu');
    assert.ok(dag.edges.some((e) => e.from === 'cpu' && e.to === 'cpu_reg'));

    const tg = new TagGraph(SAMPLE_TAGS);
    assert.equal(tg.getAncestors('#capacity-signal').length, 2);
    assert.ok(tg.getNeighbors('#capacity-signal').length >= 1);
  });

  it('evaluates monitor via SQLite store, emits alert inbox item, and computes TP/FP calibration', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'observatory-test-'));
    const store = new ObservatoryStore(path.join(tmpDir, 'test.sqlite'));
    try {
      const demo = new DemoGrafanaSource();
      const engine = new MonitorEngine(demo, store, () => SAMPLE_TAGS);
      const now = new Date().toISOString();
      store.upsertMonitor({
        id: 'mon-test',
        name: 'Test Checkout Latency',
        rCode: 'metrics("http_request_duration_seconds") |> anomaly()',
        expressionAst: {
          kind: 'FilterExpr',
          predicates: [{ field: 'service', op: '=', value: 'checkout' }],
          input: { kind: 'MetricExpr', selector: 'http_request_duration_seconds', start: 'now-1h', end: 'now', step: '30s' },
        },
        detector: { kind: 'baseline_deviation', sigma: 2.2 },
        cadenceSeconds: 60,
        lookback: 'now-1h',
        enabled: true,
        alertPolicy: { minSeverity: 0.5, debounceMinutes: 5, route: 'inbox' },
        tags: ['#latency'],
        lastState: 'never_run',
        createdAt: now,
        updatedAt: now,
      });

      const res = await engine.evaluateMonitor('mon-test');
      assert.equal(res.run.status, 'alerting');
      assert.ok(res.detections.length >= 1);
      assert.ok(res.alertsEmitted.length >= 1);

      // Annotate first detection as TP and verify monitor calibration precision
      store.setDetectionFeedback(res.detections[0].id, 'true_positive');
      const summary = engine.summarizeMonitor('mon-test');
      assert.equal(summary.truePositives, 1);
      assert.equal(summary.precision, 1);
    } finally {
      store.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('Phase 1: isomorphic crypto & capability-driven query planner', () => {
  it('computes pure-TS SHA-256 identical to Node crypto and generates valid UUIDs', () => {
    const samples = ['', 'observatory', 'metrics("#inflation & #us") |> correlate(yield_curve)', 'a'.repeat(1000)];
    for (const s of samples) {
      const expected = nodeCrypto.createHash('sha256').update(s).digest('hex');
      assert.equal(sha256Hex(s), expected);
    }
    assert.match(randomId(), /^[0-9a-f-]{36}$/i);
  });

  it('keeps filter and rate local when source capabilities do not support pushdown', () => {
    const ast: Expr = {
      kind: 'RateExpr',
      window: '5m',
      input: {
        kind: 'FilterExpr',
        predicates: [{ field: 'country', op: '=', value: 'USA' }],
        input: { kind: 'MetricExpr', selector: 'us_cpi_yoy' },
      },
    };
    const plan = planExpression(ast, {
      catalog: [],
      tags: [],
      capabilities: DEFAULT_LOCAL_CAPABILITIES,
    });
    assert.equal(plan.mode, 'local');
    assert.ok(plan.localSteps.some((s) => s.includes('where(country = USA)')));
    assert.ok(plan.localSteps.some((s) => s.includes('rate(5m)')));
    assert.equal(plan.pushedQueries[0].promql, 'us_cpi_yoy');
  });

  it('resolves compound #tag intersections and emits semantic honesty diagnostics for GDELT & markets', () => {
    const datasets: CatalogDataset[] = [
      {
        id: 'gdelt_ukraine_tone',
        provider: 'GDELT',
        adapter: 'gdelt',
        dataset: 'doc-v2',
        title: 'Ukraine Media Attention & Tone',
        description: 'GDELT DOC 2.0 tone timeline',
        tags: ['#geopolitics', '#ukraine', '#tone'],
        dimensions: ['country'],
        unit: 'tone',
        frequency: 'daily',
        geography: 'UKR',
        timeSemantics: 'event-time',
        sourceUrl: 'https://api.gdeltproject.org',
        updatedAt: '2026-11-29T00:00:00Z',
      },
      {
        id: 'kalshi_us_recession',
        provider: 'Kalshi',
        adapter: 'kalshi',
        dataset: 'economics',
        title: 'US Recession Probability',
        description: 'Prediction market contract',
        tags: ['#geopolitics', '#ukraine', '#confidence'],
        dimensions: ['market'],
        unit: 'probability',
        frequency: 'hourly',
        geography: 'USA',
        timeSemantics: 'market-observation-time',
        sourceUrl: 'https://api.elections.kalshi.com',
        updatedAt: '2026-11-29T00:00:00Z',
      },
    ];

    const plan = planExpression(
      { kind: 'MetricExpr', selector: '#geopolitics & #ukraine' },
      { catalog: [], tags: [], datasets, capabilities: DEFAULT_LOCAL_CAPABILITIES },
    );

    assert.equal(plan.mode, 'http');
    assert.deepEqual(plan.resolvedDatasets, ['gdelt_ukraine_tone', 'kalshi_us_recession']);
    assert.ok(plan.diagnostics.some((d) => d.code === 'GDELT_COVERAGE_NOT_FREQUENCY'));
    assert.ok(plan.diagnostics.some((d) => d.code === 'GDELT_TONE_NOT_SENTIMENT'));
    assert.ok(plan.diagnostics.some((d) => d.code === 'MARKET_PRICE_NOT_TRUE_PROB'));
    assert.ok(plan.diagnostics.some((d) => d.code === 'MIXED_FREQUENCY_JOIN'));
  });
});

describe('Phase 3: @observatory/sources public adapters, synthetic worlds & uploads', () => {
  it('normalizes DBnomics JSON observations via mocked fetch', async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          series: {
            docs: [
              {
                provider_code: 'BLS',
                dataset_code: 'cu',
                series_code: 'CUSR0000SA0',
                period: ['2026-01', '2026-02', '2026-03'],
                value: [310.2, 311.1, 312.4],
              },
            ],
          },
        }),
        { status: 200 },
      );

    const src = new DbnomicsSource(CURATED_CATALOG_DATASETS, { fetchImpl: mockFetch });
    const frame = await src.query({ selector: 'us_cpi_all_items' });
    assert.equal(frame.series.length, 1);
    assert.equal(frame.series[0].samples.length, 3);
    assert.equal(frame.series[0].samples[2].value, 312.4);
    assert.equal(frame.series[0].scope.provider, 'BLS');
  });

  it('queries OWID via Parquet hook when provided and parses GDELT/Polymarket fixtures', async () => {
    const owid = new OwidSource(CURATED_CATALOG_DATASETS, {
      parquetQueryFn: async () => ({
        columns: ['country', 'year', 'Annual CO₂ emissions (per capita)'],
        rows: [
          { country: 'World', year: 2022, 'Annual CO₂ emissions (per capita)': 4.65 },
          { country: 'World', year: 2023, 'Annual CO₂ emissions (per capita)': 4.71 },
        ],
      }),
    });
    assert.equal(owid.capabilities().supportsParquetRange, true);

    const gdeltFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          timeline: [{ data: [{ date: '20261120T000000Z', value: 142 }, { date: '20261121T000000Z', value: 198 }] }],
        }),
        { status: 200 },
      );
    const gdelt = new GdeltSource(CURATED_CATALOG_DATASETS, { fetchImpl: gdeltFetch });
    const gFrame = await gdelt.query({ selector: 'gdelt_inflation_attention' });
    assert.equal(gFrame.series[0].samples.length, 2);
    assert.equal(gFrame.series[0].samples[1].value, 198);

    const polyFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify([
          {
            id: 'm1',
            question: 'US recession 2027?',
            outcomePrices: '["0.34","0.66"]',
            bestBid: 0.33,
            bestAsk: 0.35,
            volumeNum: 2500000,
            liquidityNum: 400000,
            slug: 'us-recession-2027',
          },
        ]),
        { status: 200 },
      );
    const poly = new PolymarketSource(CURATED_CATALOG_DATASETS, { fetchImpl: polyFetch });
    const forecasts = await poly.forecasts();
    assert.equal(forecasts.length, 1);
    assert.equal(forecasts[0].probability, 0.34);
    assert.equal(forecasts[0].spread, 0.02);
  });

  it('generates offline Simpson paradox cohorts and ingests uploaded CSV via SourceRegistry', async () => {
    const syn = new SyntheticWorldsSource(CURATED_CATALOG_DATASETS);
    const frame = await syn.query({ selector: 'syn_simpsons_latency' });
    assert.equal(frame.series.length, 3);
    assert.ok(frame.series.some((s) => s.scope.service === 'enterprise'));

    const upload = new UserUploadSource();
    const meta = upload.ingestText({
      title: 'Custom Inflation CSV',
      filename: 'custom.csv',
      text: 'date,value\n2026-01,2.8\n2026-02,3.1\n2026-03,3.3\n',
      tags: ['#inflation'],
    });
    const uFrame = await upload.query({ selector: meta.id });
    assert.equal(uFrame.series[0].samples.length, 3);
    assert.equal(uFrame.series[0].samples[2].value, 3.3);

    const registry = new SourceRegistry();
    const pulseDatasets = await registry.listDatasets({ worldId: 'us-economic-pulse' });
    assert.ok(pulseDatasets.length >= 4);
  });

  it('expands configurable metric sets, supports multi-series DBnomics/OWID queries, and custom catalog entries', async () => {
    const registry = new SourceRegistry();
    const initialSets = registry.getMetricSets();
    assert.ok(initialSets.length >= 6);

    // Multi-country World Bank GDP dataset should expand to multiple series
    const wbFrame = await registry.queryDataset({ selector: 'wb_gdp_growth_multi' });
    assert.ok(wbFrame && wbFrame.series.length === 5);

    // Reconfigure global-macro countries to 2 countries & add a custom DBnomics entry
    registry.updateCatalogConfig({
      sets: {
        'global-macro': { enabled: true, config: { countries: ['USA', 'DEU'] } },
      },
      customEntries: [
        {
          id: 'custom_euro_hicp',
          title: 'Euro Area HICP',
          adapter: 'dbnomics',
          provider: 'Eurostat',
          dataset: 'prc_hicp_manr',
          series: 'M.RCH_A.CP00.EA',
          unit: 'percent',
          frequency: 'monthly',
          tags: ['#inflation', '#custom'],
        },
      ],
    });

    const updatedWbFrame = await registry.queryDataset({ selector: 'wb_gdp_growth_multi' });
    assert.ok(updatedWbFrame && updatedWbFrame.series.length === 2);
    const customDs = registry.findDataset('custom_euro_hicp');
    assert.ok(customDs && customDs.title === 'Euro Area HICP');
  });
});
