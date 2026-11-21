import React, { useEffect, useState } from 'react';
import { FileCode2, FolderTree, GitFork, Play, Plus, Save } from 'lucide-react';
import type { DependencyGraph, Event, ExpressionNodeMeta, MetricCatalogEntry, Tag, WorkspaceFile } from '@observatory/shared';
import { api } from '../lib/api';
import { webrBridge, type REvalResult } from '../lib/webr-bridge';
import { MonacoREditor } from '../components/MonacoREditor';
import { TimeSeriesChart } from '../components/TimeSeriesChart';
import { DataframeGrid } from '../components/DataframeGrid';
import { DagView } from '../components/DagView';

interface WorkspaceViewProps {
  timeRange: string;
  tags: Tag[];
  metrics: MetricCatalogEntry[];
  events: Event[];
  initialFilePath?: string;
  injectedSnippet?: string | null;
  onSnippetConsumed?: () => void;
  onPromoteMonitor: (preset: { name: string; selector: string; rCode: string }) => void;
}

export const WorkspaceView: React.FC<WorkspaceViewProps> = ({
  timeRange,
  tags,
  metrics,
  events,
  initialFilePath,
  injectedSnippet,
  onSnippetConsumed,
  onPromoteMonitor,
}) => {
  const [files, setFiles] = useState<WorkspaceFile[]>([]);
  const [dag, setDag] = useState<DependencyGraph>({ nodes: [], edges: [], topologicalOrder: [] });
  const [activePath, setActivePath] = useState<string>(initialFilePath || 'analysis/checkout-latency.R');
  const [editorContent, setEditorContent] = useState<string>('');
  const [dirty, setDirty] = useState(false);
  const [jumpLine, setJumpLine] = useState<number | undefined>(undefined);
  const [centerMode, setCenterMode] = useState<'editor' | 'dag'>('editor');

  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<REvalResult | null>(null);
  const [resultTab, setResultTab] = useState<'chart' | 'plot' | 'dataframe' | 'console' | 'registers' | 'provenance'>('chart');

  const [newFileModal, setNewFileModal] = useState(false);
  const [newFileName, setNewFileName] = useState('analysis/custom-investigation.R');

  const loadWorkspace = async () => {
    const [filesRes, dagRes] = await Promise.all([api.listWorkspaceFiles(), api.getDag()]);
    setFiles(filesRes.files);
    setDag(dagRes.dag);
    const target =
      filesRes.files.find((f) => f.path === activePath) ??
      filesRes.files.find((f) => f.path.endsWith('.R')) ??
      filesRes.files[0];
    if (target) {
      setActivePath(target.path);
      setEditorContent(target.content);
      setDirty(false);
    }
  };

  useEffect(() => {
    void loadWorkspace();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (initialFilePath && files.some((f) => f.path === initialFilePath)) {
      const f = files.find((item) => item.path === initialFilePath)!;
      setActivePath(f.path);
      setEditorContent(f.content);
      setDirty(false);
    }
  }, [initialFilePath, files]);

  useEffect(() => {
    if (injectedSnippet) {
      const targetPath = 'analysis/explore-scratch.R';
      const content = `# Exported from Observatory Explore\n${injectedSnippet}\n`;
      void api.saveWorkspaceFile(targetPath, content).then(({ file, dag: nextDag }) => {
        setFiles((prev) => {
          const exists = prev.some((f) => f.path === file.path);
          return exists ? prev.map((f) => (f.path === file.path ? file : f)) : [...prev, file];
        });
        setDag(nextDag);
        setActivePath(file.path);
        setEditorContent(file.content);
        setDirty(false);
        onSnippetConsumed?.();
      });
    }
  }, [injectedSnippet, onSnippetConsumed]);

  const handleSelectFile = (f: WorkspaceFile) => {
    setActivePath(f.path);
    setEditorContent(f.content);
    setDirty(false);
    setJumpLine(undefined);
    setCenterMode('editor');
  };

  const handleSave = async () => {
    if (!activePath) return;
    const { file, dag: nextDag } = await api.saveWorkspaceFile(activePath, editorContent);
    setFiles((prev) => prev.map((f) => (f.path === file.path ? file : f)));
    setDag(nextDag);
    setDirty(false);
  };

  const handleRunCode = async (code: string) => {
    setRunning(true);
    try {
      const res = await webrBridge.evaluate(code, { start: timeRange, end: 'now' });
      setResult(res);
      if (res.error) setResultTab('console');
      else if (res.plots.length > 0 && res.worldFrames.length === 0) setResultTab('plot');
      else if (res.worldFrames.length > 0) setResultTab('chart');
      else setResultTab('console');
    } finally {
      setRunning(false);
    }
  };

  const handleCreateFile = async () => {
    const clean = newFileName.trim();
    if (!clean) return;
    const starter = `# ${clean}\n\nsignal <- metrics("#latency") |>\n  where(service == "checkout") |>\n  since("1h")\n\nsummary(signal)\nplot(baseline(signal))\n`;
    const { file, dag: nextDag } = await api.saveWorkspaceFile(clean, starter);
    setFiles((prev) => [...prev.filter((f) => f.path !== file.path), file].sort((a, b) => a.path.localeCompare(b.path)));
    setDag(nextDag);
    setActivePath(file.path);
    setEditorContent(file.content);
    setDirty(false);
    setNewFileModal(false);
  };

  const handleJumpDagNode = (node: ExpressionNodeMeta) => {
    const target = files.find((f) => f.path === node.filePath);
    if (target) {
      setActivePath(target.path);
      setEditorContent(target.content);
      setDirty(false);
      setJumpLine(node.line);
      setCenterMode('editor');
    }
  };

  const grouped = files.reduce<Record<string, WorkspaceFile[]>>((acc, f) => {
    const dir = f.path.split('/')[0] || 'root';
    acc[dir] = acc[dir] || [];
    acc[dir].push(f);
    return acc;
  }, {});

  const activeFileObj = files.find((f) => f.path === activePath);
  const lang = activePath.endsWith('.yaml') || activePath.endsWith('.yml') ? 'yaml' : 'r';

  return (
    <div className="workspace-grid">
      {/* Left: Git-Friendly Workspace File Tree */}
      <div className="pane">
        <div className="pane-header">
          <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <FolderTree size={13} /> observatory/
          </span>
          <button className="btn sm" onClick={() => setNewFileModal(true)} title="New R analysis file">
            <Plus size={12} /> New
          </button>
        </div>

        <div style={{ flex: 1, overflow: 'auto', padding: 8, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {Object.entries(grouped).map(([dir, items]) => (
            <div key={dir}>
              <div
                style={{
                  fontSize: 10,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  color: 'var(--text-muted)',
                  marginBottom: 4,
                  paddingLeft: 6,
                }}
              >
                {dir}/
              </div>
              {items.map((f) => (
                <div
                  key={f.path}
                  className={`list-item ${activePath === f.path ? 'active' : ''}`}
                  onClick={() => handleSelectFile(f)}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 6, padding: '5px 8px' }}
                >
                  <FileCode2 size={13} color={f.path.endsWith('.R') ? 'var(--accent-cyan)' : 'var(--accent-violet)'} />
                  <span className="mono" style={{ fontSize: 11.5, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {f.path.split('/').slice(1).join('/')}
                  </span>
                </div>
              ))}
            </div>
          ))}
        </div>

        {/* Expression DAG mini-summary */}
        <div style={{ padding: 10, borderTop: '1px solid var(--border-subtle)', background: 'var(--bg-surface)', fontSize: 11 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
            <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>Dependency DAG</span>
            <span className="mono" style={{ color: 'var(--accent-cyan)' }}>
              {dag.nodes.length} exprs
            </span>
          </div>
          <button
            className={`btn sm ${centerMode === 'dag' ? 'primary' : ''}`}
            style={{ width: '100%', justifyContent: 'center' }}
            onClick={() => setCenterMode(centerMode === 'dag' ? 'editor' : 'dag')}
          >
            <GitFork size={12} /> {centerMode === 'dag' ? 'Back to Monaco Editor' : 'Inspect Expression DAG'}
          </button>
        </div>
      </div>

      {/* Center: Monaco Editor or Expression DAG */}
      <div className="pane">
        <div className="pane-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {activeFileObj?.uri || `observatory:///${activePath}`}
            </span>
            {dirty && <span className="pill warn">unsaved</span>}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button className="btn sm" onClick={() => void handleSave()} disabled={!dirty}>
              <Save size={12} /> Save
            </button>
            {lang === 'r' && (
              <>
                <button
                  className="btn sm primary"
                  onClick={() => void handleRunCode(editorContent)}
                  disabled={running}
                >
                  <Play size={12} /> {running ? 'Evaluating...' : 'Run File'}
                </button>
                <button
                  className="btn sm emerald"
                  onClick={() =>
                    onPromoteMonitor({
                      name: activePath.split('/').pop()?.replace('.R', '') || 'Workspace Monitor',
                      selector: result?.plans[0]?.resolvedMetrics[0] || 'http_request_duration_seconds',
                      rCode: editorContent,
                    })
                  }
                >
                  Promote Monitor
                </button>
              </>
            )}
          </div>
        </div>

        <div style={{ flex: 1, minHeight: 0, position: 'relative' }}>
          {centerMode === 'dag' ? (
            <DagView dag={dag} onSelectNode={handleJumpDagNode} />
          ) : (
            <MonacoREditor
              uri={`observatory:///${activePath}`}
              value={editorContent}
              language={lang}
              tags={tags}
              metrics={metrics}
              jumpToLine={jumpLine}
              onChange={(val) => {
                setEditorContent(val);
                setDirty(true);
              }}
              onRunSelection={(code) => void handleRunCode(code)}
              onSave={() => void handleSave()}
            />
          )}
        </div>

        <div
          style={{
            height: 26,
            padding: '0 12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderTop: '1px solid var(--border-subtle)',
            background: 'var(--bg-surface)',
            fontSize: 11,
            color: 'var(--text-muted)',
          }}
        >
          <span>
            <code className="mono">Ctrl+Enter</code> Run expression · <code className="mono">Shift+Enter</code> Run &amp; step ·{' '}
            <code className="mono">Ctrl+S</code> Save · Hover <code className="mono">#tags</code> for TagGraph docs
          </span>
          {result && <span className="mono">Last run: {result.durationMs}ms</span>}
        </div>
      </div>

      {/* Right: Output Deck */}
      <div className="pane" style={{ background: 'var(--bg-surface)' }}>
        <div className="tabs">
          <button className={`tab ${resultTab === 'chart' ? 'active' : ''}`} onClick={() => setResultTab('chart')}>
            Chart
          </button>
          <button className={`tab ${resultTab === 'plot' ? 'active' : ''}`} onClick={() => setResultTab('plot')}>
            webR Plot {result?.plots.length ? `(${result.plots.length})` : ''}
          </button>
          <button className={`tab ${resultTab === 'dataframe' ? 'active' : ''}`} onClick={() => setResultTab('dataframe')}>
            Dataframe
          </button>
          <button className={`tab ${resultTab === 'console' ? 'active' : ''}`} onClick={() => setResultTab('console')}>
            Console
          </button>
          <button className={`tab ${resultTab === 'registers' ? 'active' : ''}`} onClick={() => setResultTab('registers')}>
            Registers
          </button>
          <button className={`tab ${resultTab === 'provenance' ? 'active' : ''}`} onClick={() => setResultTab('provenance')}>
            Plan
          </button>
        </div>

        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 12 }}>
          {!result ? (
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>
              <p style={{ marginBottom: 12 }}>
                Press <code className="mono">Ctrl+Enter</code> or click <strong>Run File</strong> to execute this R analysis
                in browser <strong>webR</strong> with automatic Grafana PromQL pushdown.
              </p>
              <button className="btn primary" onClick={() => void handleRunCode(editorContent)} disabled={running}>
                <Play size={13} /> Run {activePath.split('/').pop()}
              </button>
            </div>
          ) : (
            <>
              {resultTab === 'chart' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {result.worldFrames.length > 0 ? (
                    <TimeSeriesChart
                      series={result.worldFrames.flatMap((wf) => wf.series ?? [])}
                      baselines={result.baselines}
                      detections={result.detections}
                      events={events}
                      height={300}
                    />
                  ) : (
                    <div style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                      No timeseries WorldFrame materialized in this run. Check Console or webR Plot tabs.
                    </div>
                  )}
                </div>
              )}

              {resultTab === 'plot' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {result.plots.length > 0 ? (
                    result.plots.map((src, i) => (
                      <img
                        key={i}
                        src={src}
                        alt={`R plot ${i + 1}`}
                        style={{ width: '100%', borderRadius: 6, border: '1px solid var(--border-subtle)' }}
                      />
                    ))
                  ) : (
                    <div style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                      No R graphics emitted. Call <code className="mono">plot(x)</code>, <code className="mono">hist(x$value)</code>, or{' '}
                      <code className="mono">acf(x$value)</code> to render via <code className="mono">webr::canvas()</code>.
                    </div>
                  )}
                </div>
              )}

              {resultTab === 'dataframe' && (
                <DataframeGrid
                  columns={result.dataframe?.columns ?? result.worldFrames[0]?.schema.map((s) => s.name) ?? []}
                  rows={result.dataframe?.rows ?? result.worldFrames[0]?.rows ?? []}
                  tags={result.dataframe?.tags ?? result.worldFrames[0]?.tags}
                  semanticType={result.dataframe?.semanticType ?? result.worldFrames[0]?.semanticType}
                />
              )}

              {resultTab === 'console' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {result.error && (
                    <pre className="code-block" style={{ color: 'var(--accent-rose)', borderColor: 'rgba(251,113,133,0.4)' }}>
                      Error: {result.error}
                    </pre>
                  )}
                  {result.stderr && (
                    <pre className="code-block" style={{ color: 'var(--accent-amber)' }}>
                      {result.stderr}
                    </pre>
                  )}
                  <pre className="code-block">{result.stdout || '(No console output)'}</pre>
                </div>
              )}

              {resultTab === 'registers' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {result.registers.length === 0 ? (
                    <div style={{ color: 'var(--text-muted)', fontSize: 12 }}>No statistical registers compiled in this run.</div>
                  ) : (
                    result.registers.map((r) => (
                      <div key={r.id} className="card" style={{ padding: 10 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                          <span className="mono" style={{ fontWeight: 600 }}>
                            {r.seriesId}
                          </span>
                          <span className="tag-chip">{r.tag}</span>
                        </div>
                        <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
                          <div className="stat-box">
                            <div className="stat-label">Mean / SD</div>
                            <div className="stat-val" style={{ fontSize: 12 }}>
                              {r.moments.mean.toFixed(3)} ± {r.moments.sd.toFixed(3)}
                            </div>
                          </div>
                          <div className="stat-box">
                            <div className="stat-label">p50 / p95 / p99</div>
                            <div className="stat-val" style={{ fontSize: 12 }}>
                              {r.quantiles.p50.toFixed(3)} / {r.quantiles.p95.toFixed(3)} / {r.quantiles.p99.toFixed(3)}
                            </div>
                          </div>
                          <div className="stat-box">
                            <div className="stat-label">Slope / Vol</div>
                            <div className="stat-val" style={{ fontSize: 12 }}>
                              {r.dynamics.slope.toFixed(4)} / {r.dynamics.volatility.toFixed(4)}
                            </div>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {resultTab === 'provenance' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {result.plans.map((p, idx) => (
                    <div key={idx} className="card" style={{ padding: 10 }}>
                      <div style={{ fontWeight: 600, fontSize: 12, marginBottom: 6 }}>
                        Pushdown Plan #{idx + 1} · cache={p.cacheKey}
                      </div>
                      {p.pushedQueries.map((q, j) => (
                        <pre key={j} className="code-block" style={{ marginBottom: 6 }}>
                          {q.promql}
                        </pre>
                      ))}
                      <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                        Local R steps: <code className="mono">{p.localSteps.join(' |> ') || 'none'}</code>
                      </div>
                    </div>
                  ))}
                  {result.worldFrames[0] && (
                    <pre className="code-block">{JSON.stringify(result.worldFrames[0].source, null, 2)}</pre>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* New File Modal */}
      {newFileModal && (
        <div className="modal-backdrop" onClick={() => setNewFileModal(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="card-header">
              <span className="card-title">Create Workspace R File</span>
            </div>
            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <label style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                Relative path (e.g. <code className="mono">analysis/payments-slo.R</code> or{' '}
                <code className="mono">monitor/errors.R</code>)
              </label>
              <input type="text" value={newFileName} onChange={(e) => setNewFileName(e.target.value)} />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                <button className="btn" onClick={() => setNewFileModal(false)}>
                  Cancel
                </button>
                <button className="btn primary" onClick={() => void handleCreateFile()}>
                  Create File
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
