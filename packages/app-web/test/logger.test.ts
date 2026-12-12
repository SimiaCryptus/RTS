import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_HISTORY,
  REDACTED,
  buildDiagnosticsReport,
  clearLogHistory,
  createLogger,
  detectInitialLevel,
  formatError,
  getLogHistory,
  getLogLevel,
  onLogEntry,
  setLogLevel,
  summarizeValue,
} from '../src/logger.ts';

describe('@observatory/app-web structured logger', () => {
  beforeEach(() => {
    clearLogHistory();
    setLogLevel('silent');
  });

  it('records scoped entries in a bounded ring buffer and notifies listeners', () => {
    const received: string[] = [];
    const unsub = onLogEntry((entry) => received.push(`${entry.scope}:${entry.level}:${entry.message}`));
    const log = createLogger('webr');

    log.info('Engine initialized', { channel: 'sab' });
    log.warn('Fallback triggered');
    unsub();
    log.error('After unsubscribe');

    assert.deepEqual(received, ['webr:info:Engine initialized', 'webr:warn:Fallback triggered']);
    const hist = getLogHistory();
    assert.equal(hist.length, 3);
    assert.equal(hist[0].scope, 'webr');
    assert.equal(hist[0].level, 'info');
    assert.deepEqual(hist[0].data, { channel: 'sab' });
  });

  it('enforces the MAX_HISTORY ring buffer bound', () => {
    const log = createLogger('ring');
    for (let i = 0; i < MAX_HISTORY + 25; i++) {
      log.debug(`msg-${i}`);
    }
    const hist = getLogHistory();
    assert.equal(hist.length, MAX_HISTORY);
    assert.equal(hist[0].message, 'msg-25');
    assert.equal(hist[hist.length - 1].message, `msg-${MAX_HISTORY + 24}`);
  });

  it('redacts secrets in keys, strings, and errors and summarizes binaries/deep objects', () => {
    const summary = summarizeValue({
      apiKey: 'sk-1234567890abcdefghij',
      authorization: 'Bearer secret-token-value',
      nested: { password: 'hunter2', safe: 'ok', deeper: { a: 1 } },
      bytes: new Uint8Array(64),
      longText: 'x'.repeat(200),
      inlineHeader: 'Header Bearer abcdef1234567890==',
    }) as Record<string, unknown>;

    assert.equal(summary.apiKey, REDACTED);
    assert.equal(summary.authorization, REDACTED);
    assert.deepEqual(summary.nested, {
      password: REDACTED,
      safe: 'ok',
      deeper: '[Object]',
    });
    assert.equal(summary.bytes, 'Uint8Array(64 bytes)');
    assert.match(String(summary.longText), /… \(200 chars\)$/);
    assert.equal(summary.inlineHeader, `Header ${REDACTED}`);

    const formatted = formatError(new Error('Failed with Bearer topsecret999'));
    assert.equal(formatted.name, 'Error');
    assert.equal(formatted.message, `Failed with ${REDACTED}`);
  });

  it('updates log level and builds a sanitized diagnostics report', () => {
    setLogLevel('warn');
    assert.equal(getLogLevel(), 'warn');
    assert.equal(detectInitialLevel('debug'), 'debug');

    const log = createLogger('sync');
    log.error('Sync failed', { token: 'should-not-leak', status: 503 });

    const json = buildDiagnosticsReport({ view: 'dashboards', api_key: 'top-secret' });
    const parsed = JSON.parse(json) as {
      app: string;
      logLevel: string;
      context: Record<string, unknown>;
      recentLogs: Array<{ scope: string; data?: Record<string, unknown> }>;
    };

    assert.equal(parsed.app, 'Observatory (RTS)');
    assert.equal(parsed.logLevel, 'warn');
    assert.equal(parsed.context.view, 'dashboards');
    assert.equal(parsed.context.api_key, REDACTED);
    assert.equal(parsed.recentLogs.length, 1);
    assert.equal(parsed.recentLogs[0].scope, 'sync');
    assert.equal(parsed.recentLogs[0].data?.token, REDACTED);
  });
});
