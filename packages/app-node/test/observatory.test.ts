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

  it('discovers provider series and previews DBnomics, OWID, and GDELT custom entries before adding', async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes('api.db.nomics.world/v22/providers')) {
        return new Response(
          JSON.stringify({
            providers: {
              docs: [{ code: 'BLS', name: 'Bureau of Labor Statistics', website: 'https://www.bls.gov/' }],
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes('api.db.nomics.world/v22/datasets/BLS')) {
        return new Response(
          JSON.stringify({
            datasets: {
              docs: [{ code: 'cu', name: 'Consumer Price Index', nb_series: 8500 }],
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes('api.db.nomics.world/v22/series/BLS/cu/CUSR0000SA0')) {
        return new Response(
          JSON.stringify({
            series: {
              docs: [
                {
                  provider_code: 'BLS',
                  dataset_code: 'cu',
                  series_code: 'CUSR0000SA0',
                  series_name: 'CPI-U All Items Seasonally Adjusted',
                  period: ['2026-01', '2026-02', '2026-03'],
                  value: [310.2, 311.5, 312.8],
                },
              ],
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes('api.db.nomics.world/v22/series/BLS/cu?')) {
        return new Response(
          JSON.stringify({
            series: {
              num_found: 1,
              docs: [
                {
                  provider_code: 'BLS',
                  dataset_code: 'cu',
                  series_code: 'CUSR0000SA0',
                  series_name: 'CPI-U All Items Seasonally Adjusted',
                  '@frequency': 'monthly',
                },
              ],
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes('ourworldindata.org/grapher/solar-energy-consumption.csv')) {
        return new Response(
          'Entity,Code,Year,Solar Generation (TWh)\nWorld,OWID_WRL,2022,1289\nWorld,OWID_WRL,2023,1631\nChina,CHN,2023,584\n',
          { status: 200 },
        );
      }
      if (url.includes('api.gdeltproject.org') && url.includes('mode=timelinevolraw')) {
        return new Response(
          JSON.stringify({
            timeline: [{ data: [{ date: '20261120T000000Z', value: 120 }, { date: '20261121T000000Z', value: 175 }] }],
          }),
          { status: 200 },
        );
      }
      if (url.includes('api.gdeltproject.org') && url.includes('mode=artlist')) {
        return new Response(
          JSON.stringify({
            articles: [{ title: 'Chip Foundries Expand Capacity', domain: 'reuters.com', seendate: '20261121T000000Z', url: 'https://example.com/a1' }],
          }),
          { status: 200 },
        );
      }
      return new Response('Not Found', { status: 404 });
    };

    const registry = new SourceRegistry({ fetchImpl: mockFetch });

    // DBnomics provider -> dataset -> series discovery
    const provs = await registry.listDbnomicsProviders();
    assert.equal(provs.source, 'live');
    assert.equal(provs.providers[0].code, 'BLS');

    const dsets = await registry.listDbnomicsDatasets('BLS');
    assert.equal(dsets.source, 'live');
    assert.equal(dsets.datasets[0].code, 'cu');

    const seriesList = await registry.listDbnomicsSeries('BLS', 'cu', 'CPI');
    assert.equal(seriesList.source, 'live');
    assert.equal(seriesList.items[0].series, 'CUSR0000SA0');

    // DBnomics live preview
    const dbPreview = await registry.previewCustomEntry({
      id: 'custom_cpi',
      title: 'US CPI',
      adapter: 'dbnomics',
      provider: 'BLS',
      dataset: 'cu',
      series: 'CUSR0000SA0',
      unit: 'index',
      frequency: 'monthly',
      tags: ['#inflation'],
    });
    assert.equal(dbPreview.isLive, true);
    assert.equal(dbPreview.stats.sampleCount, 3);
    assert.equal(dbPreview.stats.latestValue, 312.8);
    assert.equal(dbPreview.officialTitle, 'CPI-U All Items Seasonally Adjusted');

    // OWID live preview with detected entities
    const owidPreview = await registry.previewCustomEntry({
      id: 'custom_solar',
      title: 'Solar Generation',
      adapter: 'owid',
      provider: 'OWID',
      dataset: 'solar-energy-consumption',
      countries: ['World', 'China'],
      unit: 'index',
      frequency: 'annual',
      tags: ['#energy'],
    });
    assert.equal(owidPreview.isLive, true);
    assert.equal(owidPreview.stats.seriesCount, 2);
    assert.deepEqual(owidPreview.availableEntities, ['China', 'World']);

    // GDELT live preview with sample articles
    const gdeltPreview = await registry.previewCustomEntry({
      id: 'custom_chips',
      title: 'Chip Attention',
      adapter: 'gdelt',
      provider: 'GDELT',
      dataset: 'doc-v2',
      series: 'semiconductor OR foundry',
      unit: 'articles',
      frequency: 'daily',
      tags: ['#ai'],
    });
    assert.equal(gdeltPreview.isLive, true);
    assert.equal(gdeltPreview.stats.sampleCount, 2);
    assert.equal(gdeltPreview.sampleArticles?.length, 1);

    // Invalid DBnomics series returns isLive: false with clear error (never silent fake data)
    const badPreview = await registry.previewCustomEntry({
      id: 'custom_missing',
      title: 'Missing',
      adapter: 'dbnomics',
      provider: 'BLS',
      dataset: 'cu',
      series: 'DOES_NOT_EXIST',
      unit: 'index',
      frequency: 'monthly',
      tags: ['#custom'],
    });
    assert.equal(badPreview.isLive, false);
    assert.ok(badPreview.error && badPreview.error.includes('404'));
  });

  it('discovers and previews Stocks (Yahoo Finance) and Confidence Markets (Manifold, Polymarket CLOB, Kalshi)', async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes('query1.finance.yahoo.com/v1/finance/search')) {
        return new Response(
          JSON.stringify({
            quotes: [{ symbol: 'NVDA', longname: 'NVIDIA Corporation', quoteType: 'EQUITY', exchDisp: 'NASDAQ' }],
          }),
          { status: 200 },
        );
      }
      if (url.includes('query1.finance.yahoo.com/v8/finance/chart/NVDA')) {
        return new Response(
          JSON.stringify({
            chart: {
              result: [
                {
                  meta: { symbol: 'NVDA', longName: 'NVIDIA Corporation', currency: 'USD' },
                  timestamp: [1732060800, 1732147200, 1732233600],
                  indicators: { adjclose: [{ adjclose: [141.5, 144.2, 146.8] }] },
                },
              ],
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes('api.manifold.markets/v0/search-markets')) {
        return new Response(
          JSON.stringify([
            {
              id: 'm123',
              slug: 'will-we-get-agi-before-2030',
              question: 'Will we get AGI before 2030?',
              probability: 0.44,
              volume: 52000,
              totalLiquidity: 8400,
              url: 'https://manifold.markets/will-we-get-agi-before-2030',
            },
          ]),
          { status: 200 },
        );
      }
      if (url.includes('api.manifold.markets/v0/slug/will-we-get-agi-before-2030')) {
        return new Response(
          JSON.stringify({
            id: 'm123',
            slug: 'will-we-get-agi-before-2030',
            question: 'Will we get AGI before 2030?',
            probability: 0.44,
            url: 'https://manifold.markets/will-we-get-agi-before-2030',
          }),
          { status: 200 },
        );
      }
      if (url.includes('api.manifold.markets/v0/bets?contractId=m123')) {
        return new Response(
          JSON.stringify([
            { createdTime: 1732060800000, probAfter: 0.41 },
            { createdTime: 1732147200000, probAfter: 0.44 },
          ]),
          { status: 200 },
        );
      }
      if (url.includes('gamma-api.polymarket.com/markets?slug=us-recession-in-2026')) {
        return new Response(
          JSON.stringify([
            {
              id: 'p1',
              slug: 'us-recession-in-2026',
              question: 'US Recession in 2026?',
              clobTokenIds: '["999999999999999999999"]',
              outcomePrices: '["0.28","0.72"]',
            },
          ]),
          { status: 200 },
        );
      }
      if (url.includes('clob.polymarket.com/prices-history')) {
        return new Response(
          JSON.stringify({
            history: [
              { t: 1732060800, p: 0.25 },
              { t: 1732147200, p: 0.28 },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes('api.elections.kalshi.com/trade-api/v2/markets/KXRECESSION-27')) {
        return new Response(
          JSON.stringify({ market: { ticker: 'KXRECESSION-27', title: 'US Recession in 2027?', last_price: 24 } }),
          { status: 200 },
        );
      }
      if (url.includes('api.elections.kalshi.com/trade-api/v2/markets/trades?ticker=KXRECESSION-27')) {
        return new Response(
          JSON.stringify({
            trades: [
              { created_time: '2026-11-20T12:00:00Z', yes_price: 22 },
              { created_time: '2026-11-21T12:00:00Z', yes_price: 24 },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response('Not Found', { status: 404 });
    };

    const registry = new SourceRegistry({ fetchImpl: mockFetch });

    // Built-in equities-stocks metric set should be registered
    const stockSets = registry.getMetricSets().find((s) => s.id === 'equities-stocks');
    assert.ok(stockSets && stockSets.datasets.length >= 6);

    // Stocks search & live preview
    const stkDisc = await registry.discoverSeries({ adapter: 'stocks', query: 'NVDA' });
    assert.equal(stkDisc.source, 'mixed');
    assert.equal(stkDisc.items[0].series, 'NVDA');

    const stkPreview = await registry.previewCustomEntry({
      id: 'custom_nvda',
      title: 'NVIDIA',
      adapter: 'stocks',
      provider: 'Yahoo Finance',
      dataset: 'equities',
      series: 'NVDA',
      unit: 'usd',
      frequency: 'daily',
      tags: ['#equities'],
    });
    assert.equal(stkPreview.isLive, true);
    assert.equal(stkPreview.stats.latestValue, 146.8);

    // Manifold live discovery & preview
    const manDisc = await registry.discoverSeries({ adapter: 'manifold', query: 'AGI' });
    assert.equal(manDisc.source, 'live');
    assert.equal(manDisc.items[0].series, 'will-we-get-agi-before-2030');

    const manPreview = await registry.previewCustomEntry({
      id: 'custom_agi',
      title: 'AGI 2030',
      adapter: 'manifold',
      provider: 'Manifold',
      dataset: 'manifold-markets',
      series: 'will-we-get-agi-before-2030',
      unit: 'probability',
      frequency: 'hourly',
      tags: ['#confidence'],
    });
    assert.equal(manPreview.isLive, true);
    assert.equal(manPreview.stats.latestValue, 0.44);

    // Polymarket CLOB live probability history preview
    const polyPreview = await registry.previewCustomEntry({
      id: 'custom_poly_rec',
      title: 'US Recession',
      adapter: 'polymarket',
      provider: 'Polymarket',
      dataset: 'polymarket',
      series: 'us-recession-in-2026',
      unit: 'probability',
      frequency: 'hourly',
      tags: ['#confidence'],
    });
    assert.equal(polyPreview.isLive, true);
    assert.equal(polyPreview.stats.latestValue, 0.28);

    // Kalshi live trade probability history preview
    const kalshiPreview = await registry.previewCustomEntry({
      id: 'custom_kalshi_rec',
      title: 'Kalshi Recession',
      adapter: 'kalshi',
      provider: 'Kalshi',
      dataset: 'economics',
      series: 'KXRECESSION-27',
      unit: 'probability',
      frequency: 'hourly',
      tags: ['#confidence'],
    });
    assert.equal(kalshiPreview.isLive, true);
    assert.equal(kalshiPreview.stats.latestValue, 0.24);
  });

  it('registers metrics by URL idempotently when identical and errors on URL conflicts or invalid URLs', () => {
    const registry = new SourceRegistry();

    // Built-in metric with identical URL -> unchanged no-op
    const builtIn = registry.findDataset('us_cpi_all_items');
    assert.ok(builtIn);
    const sameRes = registry.registerMetricByUrl({
      id: 'us_cpi_all_items',
      url: builtIn.sourceUrl,
    });
    assert.equal(sameRes.status, 'unchanged');
    assert.equal(sameRes.dataset.id, 'us_cpi_all_items');

    // Built-in metric with different URL -> throws conflict error
    assert.throws(
      () =>
        registry.registerMetricByUrl({
          id: 'us_cpi_all_items',
          url: 'https://api.db.nomics.world/v22/series/BLS/cu/CUSR0000SA0L1E?observations=1&format=json',
        }),
      /already registered with a different URL/,
    );

    // Brand-new metric registered from URL (DBnomics)
    const euroUrl = 'https://api.db.nomics.world/v22/series/Eurostat/prc_hicp_manr/M.RCH_A.CP00.EA?observations=1&format=json';
    const created = registry.registerMetricByUrl({
      id: 'r_euro_hicp',
      url: euroUrl,
      title: 'Euro Area HICP',
      unit: 'percent',
    });
    assert.equal(created.status, 'registered');
    assert.equal(created.dataset.adapter, 'dbnomics');
    assert.equal(created.dataset.provider, 'Eurostat');
    assert.equal(created.dataset.dataset, 'prc_hicp_manr');
    assert.equal(created.dataset.series, 'M.RCH_A.CP00.EA');
    assert.equal(created.dataset.sourceUrl, euroUrl);

    // Re-registering the newly added metric with identical URL -> unchanged no-op
    const repeat = registry.registerMetricByUrl({ id: 'r_euro_hicp', url: euroUrl });
    assert.equal(repeat.status, 'unchanged');

    // Re-registering the newly added metric with a different URL -> throws conflict error
    assert.throws(
      () =>
        registry.registerMetricByUrl({
          id: 'r_euro_hicp',
          url: 'https://api.db.nomics.world/v22/series/Eurostat/prc_hicp_manr/M.RCH_A.CP00.DE?observations=1&format=json',
        }),
      /already registered with a different URL/,
    );

    // Yahoo Finance URL parsing
    const stockUrl = 'https://query1.finance.yahoo.com/v8/finance/chart/MSFT?range=1y&interval=1d';
    const stockRes = registry.registerMetricByUrl({ id: 'r_stock_msft', url: stockUrl });
    assert.equal(stockRes.status, 'registered');
    assert.equal(stockRes.dataset.adapter, 'stocks');
    assert.equal(stockRes.dataset.series, 'MSFT');

    // Unsupported host -> throws error
    assert.throws(
      () => registry.registerMetricByUrl({ id: 'bad_host', url: 'https://example.com/data.json' }),
      /Unsupported metric URL host/,
    );
  });
});
