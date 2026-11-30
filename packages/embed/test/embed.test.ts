import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BUNDLED_R_PACKAGE,
  DEFAULT_PROXY_BASE_URL,
  createEmbedRuntime,
  parseEmbedQueryParams,
  rewriteProxyUrl,
} from '../src/index.js';

describe('@observatory/embed', () => {
  it('bundles the Observatory R package source cleanly', () => {
    assert.ok(BUNDLED_R_PACKAGE.length > 10_000, 'bundled R package should be non-trivial');
    assert.ok(BUNDLED_R_PACKAGE.includes('new_world_frame'), 'contains world_frame helpers');
    assert.ok(BUNDLED_R_PACKAGE.includes('measurements'), 'contains world_sources helpers');
    assert.ok(BUNDLED_R_PACKAGE.includes('baseline'), 'contains statistics helpers');
  });

  it('executes demo telemetry plans completely offline with zero storage APIs', async () => {
    const runtime = createEmbedRuntime({ allowNetwork: false });
    const res = await runtime.executePlan({
      ast: { kind: 'MetricExpr', selector: 'http_request_duration_seconds' },
      start: 'now-1h',
      end: 'now',
      includeBaseline: true,
      includeDetections: true,
    });

    assert.ok(res.worldFrame.rows.length > 0, 'returns demo metric rows');
    assert.ok(res.registers.length > 0, 'computes statistical registers');
    assert.ok(res.baselines.length > 0, 'computes baselines');
  });

  it('executes synthetic world datasets offline and rejects register_metric() when allowNetwork is false', async () => {
    const runtime = createEmbedRuntime({ allowNetwork: false });
    const res = await runtime.executePlan({
      ast: { kind: 'MetricExpr', selector: 'simpson_cohort_conversion' },
      start: 'now-90d',
      end: 'now',
    });
    assert.ok(res.worldFrame.rows.length > 0, 'returns synthetic world rows');

    await assert.rejects(
      () =>
        runtime.registerMetricByUrl({
          id: 'test_metric',
          url: 'https://example.com/data.csv',
        }),
      /network access/i,
    );
  });

  it('allows register_metric() by default in createEmbedRuntime()', async () => {
    const runtime = createEmbedRuntime();
    const res = await runtime.registerMetricByUrl({
      id: 'owid_life_exp_custom',
      url: 'https://ourworldindata.org/grapher/life-expectancy',
    });
    assert.equal(res.status, 'registered');
    assert.equal(res.dataset.id, 'owid_life_exp_custom');
  });

  it('rewrites non-CORS public API URLs through the RTS CORS proxy', () => {
    assert.equal(
      rewriteProxyUrl('https://query1.finance.yahoo.com/v8/finance/chart/SPY?range=1y&interval=1d', DEFAULT_PROXY_BASE_URL),
      'https://rts.cognotik.com/proxy/yahoo/v8/finance/chart/SPY?range=1y&interval=1d',
    );
    assert.equal(
      rewriteProxyUrl('https://api.gdeltproject.org/api/v2/doc/doc?query=oil', DEFAULT_PROXY_BASE_URL),
      'https://rts.cognotik.com/proxy/gdelt/api/v2/doc/doc?query=oil',
    );
    assert.equal(
      rewriteProxyUrl('https://ourworldindata.org/grapher/life-expectancy.csv', DEFAULT_PROXY_BASE_URL),
      'https://ourworldindata.org/grapher/life-expectancy.csv',
    );
  });

  it('parses standalone embed query parameters cleanly', () => {
    const cfg = parseEmbedQueryParams(
      '?code=mean(1:10)&title=Demo&mode=manual&theme=dark&showCode=true&editable=false&window=now-1y',
    );
    assert.equal(cfg.code, 'mean(1:10)');
    assert.equal(cfg.title, 'Demo');
    assert.equal(cfg.mode, 'manual');
    assert.equal(cfg.theme, 'dark');
    assert.equal(cfg.showCode, true);
    assert.equal(cfg.editable, false);
    assert.equal(cfg.start, 'now-1y');
    assert.equal(cfg.allowNetwork, undefined);
  });
});
