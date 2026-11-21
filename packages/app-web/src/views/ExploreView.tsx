import React, { useEffect, useState } from 'react';
import { Activity, AlertTriangle, GitBranch, Play, Search, Sparkles, Tag as TagIcon } from 'lucide-react';
import type {
  BaselineResult,
  CorrelationMatch,
  DetectionEvent,
  Event,
  Expr,
  MetricCatalogEntry,
  QueryPlan,
  StatisticalRegister,
  Tag,
  WorldFrame,
} from '@observatory/shared';
import { api } from '../lib/api';
import { webrBridge, type REvalResult } from '../lib/webr-bridge';
import { TimeSeriesChart, type BrushSelection } from '../components/TimeSeriesChart';
import { DataframeGrid } from '../components/DataframeGrid';

interface ExploreViewProps {
  timeRange: string;
  metrics: MetricCatalogEntry[];
  tags: Tag[];
  events: Event[];
  onPromoteMonitor: (preset: { name: string; selector: string; service?: string; rCode: string }) => void;
  onOpenInWorkspace: (rCode: string) => void;
}

export const ExploreView: React.FC<ExploreViewProps> = ({
  timeRange,
  metrics,
  tags,
  events,
  onPromoteMonitor,
  onOpenInWorkspace,
}) => {
  const [filterText, setFilterText] = useState('');
  const [selectedSelector, setSelectedSelector] = useState<string>('http_request_duration_seconds');
  const [selectedService, setSelectedService] = useState<string>('checkout');
  const [applyRate, setApplyRate] = useState<boolean>(false);
  const [showBaseline, setShowBaseline] = useState<boolean>(true);
  const [showAnomalies, setShowAnomalies] = useState<boolean>(true);
  const [showEvents, setShowEvents] = useState<boolean>(true);
  const [customRange, setCustomRange] = useState<{ start: string; end: string } | null>(null);

  const [loading, setLoading] = useState(false);
  const [plan, setPlan] = useState<QueryPlan | null>(null);
  const [worldFrame, setWorldFrame] = useState<WorldFrame | null>(null);
  const [registers, setRegisters] = useState<StatisticalRegister[]>([]);
  const [baselines, setBaselines] = useState<BaselineResult[]>([]);
  const [detections, setDetections] = useState<DetectionEvent[]>([]);
  const [correlations, setCorrelations] = useState<CorrelationMatch[]>([]);
  const [corrLoading, setCorrLoading] = useState(false);

  const [bottomTab, setBottomTab] = useState<'r-console' | 'dataframe' | 'plan' | 'webr-plot'>('r-console');
  const [rSnippet, setRSnippet] = useState('');
  const [rRunning, setRRunning] = useState(false);
  const [rResult, setRResult] = useState<REvalResult | null>(null);

  const activeMetricObj = metrics.find((m) => m.name === selectedSelector);

  // Sync generated R snippet whenever selector/service/range changes
  useEffect(() => {
    const lines = [`x <- metrics("${selectedSelector}")`];
    if (selectedService && selectedService !== 'all') {
      lines.push(`  where(service == "${selectedService}")`);
    }
    if (applyRate || activeMetricObj?.metricType === 'counter') {
      lines.push(`  rate("1m")`);
    }
    lines.push(`  since("${timeRange.replace('now-', '')}")`);
    const piped = lines.join(' |>\n');
    setRSnippet(`${piped}\n\nsummary(x)\nplot(baseline(x))`);
  }, [selectedSelector, selectedService, applyRate, activeMetricObj?.metricType, timeRange]);

  // Auto-run pushdown query on selection/range change
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      setLoading(true);
      try {
        const start = customRange?.start || timeRange;
        const end = customRange?.end || 'now';
        let ast: Expr = {
          kind: 'MetricExpr',
          selector: selectedSelector,
          start,
          end,
          step: '30s',
        };
        if (selectedService && selectedService !== 'all') {
          ast = {
            kind: 'FilterExpr',
            input: ast,
            predicates: [{ field: 'service', op: '=', value: selectedService }],
          };
        }
        if (applyRate || activeMetricObj?.metricType === 'counter') {
          ast = { kind: 'RateExpr', input: ast, window: '1m' };
        }
        const res = await api.executePlan({
          ast,
          start,
          end,
          includeBaseline: true,
          includeDetections: true,
        });
        if (!cancelled) {
          setPlan(res.plan);
          setWorldFrame(res.worldFrame);
          setRegisters(res.registers);
          setBaselines(res.baselines);
          setDetections(res.detections);
        }
      } catch (err) {
        console.error('Explore query error:', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [selectedSelector, selectedService, applyRate, timeRange, customRange, activeMetricObj?.metricType]);

  const handleFindCorrelated = async (interval?: BrushSelection) => {
    const targetMetric = activeMetricObj?.name || worldFrame?.series?.[0]?.name || 'http_request_duration_seconds';
    setCorrLoading(true);
    try {
      const res = await api.correlate({
        targetMetric,
        service: selectedService !== 'all' ? selectedService : 'checkout',
        start: interval ? new Date(interval.startMs).toISOString() : customRange?.start || timeRange,
        end: interval ? new Date(interval.endMs).toISOString() : customRange?.end || 'now',
        maxLagMinutes: 15,
      });
      setCorrelations(res.matches);
    } finally {
      setCorrLoading(false);
    }
  };

  const handleRunR = async () => {
    setRRunning(true);
    try {
      const res = await webrBridge.evaluate(rSnippet, {
        start: customRange?.start || timeRange,
        end: customRange?.end || 'now',
      });
      setRResult(res);
      if (res.plots.length > 0) setBottomTab('webr-plot');
    } finally {
      setRRunning(false);
    }
  };

  const handleBrushAction = (action: 'zoom' | 'correlate' | 'monitor', interval: BrushSelection) => {
    if (action === 'zoom') {
      setCustomRange({
        start: new Date(interval.startMs).toISOString(),
        end: new Date(interval.endMs).toISOString(),
      });
    } else if (action === 'correlate') {
      void handleFindCorrelated(interval);
    } else if (action === 'monitor') {
      onPromoteMonitor({
        name: `${selectedSelector} (${selectedService}) Anomaly`,
        selector: selectedSelector,
        service: selectedService !== 'all' ? selectedService : undefined,
        rCode: rSnippet,
      });
    }
  };

  const filteredMetrics = metrics.filter(
    (m) =>
      m.name.toLowerCase().includes(filterText.toLowerCase()) ||
      m.tags.some((t) => t.toLowerCase().includes(filterText.toLowerCase())),
  );
  const filteredTags = tags.filter(
    (t) =>
      t.id.toLowerCase().includes(filterText.toLowerCase()) ||
      t.description.toLowerCase().includes(filterText.toLowerCase()),
  );

  const primaryReg = registers[0];
  const services = ['checkout', 'payments', 'inventory', 'api-gateway', 'auth', 'all'];

  return (
    <div className="explore-grid">
      {/* Left: Metric & Semantic Tag Browser */}
      <div className="pane">
        <div className="pane-header">
          <span>Telemetry Browser</span>
          <span className="mono" style={{ fontSize: 10, color: 'var(--text-muted)' }}>
            {metrics.length} metrics
          </span>
        </div>
        <div style={{ padding: 8, borderBottom: '1px solid var(--border-subtle)' }}>
          <div style={{ position: 'relative' }}>
            <Search
              size={13}
              style={{ position: 'absolute', left: 9, top: 8, color: 'var(--text-muted)', pointerEvents: 'none' }}
            />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Filter metrics or #tags..."
              style={{ width: '100%', paddingLeft: 28 }}
            />
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 8 }}>
            {services.map((svc) => (
              <button
                key={svc}
                className={`btn sm ${selectedService === svc ? 'primary' : ''}`}
                onClick={() => setSelectedService(svc)}
              >
                {svc}
              </button>
            ))}
          </div>
        </div>

        <div style={{ flex: 1, overflow: 'auto', padding: 8, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)', marginBottom: 4, paddingLeft: 4 }}>
              Metrics
            </div>
            {filteredMetrics.map((m) => (
              <div
                key={m.name}
                className={`list-item ${selectedSelector === m.name ? 'active' : ''}`}
                onClick={() => {
                  setSelectedSelector(m.name);
                  setApplyRate(m.metricType === 'counter');
                  setCustomRange(null);
                }}
              >
                <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-primary)', wordBreak: 'break-all' }}>
                  {m.name}
                </div>
                <div style={{ display: 'flex', gap: 5, alignItems: 'center', fontSize: 10, color: 'var(--text-muted)' }}>
                  <span>{m.metricType}</span>
                  <span>·</span>
                  <span>{m.unit}</span>
                </div>
              </div>
            ))}
          </div>

          <div>
            <div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)', marginBottom: 4, paddingLeft: 4 }}>
              Semantic Tags
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, paddingLeft: 2 }}>
              {filteredTags.map((t) => (
                <button
                  key={t.id}
                  className="tag-chip"
                  style={
                    selectedSelector === t.id
                      ? { background: 'rgba(56,189,248,0.2)', borderColor: 'var(--accent-cyan)', color: 'var(--accent-cyan)' }
                      : undefined
                  }
                  onClick={() => {
                    setSelectedSelector(t.id);
                    setCustomRange(null);
                  }}
                  title={t.description}
                >
                  {t.id}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Center: Interactive Chart + Bottom R Workbench */}
      <div className="pane" style={{ background: 'var(--bg-root)' }}>
        <div className="pane-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Activity size={14} color="var(--accent-cyan)" />
            <span className="mono" style={{ color: 'var(--text-primary)' }}>
              {selectedSelector}
            </span>
            {selectedService !== 'all' && <span className="pill cyan">service={selectedService}</span>}
            {customRange && (
              <button className="btn sm" onClick={() => setCustomRange(null)}>
                Reset Zoom
              </button>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, color: 'var(--text-secondary)', cursor: 'pointer' }}>
              <input type="checkbox" checked={applyRate} onChange={(e) => setApplyRate(e.target.checked)} />
              rate(1m)
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, color: 'var(--text-secondary)', cursor: 'pointer' }}>
              <input type="checkbox" checked={showBaseline} onChange={(e) => setShowBaseline(e.target.checked)} />
              Baseline
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, color: 'var(--text-secondary)', cursor: 'pointer' }}>
              <input type="checkbox" checked={showAnomalies} onChange={(e) => setShowAnomalies(e.target.checked)} />
              Anomalies
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, color: 'var(--text-secondary)', cursor: 'pointer' }}>
              <input type="checkbox" checked={showEvents} onChange={(e) => setShowEvents(e.target.checked)} />
              Events
            </label>
            <button
              className="btn sm emerald"
              onClick={() =>
                onPromoteMonitor({
                  name: `${selectedSelector} (${selectedService})`,
                  selector: selectedSelector,
                  service: selectedService !== 'all' ? selectedService : undefined,
                  rCode: rSnippet,
                })
              }
            >
              Create Monitor
            </button>
          </div>
        </div>

        {/* Chart Area */}
        <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--border-subtle)', background: 'var(--bg-surface)' }}>
          {loading ? (
            <div style={{ height: 260, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>
              Planning &amp; querying Grafana telemetry...
            </div>
          ) : (
            <TimeSeriesChart
              series={worldFrame?.series ?? []}
              baselines={baselines}
              detections={detections}
              events={events}
              height={260}
              yLabel={activeMetricObj?.unit}
              showBaseline={showBaseline}
              showAnomalies={showAnomalies}
              showEvents={showEvents}
              onBrushAction={handleBrushAction}
            />
          )}
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
            Tip: Click and drag across any spike on the chart to analyze the interval, correlate signals, or create a monitor.
          </div>
        </div>

        {/* Bottom Tabs */}
        <div className="tabs">
          <button className={`tab ${bottomTab === 'r-console' ? 'active' : ''}`} onClick={() => setBottomTab('r-console')}>
            R Expression Console
          </button>
          <button className={`tab ${bottomTab === 'dataframe' ? 'active' : ''}`} onClick={() => setBottomTab('dataframe')}>
            WorldFrame ({worldFrame?.rows.length ?? 0})
          </button>
          <button className={`tab ${bottomTab === 'plan' ? 'active' : ''}`} onClick={() => setBottomTab('plan')}>
            Pushdown Plan &amp; PromQL
          </button>
          <button className={`tab ${bottomTab === 'webr-plot' ? 'active' : ''}`} onClick={() => setBottomTab('webr-plot')}>
            webR Plot {rResult?.plots.length ? `(${rResult.plots.length})` : ''}
          </button>
        </div>

        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 12 }}>
          {bottomTab === 'r-console' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                  Author legal R using the <code className="mono">observatory</code> package (runs locally in browser webR)
                </span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button className="btn sm" onClick={() => onOpenInWorkspace(rSnippet)}>
                    Open in Workspace
                  </button>
                  <button className="btn sm primary" onClick={handleRunR} disabled={rRunning}>
                    <Play size={12} /> {rRunning ? 'Running in webR...' : 'Run in webR'}
                  </button>
                </div>
              </div>
              <textarea
                className="mono"
                rows={6}
                value={rSnippet}
                onChange={(e) => setRSnippet(e.target.value)}
                style={{ width: '100%', resize: 'vertical', lineHeight: 1.5 }}
              />
              {rResult && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    Evaluated in webR ({rResult.durationMs}ms)
                  </div>
                  {rResult.error && (
                    <pre className="code-block" style={{ color: 'var(--accent-rose)', borderColor: 'rgba(251,113,133,0.4)' }}>
                      {rResult.error}
                    </pre>
                  )}
                  {rResult.stdout && <pre className="code-block">{rResult.stdout}</pre>}
                </div>
              )}
            </div>
          )}

          {bottomTab === 'dataframe' && (
            <DataframeGrid
              columns={worldFrame?.schema.map((s) => s.name) ?? []}
              rows={worldFrame?.rows ?? []}
              tags={worldFrame?.tags}
              semanticType={worldFrame?.semanticType}
            />
          )}

          {bottomTab === 'plan' && plan && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <div className="stat-label" style={{ marginBottom: 4 }}>
                  Grafana Pushdown Queries ({plan.mode.toUpperCase()})
                </div>
                {plan.pushedQueries.map((q, idx) => (
                  <pre key={idx} className="code-block" style={{ marginBottom: 6 }}>
                    {q.promql}
                    {'\n'}# datasource={q.datasource || 'default'} range=[{q.start} → {q.end}] step={q.step}
                  </pre>
                ))}
              </div>
              <div className="stat-grid">
                <div className="stat-box">
                  <div className="stat-label">Cache Key (SHA-256)</div>
                  <div className="stat-val" style={{ fontSize: 12 }}>
                    {plan.cacheKey}
                  </div>
                </div>
                <div className="stat-box">
                  <div className="stat-label">Local webR Steps</div>
                  <div className="stat-val" style={{ fontSize: 12 }}>
                    {plan.localSteps.length > 0 ? plan.localSteps.join(' |> ') : 'Direct WorldFrame'}
                  </div>
                </div>
              </div>
              {worldFrame && (
                <div>
                  <div className="stat-label" style={{ marginBottom: 4 }}>
                    Provenance Record
                  </div>
                  <pre className="code-block">{JSON.stringify(worldFrame.source, null, 2)}</pre>
                </div>
              )}
            </div>
          )}

          {bottomTab === 'webr-plot' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {rResult?.plots.length ? (
                rResult.plots.map((src, i) => (
                  <img
                    key={i}
                    src={src}
                    alt={`webR plot ${i + 1}`}
                    style={{ maxWidth: '100%', borderRadius: 6, border: '1px solid var(--border-subtle)' }}
                  />
                ))
              ) : (
                <div style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                  Click <strong>Run in webR</strong> to render native R graphics via <code className="mono">webr::canvas()</code>.
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Right: Statistical Register, Semantic Diagnostics, Correlations & Events */}
      <div className="pane" style={{ background: 'var(--bg-surface)' }}>
        <div className="pane-header">
          <span>Statistical Inspector</span>
          {primaryReg && <span className="pill ok">n={primaryReg.support}</span>}
        </div>
        <div style={{ flex: 1, overflow: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Semantic Diagnostics (Section 46) */}
          {plan && plan.diagnostics.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {plan.diagnostics.map((d, i) => (
                <div
                  key={i}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 6,
                    background: d.severity === 'warning' ? 'rgba(251,191,36,0.1)' : 'rgba(56,189,248,0.08)',
                    border: `1px solid ${d.severity === 'warning' ? 'rgba(251,191,36,0.35)' : 'rgba(56,189,248,0.3)'}`,
                    fontSize: 11.5,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 600, color: d.severity === 'warning' ? 'var(--accent-amber)' : 'var(--accent-cyan)' }}>
                    <AlertTriangle size={12} /> {d.code}
                  </div>
                  <div style={{ color: 'var(--text-primary)', marginTop: 3 }}>{d.message}</div>
                  {d.suggestion && <div style={{ color: 'var(--text-secondary)', marginTop: 3 }}>{d.suggestion}</div>}
                </div>
              ))}
            </div>
          )}

          {/* Register Moments & Quantiles */}
          {primaryReg && (
            <>
              <div>
                <div className="stat-label" style={{ marginBottom: 6 }}>
                  Register Moments · {primaryReg.tag}
                </div>
                <div className="stat-grid">
                  <div className="stat-box">
                    <div className="stat-label">Mean</div>
                    <div className="stat-val">{primaryReg.moments.mean.toFixed(4)}</div>
                  </div>
                  <div className="stat-box">
                    <div className="stat-label">Std Dev</div>
                    <div className="stat-val">{primaryReg.moments.sd.toFixed(4)}</div>
                  </div>
                  <div className="stat-box">
                    <div className="stat-label">Median (p50)</div>
                    <div className="stat-val">{primaryReg.quantiles.p50.toFixed(4)}</div>
                  </div>
                  <div className="stat-box">
                    <div className="stat-label">Tail (p95 / p99)</div>
                    <div className="stat-val" style={{ fontSize: 12 }}>
                      {primaryReg.quantiles.p95.toFixed(3)} / {primaryReg.quantiles.p99.toFixed(3)}
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <div className="stat-label" style={{ marginBottom: 6 }}>
                  Dynamics &amp; Autocorrelation
                </div>
                <div className="stat-grid">
                  <div className="stat-box">
                    <div className="stat-label">Slope (/min)</div>
                    <div
                      className="stat-val"
                      style={{ color: primaryReg.dynamics.slope > 0 ? 'var(--accent-amber)' : 'var(--accent-emerald)' }}
                    >
                      {primaryReg.dynamics.slope > 0 ? '+' : ''}
                      {primaryReg.dynamics.slope.toFixed(5)}
                    </div>
                  </div>
                  <div className="stat-box">
                    <div className="stat-label">Volatility</div>
                    <div className="stat-val">{primaryReg.dynamics.volatility.toFixed(4)}</div>
                  </div>
                  <div className="stat-box">
                    <div className="stat-label">Skewness</div>
                    <div className="stat-val">{primaryReg.moments.skewness.toFixed(2)}</div>
                  </div>
                  <div className="stat-box">
                    <div className="stat-label">ACF Lag 1</div>
                    <div className="stat-val">{primaryReg.dynamics.autocorrelation[0]?.toFixed(3) ?? '—'}</div>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Semantic Tags */}
          {worldFrame && worldFrame.tags.length > 0 && (
            <div>
              <div className="stat-label" style={{ marginBottom: 6, display: 'flex', alignItems: 'center', gap: 5 }}>
                <TagIcon size={11} /> Semantic Tags
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                {worldFrame.tags.map((t) => (
                  <button key={t} className="tag-chip" onClick={() => setSelectedSelector(t)}>
                    {t}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Lagged Correlation Discovery (Section 24) */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <span className="stat-label" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <GitBranch size={11} /> Lagged Correlations
              </span>
              <button className="btn sm" onClick={() => void handleFindCorrelated()} disabled={corrLoading}>
                <Sparkles size={11} /> {corrLoading ? 'Scanning...' : 'Find Correlated'}
              </button>
            </div>
            {correlations.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {correlations.slice(0, 6).map((c) => (
                  <div
                    key={c.seriesId}
                    className="stat-box"
                    style={{ cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
                    onClick={() => setSelectedSelector(c.metric)}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div className="mono" style={{ fontSize: 11, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {c.metric}
                      </div>
                      <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                        lag {c.bestLagMinutes > 0 ? `+${c.bestLagMinutes}` : c.bestLagMinutes}m · n={c.support}
                      </div>
                    </div>
                    <span
                      className="mono"
                      style={{
                        fontWeight: 600,
                        fontSize: 12,
                        color: Math.abs(c.correlation) > 0.7 ? 'var(--accent-cyan)' : 'var(--text-secondary)',
                      }}
                    >
                      r={c.correlation.toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                Click <strong>Find Correlated</strong> to scan cross-lagged relationships (not labeled causal).
              </div>
            )}
          </div>

          {/* Detected Anomalies in current window */}
          <div>
            <div className="stat-label" style={{ marginBottom: 6 }}>
              Active Detections ({detections.length})
            </div>
            {detections.length === 0 ? (
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>No baseline deviations exceeding 2.4σ in window.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {detections.slice(0, 4).map((d) => (
                  <div
                    key={d.id}
                    style={{
                      padding: '7px 9px',
                      borderRadius: 6,
                      background: 'rgba(251, 113, 133, 0.08)',
                      border: '1px solid rgba(251, 113, 133, 0.3)',
                      fontSize: 11,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600, color: 'var(--accent-rose)' }}>
                      <span>Score {d.score}</span>
                      <span>Sev {(d.severity * 100).toFixed(0)}%</span>
                    </div>
                    <div style={{ color: 'var(--text-primary)', marginTop: 2 }}>{d.summary}</div>
                    <div className="mono" style={{ color: 'var(--text-muted)', fontSize: 10, marginTop: 2 }}>
                      {new Date(d.start).toLocaleTimeString()} → {d.end ? new Date(d.end).toLocaleTimeString() : 'ongoing'}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
