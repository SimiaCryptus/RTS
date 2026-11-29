import React, { useEffect, useState } from 'react';
import { Bell, CheckCircle2, Play, Plus, ShieldAlert, ThumbsDown, ThumbsUp, Trash2 } from 'lucide-react';
import type { AlertInboxItem, DetectorSpec, Event, Expr, MetricCatalogEntry } from '@observatory/shared';
import { api, type MonitorDetailResponse, type MonitorWithSummary } from '../lib/api';
import { TimeSeriesChart } from '../components/TimeSeriesChart';

interface MonitorsViewProps {
  metrics: MetricCatalogEntry[];
  events: Event[];
  createPreset?: { name: string; selector: string; service?: string; rCode: string } | null;
  onPresetConsumed?: () => void;
  onInboxChanged?: () => void;
}

export const MonitorsView: React.FC<MonitorsViewProps> = ({
  metrics,
  events,
  createPreset,
  onPresetConsumed,
  onInboxChanged,
}) => {
  const [subTab, setSubTab] = useState<'monitors' | 'inbox'>('monitors');
  const [monitors, setMonitors] = useState<MonitorWithSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [detail, setDetail] = useState<MonitorDetailResponse | null>(null);
  const [inbox, setInbox] = useState<AlertInboxItem[]>([]);
  const [runningId, setRunningId] = useState<string | null>(null);

  // Create Monitor Modal state
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('New Statistical Monitor');
  const [newSelector, setNewSelector] = useState('http_request_duration_seconds');
  const [newService, setNewService] = useState('checkout');
  const [newDetectorKind, setNewDetectorKind] = useState<'baseline_deviation' | 'robust_zscore' | 'quantile_exceedance' | 'trend_and_quantile'>('baseline_deviation');
  const [newParam, setNewParam] = useState(2.5);
  const [newRCode, setNewRCode] = useState('');

  const loadAll = async () => {
    const [mRes, aRes] = await Promise.all([api.listMonitors(), api.listAlertInbox()]);
    setMonitors(mRes.monitors);
    setInbox(aRes.alerts);
    if (!selectedId && mRes.monitors[0]) {
      setSelectedId(mRes.monitors[0].id);
    }
  };

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    void api.getMonitorDetail(selectedId).then(setDetail);
  }, [selectedId]);

  useEffect(() => {
    if (createPreset) {
      setNewName(createPreset.name);
      setNewSelector(createPreset.selector);
      setNewService(createPreset.service || 'checkout');
      setNewRCode(createPreset.rCode);
      setShowCreate(true);
      onPresetConsumed?.();
    }
  }, [createPreset, onPresetConsumed]);

  const handleRunMonitor = async (id: string) => {
    setRunningId(id);
    try {
      await api.runMonitor(id);
      await loadAll();
      if (selectedId === id) {
        const d = await api.getMonitorDetail(id);
        setDetail(d);
      }
      onInboxChanged?.();
    } finally {
      setRunningId(null);
    }
  };

  const handleFeedback = async (eventId: string, feedback: 'true_positive' | 'false_positive') => {
    await api.setDetectionFeedback(eventId, feedback);
    if (selectedId) {
      const d = await api.getMonitorDetail(selectedId);
      setDetail(d);
    }
    await loadAll();
  };

  const handleAck = async (id: string) => {
    await api.acknowledgeAlert(id);
    await loadAll();
    onInboxChanged?.();
  };

  const handleDelete = async (id: string) => {
    await api.deleteMonitor(id);
    setSelectedId('');
    setDetail(null);
    await loadAll();
  };

  const handleCreate = async () => {
    let ast: Expr = { kind: 'MetricExpr', selector: newSelector, start: 'now-1h', end: 'now', step: '30s' };
    if (newService && newService !== 'all') {
      ast = {
        kind: 'FilterExpr',
        input: ast,
        predicates: [{ field: 'service', op: '=', value: newService }],
      };
    }
    const metricObj = metrics.find((m) => m.name === newSelector);
    if (metricObj?.metricType === 'counter') {
      ast = { kind: 'RateExpr', input: ast, window: '1m' };
    }

    const detector: DetectorSpec =
      newDetectorKind === 'baseline_deviation'
        ? { kind: 'baseline_deviation', sigma: newParam }
        : newDetectorKind === 'robust_zscore'
          ? { kind: 'robust_zscore', threshold: newParam }
          : newDetectorKind === 'quantile_exceedance'
            ? { kind: 'quantile_exceedance', q: Math.min(0.99, Math.max(0.5, newParam)) }
            : {
                kind: 'and',
                detectors: [
                  { kind: 'trend', minSlope: 0 },
                  { kind: 'quantile_exceedance', q: 0.9 },
                ],
              };

    const rCode =
      newRCode.trim() ||
      `metrics("${newSelector}") |>${newService !== 'all' ? `\n  where(service == "${newService}") |>` : ''}\n  since("1h") |>\n  anomaly(detector = ${newDetectorKind}(${newParam})) |>\n  monitor(name = "${newName}", cadence = "60s")`;

    const res = await api.createMonitor({
      name: newName,
      rCode,
      expressionAst: ast,
      detector,
      cadenceSeconds: 60,
      lookback: 'now-1h',
      tags: metricObj?.tags ?? ['#monitor'],
      alertPolicy: { minSeverity: 0.65, debounceMinutes: 10, route: 'inbox' },
    });
    setShowCreate(false);
    setSelectedId(res.monitor.id);
    await loadAll();
    const d = await api.getMonitorDetail(res.monitor.id);
    setDetail(d);
    onInboxChanged?.();
  };

  const unackedCount = inbox.filter((a) => !a.acknowledged).length;

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }}>
      {api.runtimeMode === 'browser' && (
        <div
          style={{
            padding: '6px 14px',
            fontSize: 11,
            color: 'var(--text-secondary)',
            background: 'rgba(56, 189, 248, 0.08)',
            borderBottom: '1px solid var(--border-subtle)',
          }}
        >
          <strong>Browser PWA Monitor Mode:</strong> Monitors execute foreground / on-demand in your browser tab (no background server daemon). Calibration history is stored locally in IndexedDB.
        </div>
      )}
      <div className="tabs" style={{ justifyContent: 'space-between', alignItems: 'center', paddingRight: 12 }}>
        <div style={{ display: 'flex', gap: 4 }}>
          <button className={`tab ${subTab === 'monitors' ? 'active' : ''}`} onClick={() => setSubTab('monitors')}>
            <ShieldAlert size={13} /> Scheduled Monitors ({monitors.length})
          </button>
          <button className={`tab ${subTab === 'inbox' ? 'active' : ''}`} onClick={() => setSubTab('inbox')}>
            <Bell size={13} /> Local Alert Inbox {unackedCount > 0 ? `(${unackedCount} unread)` : ''}
          </button>
        </div>
        <button className="btn sm primary" onClick={() => setShowCreate(true)}>
          <Plus size={12} /> New Monitor
        </button>
      </div>

      {subTab === 'monitors' ? (
        <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '290px minmax(0, 1fr)', minHeight: 0, overflow: 'hidden' }}>
          {/* Monitor List */}
          <div className="pane" style={{ background: 'var(--bg-surface)', padding: 10, gap: 6, overflow: 'auto' }}>
            {monitors.map((m) => (
              <div
                key={m.id}
                className={`list-item ${selectedId === m.id ? 'active' : ''}`}
                onClick={() => setSelectedId(m.id)}
                style={{ padding: 10, gap: 6 }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontWeight: 600, fontSize: 12.5 }}>{m.name}</span>
                  <span
                    className={`pill ${m.lastState === 'alerting' ? 'alert' : m.lastState === 'ok' ? 'ok' : 'warn'}`}
                  >
                    {m.lastState}
                  </span>
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  Every {m.cadenceSeconds}s · {m.summary.activations}/{m.summary.totalRuns} activations
                </div>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                  {m.tags.slice(0, 3).map((t) => (
                    <span key={t} className="tag-chip">
                      {t}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Monitor Detail Workbench */}
          <div style={{ flex: 1, overflow: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
            {!detail ? (
              <div style={{ color: 'var(--text-muted)' }}>Select a monitor to inspect calibration, baseline, and detections.</div>
            ) : (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <h2 style={{ margin: 0, fontSize: 17 }}>{detail.monitor.name}</h2>
                      <span
                        className={`pill ${detail.monitor.lastState === 'alerting' ? 'alert' : detail.monitor.lastState === 'ok' ? 'ok' : 'warn'}`}
                      >
                        {detail.monitor.lastState}
                      </span>
                    </div>
                    <div style={{ color: 'var(--text-secondary)', fontSize: 12, marginTop: 3 }}>
                      {detail.monitor.description} · Policy: severity ≥ {detail.monitor.alertPolicy.minSeverity}, debounce{' '}
                      {detail.monitor.alertPolicy.debounceMinutes}m, route={detail.monitor.alertPolicy.route}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      className="btn primary"
                      onClick={() => void handleRunMonitor(detail.monitor.id)}
                      disabled={runningId === detail.monitor.id}
                    >
                      <Play size={13} /> {runningId === detail.monitor.id ? 'Evaluating...' : 'Run Now'}
                    </button>
                    <button className="btn danger" onClick={() => void handleDelete(detail.monitor.id)}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                {/* Monitor Self-Statistics & Calibration (Section 48) */}
                <div className="card">
                  <div className="card-header">
                    <span className="card-title">Monitor Calibration &amp; Self-Register (summary(monitor))</span>
                    <span className="pill cyan">
                      Precision:{' '}
                      {detail.summary.precision !== null ? `${(detail.summary.precision * 100).toFixed(0)}%` : 'Unlabeled'}
                    </span>
                  </div>
                  <div className="card-body">
                    <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(5, minmax(0, 1fr))' }}>
                      <div className="stat-box">
                        <div className="stat-label">Runs</div>
                        <div className="stat-val">{detail.summary.totalRuns}</div>
                      </div>
                      <div className="stat-box">
                        <div className="stat-label">Activation Rate</div>
                        <div className="stat-val">{(detail.summary.activationRate * 100).toFixed(0)}%</div>
                      </div>
                      <div className="stat-box">
                        <div className="stat-label">Mean Severity</div>
                        <div className="stat-val">{(detail.summary.meanSeverity * 100).toFixed(0)}%</div>
                      </div>
                      <div className="stat-box">
                        <div className="stat-label">TP / FP Labels</div>
                        <div className="stat-val">
                          {detail.summary.truePositives} / {detail.summary.falsePositives}
                        </div>
                      </div>
                      <div className="stat-box">
                        <div className="stat-label">Eval Latency</div>
                        <div className="stat-val">{detail.summary.meanDurationMs}ms</div>
                      </div>
                    </div>
                    <div style={{ marginTop: 10, fontSize: 12, color: 'var(--accent-cyan)' }}>
                      {detail.summary.calibrationNote}
                    </div>
                  </div>
                </div>

                {/* Live Telemetry + Baseline + Detection Overlays */}
                <div className="card">
                  <div className="card-header">
                    <span className="card-title">Live Telemetry vs Baseline &amp; Detections</span>
                    <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      {detail.plan.pushedQueries[0]?.promql}
                    </span>
                  </div>
                  <div className="card-body">
                    <TimeSeriesChart
                      series={detail.series}
                      baselines={detail.baselines}
                      detections={detail.detections}
                      events={events}
                      height={220}
                    />
                  </div>
                </div>

                {/* Detections with True/False Positive Annotation */}
                <div className="card">
                  <div className="card-header">
                    <span className="card-title">
                      Detection Events ({detail.detections.length}) — Annotate for Calibration
                    </span>
                  </div>
                  <div className="card-body" style={{ padding: 0 }}>
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Start</th>
                          <th>Summary</th>
                          <th>Score</th>
                          <th>Severity</th>
                          <th>Feedback</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detail.detections.length === 0 ? (
                          <tr>
                            <td colSpan={5} style={{ color: 'var(--text-muted)', textAlign: 'center', padding: 14 }}>
                              No detections recorded for this monitor yet.
                            </td>
                          </tr>
                        ) : (
                          detail.detections.slice(0, 15).map((ev) => (
                            <tr key={ev.id}>
                              <td className="mono">{new Date(ev.start).toLocaleTimeString()}</td>
                              <td>{ev.summary}</td>
                              <td className="mono">{ev.score}</td>
                              <td className="mono">{(ev.severity * 100).toFixed(0)}%</td>
                              <td>
                                <div style={{ display: 'flex', gap: 5 }}>
                                  <button
                                    className={`btn sm ${ev.feedback === 'true_positive' ? 'emerald' : ''}`}
                                    onClick={() => void handleFeedback(ev.id, 'true_positive')}
                                    title="Mark True Positive"
                                  >
                                    <ThumbsUp size={11} /> TP
                                  </button>
                                  <button
                                    className={`btn sm ${ev.feedback === 'false_positive' ? 'danger' : ''}`}
                                    onClick={() => void handleFeedback(ev.id, 'false_positive')}
                                    title="Mark False Positive"
                                  >
                                    <ThumbsDown size={11} /> FP
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Source R Expression */}
                <div className="card">
                  <div className="card-header">
                    <span className="card-title">Authoritative Source R</span>
                  </div>
                  <div className="card-body">
                    <pre className="code-block">{detail.monitor.rCode}</pre>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      ) : (
        /* Local Alert Inbox (Section 20) */
        <div style={{ flex: 1, overflow: 'auto', padding: 16 }}>
          <div className="card">
            <div className="card-header">
              <span className="card-title">Local Alert Inbox (detection ≠ notification)</span>
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                Emitted only when detector severity &amp; debounce policy are satisfied
              </span>
            </div>
            <div className="card-body" style={{ padding: 0 }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Monitor</th>
                    <th>Message</th>
                    <th>Severity</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {inbox.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ color: 'var(--text-muted)', textAlign: 'center', padding: 20 }}>
                        Alert inbox is clear.
                      </td>
                    </tr>
                  ) : (
                    inbox.map((a) => (
                      <tr key={a.id}>
                        <td className="mono">{new Date(a.createdAt).toLocaleTimeString()}</td>
                        <td style={{ fontWeight: 600 }}>{a.monitorName}</td>
                        <td>{a.message}</td>
                        <td className="mono">{(a.severity * 100).toFixed(0)}%</td>
                        <td>
                          <span className={`pill ${a.acknowledged ? 'ok' : 'alert'}`}>
                            {a.acknowledged ? 'acknowledged' : 'active'}
                          </span>
                        </td>
                        <td>
                          {!a.acknowledged && (
                            <button className="btn sm emerald" onClick={() => void handleAck(a.id)}>
                              <CheckCircle2 size={12} /> Acknowledge
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Create Monitor Modal */}
      {showCreate && (
        <div className="modal-backdrop" onClick={() => setShowCreate(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="card-header">
              <span className="card-title">Create Persistent Statistical Monitor</span>
            </div>
            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <label style={{ fontSize: 11, color: 'var(--text-secondary)' }}>Monitor Name</label>
              <input type="text" value={newName} onChange={(e) => setNewName(e.target.value)} />

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
                    Metric or #Tag
                  </label>
                  <select value={newSelector} onChange={(e) => setNewSelector(e.target.value)} style={{ width: '100%' }}>
                    {metrics.map((m) => (
                      <option key={m.name} value={m.name}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
                    Service Scope
                  </label>
                  <select value={newService} onChange={(e) => setNewService(e.target.value)} style={{ width: '100%' }}>
                    <option value="checkout">checkout</option>
                    <option value="payments">payments</option>
                    <option value="inventory">inventory</option>
                    <option value="api-gateway">api-gateway</option>
                    <option value="all">all</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr', gap: 10 }}>
                <div>
                  <label style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
                    Detector Strategy
                  </label>
                  <select
                    value={newDetectorKind}
                    onChange={(e) => setNewDetectorKind(e.target.value as typeof newDetectorKind)}
                    style={{ width: '100%' }}
                  >
                    <option value="baseline_deviation">Baseline Deviation (σ)</option>
                    <option value="robust_zscore">Robust MAD Z-Score</option>
                    <option value="quantile_exceedance">Quantile Exceedance (q)</option>
                    <option value="trend_and_quantile">Composed: trend() &amp; quantile(.90)</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
                    Threshold / Sigma
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={newParam}
                    onChange={(e) => setNewParam(Number(e.target.value))}
                    style={{ width: '100%' }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
                <button className="btn" onClick={() => setShowCreate(false)}>
                  Cancel
                </button>
                <button className="btn primary" onClick={() => void handleCreate()}>
                  Create &amp; Run Monitor
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
