import React, { useEffect, useRef, useState } from 'react';
import {
  FileCode2,
  FolderTree,
  GitFork,
  Maximize2,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Play,
  Plus,
  Save,
  X,
} from 'lucide-react';
import type { DependencyGraph, Event, ExpressionNodeMeta, MetricCatalogEntry, Tag, WorkspaceFile } from '@observatory/shared';
import { api } from '../lib/api';
import { webrBridge, type REvalResult } from '../lib/webr-bridge';
import { getUrlParam, updateUrlParams, useUrlSearch } from '../lib/url-state';
import { MonacoREditor } from '../components/MonacoREditor';
import { TimeSeriesChart } from '../components/TimeSeriesChart';
import { DataframeGrid } from '../components/DataframeGrid';
import { DagView } from '../components/DagView';
import { Splitter } from '../components/Splitter';
import { TabList } from '../components/TabList';
import { useElementWidth, useLayout } from '../components/LayoutContext';
import { clampThreeColumnSizes, SPLITTER_SIZE, WORKSPACE_BOUNDS, type PaneId } from '../lib/layout';

export interface InjectedWorkspaceDraft {
  id: number;
  code: string;
  suggestedName?: string;
}

type ResultTab = 'chart' | 'plot' | 'dataframe' | 'console' | 'registers' | 'provenance';
const VALID_RESULT_TABS: readonly ResultTab[] = ['chart', 'plot', 'dataframe', 'console', 'registers', 'provenance'];
const UNTITLED_URI = 'observatory:///__untitled__.R';

interface WorkspaceViewProps {
  timeRange: string;
  tags: Tag[];
  metrics: MetricCatalogEntry[];
  events: Event[];
  injectedDraft?: InjectedWorkspaceDraft | null;
  onDraftConsumed?: () => void;
  onPromoteMonitor: (preset: { name: string; selector: string; service?: string; rCode: string }) => void;
}

export const WorkspaceView: React.FC<WorkspaceViewProps> = ({
  timeRange,
  tags,
  metrics,
  events,
  injectedDraft,
  onDraftConsumed,
  onPromoteMonitor,
}) => {
  useUrlSearch();

  const urlFile = getUrlParam('file') ?? '';
  const urlUntitled = getUrlParam('untitled') === '1';
  const centerMode: 'editor' | 'dag' = getUrlParam('mode') === 'dag' ? 'dag' : 'editor';
  const rawOut = getUrlParam('out');
  const resultTab: ResultTab =
    rawOut && (VALID_RESULT_TABS as readonly string[]).includes(rawOut)
      ? (rawOut as ResultTab)
      : 'chart';
  const rawLine = Number(getUrlParam('line'));
  const jumpLine = Number.isFinite(rawLine) && rawLine > 0 ? rawLine : undefined;

  const setCenterMode = (mode: 'editor' | 'dag') =>
    updateUrlParams({ mode: mode === 'editor' ? null : mode }, { push: true });
  const setResultTab = (tab: ResultTab) =>
    updateUrlParams({ out: tab === 'chart' ? null : tab }, { push: false });

  const [files, setFiles] = useState<WorkspaceFile[]>([]);
  const [dag, setDag] = useState<DependencyGraph>({ nodes: [], edges: [], topologicalOrder: [] });

  // In-memory untitled script draft — never persisted until named and explicitly saved
  const [untitledDraft, setUntitledDraft] = useState<{ content: string; suggestedName: string } | null>(() =>
    injectedDraft
      ? {
          content: injectedDraft.code,
          suggestedName: injectedDraft.suggestedName || 'analysis/untitled-analysis.R',
        }
      : null,
  );
  const lastConsumedDraftIdRef = useRef<number | null>(injectedDraft?.id ?? null);

  const isViewingUntitled = Boolean(untitledDraft) && (urlUntitled || !urlFile);
  const activePath = isViewingUntitled ? '' : urlFile;

  const [editorContent, setEditorContent] = useState<string>(() =>
    injectedDraft ? injectedDraft.code : '',
  );
  const [dirty, setDirty] = useState<boolean>(() => Boolean(injectedDraft));

  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<REvalResult | null>(null);

  const [newFileModal, setNewFileModal] = useState(false);
  const [newFileName, setNewFileName] = useState('analysis/custom-investigation.R');

  const [saveAsModal, setSaveAsModal] = useState(false);
  const [saveAsName, setSaveAsName] = useState('analysis/untitled-analysis.R');
  const [saveAsError, setSaveAsError] = useState<string | null>(null);

  const {
    layout,
    isCompact,
    isMobile,
    updateSplitView,
    togglePaneCollapsed,
    togglePaneMaximized,
    commitLayout,
  } = useLayout();
  const wsLayout = layout.workspace;
  const gridRef = useRef<HTMLDivElement | null>(null);
  const gridWidth = useElementWidth(gridRef);
  const leftDragStartRef = useRef<number>(wsLayout.leftWidth);
  const rightDragStartRef = useRef<number>(wsLayout.rightWidth);
  const [mobilePane, setMobilePane] = useState<PaneId>('center');

  const showLeft = !isCompact && !wsLayout.leftCollapsed;
  const showRight = !isCompact && !wsLayout.rightCollapsed;
  const clamped = clampThreeColumnSizes(
    gridWidth,
    wsLayout.leftWidth,
    wsLayout.rightWidth,
    showLeft,
    showRight,
    WORKSPACE_BOUNDS,
  );
  const gridStyle: React.CSSProperties | undefined = !isCompact
    ? {
        gridTemplateColumns: [
          ...(showLeft ? [`${clamped.left}px`, `${SPLITTER_SIZE}px`] : []),
          'minmax(0, 1fr)',
          ...(showRight ? [`${SPLITTER_SIZE}px`, `${clamped.right}px`] : []),
        ].join(' '),
      }
    : undefined;

  // Consume initial injectedDraft on mount
  useEffect(() => {
    if (injectedDraft && lastConsumedDraftIdRef.current === injectedDraft.id) {
      onDraftConsumed?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Handle subsequent injectedDraft updates while WorkspaceView is mounted
  useEffect(() => {
    if (!injectedDraft || injectedDraft.id === lastConsumedDraftIdRef.current) return;
    lastConsumedDraftIdRef.current = injectedDraft.id;
    const suggested = injectedDraft.suggestedName || 'analysis/untitled-analysis.R';
    setUntitledDraft({ content: injectedDraft.code, suggestedName: suggested });
    setEditorContent(injectedDraft.code);
    setDirty(true);
    setResult(null);
    updateUrlParams({ file: null, untitled: '1', mode: null, line: null }, { push: false });
    onDraftConsumed?.();
  }, [injectedDraft, onDraftConsumed]);

  // Load workspace files and DAG on mount
  useEffect(() => {
    let cancelled = false;
    void Promise.all([api.listWorkspaceFiles(), api.getDag()]).then(([filesRes, dagRes]) => {
      if (cancelled) return;
      setFiles(filesRes.files);
      setDag(dagRes.dag);

      // Do not clobber an active untitled draft when files finish loading
      if (getUrlParam('untitled') === '1' && lastConsumedDraftIdRef.current !== null) {
        return;
      }

      const requestedFile = getUrlParam('file');
      const target =
        (requestedFile ? filesRes.files.find((f) => f.path === requestedFile) : undefined) ??
        filesRes.files.find((f) => f.path === 'analysis/us-economic-pulse.R') ??
        filesRes.files.find((f) => f.path.endsWith('.R')) ??
        filesRes.files[0];

      if (target) {
        setEditorContent(target.content);
        setDirty(false);
        if (requestedFile !== target.path) {
          updateUrlParams({ file: target.path, untitled: null }, { push: false });
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Sync editor content when URL `file` or `untitled` changes (e.g. Back/Forward or external file link)
  useEffect(() => {
    if (isViewingUntitled && untitledDraft) {
      setEditorContent(untitledDraft.content);
      setDirty(true);
      return;
    }
    if (!urlFile || files.length === 0) return;
    const match = files.find((f) => f.path === urlFile);
    if (match) {
      setEditorContent(match.content);
      setDirty(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlFile, isViewingUntitled, files]);

  const handleSelectFile = (f: WorkspaceFile) => {
    setEditorContent(f.content);
    setDirty(false);
    updateUrlParams({ file: f.path, untitled: null, line: null, mode: null }, { push: true });
  };

  const handleSelectUntitled = () => {
    if (!untitledDraft) return;
    setEditorContent(untitledDraft.content);
    setDirty(true);
    updateUrlParams({ file: null, untitled: '1', line: null, mode: null }, { push: true });
  };

  const handleDiscardUntitled = () => {
    setUntitledDraft(null);
    lastConsumedDraftIdRef.current = null;
    if (isViewingUntitled) {
      const fallback =
        files.find((f) => f.path === 'analysis/us-economic-pulse.R') ??
        files.find((f) => f.path.endsWith('.R')) ??
        files[0];
      if (fallback) {
        setEditorContent(fallback.content);
        setDirty(false);
        updateUrlParams({ file: fallback.path, untitled: null, line: null }, { push: false });
      } else {
        setEditorContent('');
        setDirty(false);
        updateUrlParams({ file: null, untitled: null, line: null }, { push: false });
      }
    }
  };

  const handleSave = async () => {
    if (isViewingUntitled) {
      setSaveAsName(untitledDraft?.suggestedName || 'analysis/untitled-analysis.R');
      setSaveAsError(null);
      setSaveAsModal(true);
      return;
    }
    if (!activePath) return;
    const { file, dag: nextDag } = await api.saveWorkspaceFile(activePath, editorContent);
    setFiles((prev) => prev.map((f) => (f.path === file.path ? file : f)));
    setDag(nextDag);
    setDirty(false);
  };

  const handleConfirmSaveAs = async () => {
    const clean = saveAsName.trim().replace(/^\/+/, '');
    if (!clean) {
      setSaveAsError('Please enter a file path (e.g. analysis/my-script.R).');
      return;
    }
    const contentToSave = untitledDraft?.content ?? editorContent;
    const { file, dag: nextDag } = await api.saveWorkspaceFile(clean, contentToSave);
    setFiles((prev) =>
      [...prev.filter((f) => f.path !== file.path), file].sort((a, b) => a.path.localeCompare(b.path)),
    );
    setDag(nextDag);
    setUntitledDraft(null);
    lastConsumedDraftIdRef.current = null;
    setEditorContent(file.content);
    setDirty(false);
    setSaveAsModal(false);
    setSaveAsError(null);
    updateUrlParams({ file: file.path, untitled: null, line: null }, { push: true });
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
    const starter = `# ${clean}\n# Uses global time_window (controlled by the top bar Window selector)\n\nsignal <- measurements("us_cpi_all_items", start = time_window) |>\n  collect()\n\nsummary(signal)\nplot(baseline(signal))\n`;
    const { file, dag: nextDag } = await api.saveWorkspaceFile(clean, starter);
    setFiles((prev) => [...prev.filter((f) => f.path !== file.path), file].sort((a, b) => a.path.localeCompare(b.path)));
    setDag(nextDag);
    setEditorContent(file.content);
    setDirty(false);
    setNewFileModal(false);
    updateUrlParams({ file: file.path, untitled: null, line: null, mode: null }, { push: true });
  };

  const handleJumpDagNode = (node: ExpressionNodeMeta) => {
    const target = files.find((f) => f.path === node.filePath);
    if (target) {
      setEditorContent(target.content);
      setDirty(false);
      updateUrlParams(
        { file: target.path, untitled: null, line: node.line, mode: null },
        { push: true },
      );
    }
  };

  const grouped = files.reduce<Record<string, WorkspaceFile[]>>((acc, f) => {
    const dir = f.path.split('/')[0] || 'root';
    acc[dir] = acc[dir] || [];
    acc[dir].push(f);
    return acc;
  }, {});

  const activeFileObj = !isViewingUntitled ? files.find((f) => f.path === activePath) : undefined;
  const lang = !isViewingUntitled && (activePath.endsWith('.yaml') || activePath.endsWith('.yml')) ? 'yaml' : 'r';
  const editorUri = isViewingUntitled ? UNTITLED_URI : `observatory:///${activePath || 'analysis/us-economic-pulse.R'}`;
  const displayLabel = isViewingUntitled
    ? 'untitled.R'
    : activeFileObj?.uri || `observatory:///${activePath}`;
  const runButtonLabel = isViewingUntitled ? 'untitled.R' : activePath.split('/').pop() || 'script.R';

  return (
    <div className="view-shell">
      {isMobile && (
        <TabList<PaneId>
          ariaLabel="Workspace panes"
          idPrefix="workspace-mobile-pane"
          className="tabs mobile-pane-tabs"
          activeId={mobilePane}
          onSelect={setMobilePane}
          items={[
            { id: 'left', label: 'Files', controls: 'workspace-pane-left' },
            { id: 'center', label: centerMode === 'dag' ? 'DAG' : 'Editor', controls: 'workspace-pane-center' },
            { id: 'right', label: 'Output', controls: 'workspace-pane-right' },
          ]}
        />
      )}
      <div
        ref={gridRef}
        className={`workspace-grid ${wsLayout.maximized ? 'has-maximized' : ''}`.trim()}
        style={gridStyle}
      >
      {/* Left: Git-Friendly Workspace File Tree */}
      <section
        id="workspace-pane-left"
        role={isMobile ? 'tabpanel' : 'region'}
        aria-labelledby={isMobile ? 'workspace-mobile-pane-tab-left' : 'workspace-pane-left-title'}
        className={`pane ${!isCompact && wsLayout.leftCollapsed ? 'is-collapsed' : ''} ${!isCompact && wsLayout.maximized === 'left' ? 'is-maximized' : ''} ${isMobile && mobilePane !== 'left' ? 'is-mobile-hidden' : ''}`.trim()}
      >
        <div className="pane-header">
          <span id="workspace-pane-left-title" className="pane-title-text" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <FolderTree size={13} /> observatory/
          </span>
          <div className="pane-tools">
            <button type="button" className="btn sm" onClick={() => setNewFileModal(true)} title="New R analysis file">
              <Plus size={12} /> New
            </button>
            {!isCompact && (
              <>
                <button
                  type="button"
                  className="pane-icon-btn"
                  aria-pressed={wsLayout.maximized === 'left'}
                  aria-label={wsLayout.maximized === 'left' ? 'Restore Workspace File Tree' : 'Maximize Workspace File Tree'}
                  title={wsLayout.maximized === 'left' ? 'Restore pane (Esc)' : 'Maximize pane'}
                  onClick={() => togglePaneMaximized('workspace', 'left')}
                >
                  {wsLayout.maximized === 'left' ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
                </button>
                <button
                  type="button"
                  className="pane-icon-btn"
                  aria-expanded={!wsLayout.leftCollapsed}
                  aria-controls="workspace-pane-left"
                  aria-label="Collapse Workspace File Tree"
                  title="Collapse Workspace File Tree"
                  onClick={() => togglePaneCollapsed('workspace', 'left')}
                >
                  <PanelLeftClose size={13} />
                </button>
              </>
            )}
          </div>
        </div>

        <div className="pane-scroll" style={{ flex: 1, overflow: 'auto', padding: 8, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {/* Unsaved untitled draft section */}
          {untitledDraft && (
            <div>
              <div
                style={{
                  fontSize: 10,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  color: 'var(--accent-amber)',
                  marginBottom: 4,
                  paddingLeft: 6,
                }}
              >
                Unsaved Draft
              </div>
              <div
                className={`list-item ${isViewingUntitled ? 'active' : ''}`}
                onClick={handleSelectUntitled}
                style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, padding: '5px 8px' }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                  <FileCode2 size={13} color="var(--accent-amber)" style={{ flexShrink: 0 }} />
                  <span className="mono" style={{ fontSize: 11.5, fontStyle: 'italic', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    untitled.R
                  </span>
                </span>
                <button
                  className="btn sm"
                  style={{ padding: '1px 4px', border: 'none', background: 'transparent' }}
                  title="Discard unsaved draft"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDiscardUntitled();
                  }}
                >
                  <X size={11} />
                </button>
              </div>
            </div>
          )}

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
                  className={`list-item ${!isViewingUntitled && activePath === f.path ? 'active' : ''}`}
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
      </section>

      <Splitter
        orientation="vertical"
        label="Resize Workspace File Tree"
        valueNow={clamped.left}
        valueMin={WORKSPACE_BOUNDS.minLeft}
        valueMax={WORKSPACE_BOUNDS.maxLeft}
        direction={1}
        hidden={!showLeft}
        onDragStart={() => {
          leftDragStartRef.current = clamped.left;
        }}
        onDelta={(delta, mode) => {
          updateSplitView(
            'workspace',
            (prev) => ({
              ...prev,
              leftWidth: mode === 'absolute-from-start' ? leftDragStartRef.current + delta : prev.leftWidth + delta,
            }),
            false,
          );
        }}
        onCommit={commitLayout}
        onReset={() =>
          updateSplitView('workspace', (prev) => ({ ...prev, leftWidth: WORKSPACE_BOUNDS.defaultLeft }), true)
        }
      />

      {/* Center: Monaco Editor or Expression DAG */}
      <section
        id="workspace-pane-center"
        role={isMobile ? 'tabpanel' : 'region'}
        aria-labelledby={isMobile ? 'workspace-mobile-pane-tab-center' : 'workspace-pane-center-title'}
        className={`pane ${!isCompact && wsLayout.maximized === 'center' ? 'is-maximized' : ''} ${isMobile && mobilePane !== 'center' ? 'is-mobile-hidden' : ''}`.trim()}
      >
        <div className="pane-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            {!isCompact && wsLayout.leftCollapsed && (
              <button
                type="button"
                className="btn sm"
                aria-expanded={false}
                aria-controls="workspace-pane-left"
                title="Show Workspace File Tree"
                onClick={() => togglePaneCollapsed('workspace', 'left')}
              >
                <PanelLeftOpen size={12} /> Files
              </button>
            )}
            <span
              id="workspace-pane-center-title"
              className="mono"
              style={{
                fontSize: 11.5,
                color: 'var(--text-primary)',
                fontStyle: isViewingUntitled ? 'italic' : 'normal',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {displayLabel}
            </span>
            {isViewingUntitled ? (
              <span className="pill warn">unsaved · not stored</span>
            ) : (
              dirty && <span className="pill warn">unsaved</span>
            )}
          </div>
          <div className="pane-tools">
            <button
              type="button"
              className={`btn sm ${isViewingUntitled ? 'primary' : ''}`}
              onClick={() => void handleSave()}
              disabled={!isViewingUntitled && !dirty}
            >
              <Save size={12} /> {isViewingUntitled ? 'Save As...' : 'Save'}
            </button>
            {lang === 'r' && (
              <>
                <button
                  type="button"
                  className="btn sm primary"
                  onClick={() => void handleRunCode(editorContent)}
                  disabled={running}
                >
                  <Play size={12} /> {running ? 'Evaluating...' : 'Run File'}
                </button>
                <button
                  type="button"
                  className="btn sm emerald"
                  onClick={() =>
                    onPromoteMonitor({
                      name: isViewingUntitled
                        ? 'Untitled Monitor'
                        : activePath.split('/').pop()?.replace('.R', '') || 'Workspace Monitor',
                      selector: result?.plans[0]?.resolvedMetrics[0] || 'us_cpi_all_items',
                      rCode: editorContent,
                    })
                  }
                >
                  Promote Monitor
                </button>
              </>
            )}
            {!isCompact && (
              <>
                <button
                  type="button"
                  className="pane-icon-btn"
                  aria-pressed={wsLayout.maximized === 'center'}
                  aria-label={wsLayout.maximized === 'center' ? 'Restore Editor' : 'Maximize Editor'}
                  title={wsLayout.maximized === 'center' ? 'Restore pane (Esc)' : 'Maximize pane'}
                  onClick={() => togglePaneMaximized('workspace', 'center')}
                >
                  {wsLayout.maximized === 'center' ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
                </button>
                {wsLayout.rightCollapsed && (
                  <button
                    type="button"
                    className="btn sm"
                    aria-expanded={false}
                    aria-controls="workspace-pane-right"
                    title="Show Output Deck"
                    onClick={() => togglePaneCollapsed('workspace', 'right')}
                  >
                    <PanelRightOpen size={12} /> Output
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        <div className="workspace-editor-host" style={{ flex: 1, minHeight: 0, position: 'relative' }}>
          {centerMode === 'dag' ? (
            <DagView dag={dag} onSelectNode={handleJumpDagNode} />
          ) : (
            <MonacoREditor
              uri={editorUri}
              value={editorContent}
              language={lang}
              tags={tags}
              metrics={metrics}
              jumpToLine={jumpLine}
              onChange={(val) => {
                setEditorContent(val);
                if (isViewingUntitled) {
                  setUntitledDraft((prev) =>
                    prev ? { ...prev, content: val } : { content: val, suggestedName: 'analysis/untitled-analysis.R' },
                  );
                }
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
            <code className="mono">Ctrl+Enter</code> Run · <code className="mono">Ctrl+S</code>{' '}
            {isViewingUntitled ? 'Save As' : 'Save'} · <code className="mono">time_window = "{timeRange}"</code>
          </span>
          {result && <span className="mono">Last run: {result.durationMs}ms</span>}
        </div>
      </section>

      <Splitter
        orientation="vertical"
        label="Resize Output Deck"
        valueNow={clamped.right}
        valueMin={WORKSPACE_BOUNDS.minRight}
        valueMax={WORKSPACE_BOUNDS.maxRight}
        direction={-1}
        hidden={!showRight}
        onDragStart={() => {
          rightDragStartRef.current = clamped.right;
        }}
        onDelta={(delta, mode) => {
          updateSplitView(
            'workspace',
            (prev) => ({
              ...prev,
              rightWidth: mode === 'absolute-from-start' ? rightDragStartRef.current + delta : prev.rightWidth + delta,
            }),
            false,
          );
        }}
        onCommit={commitLayout}
        onReset={() =>
          updateSplitView('workspace', (prev) => ({ ...prev, rightWidth: WORKSPACE_BOUNDS.defaultRight }), true)
        }
      />

      {/* Right: Output Deck */}
      <section
        id="workspace-pane-right"
        role={isMobile ? 'tabpanel' : 'region'}
        aria-labelledby={isMobile ? 'workspace-mobile-pane-tab-right' : 'workspace-pane-right-title'}
        className={`pane ${!isCompact && wsLayout.rightCollapsed ? 'is-collapsed' : ''} ${!isCompact && wsLayout.maximized === 'right' ? 'is-maximized' : ''} ${isMobile && mobilePane !== 'right' ? 'is-mobile-hidden' : ''}`.trim()}
        style={{ background: 'var(--bg-surface)' }}
      >
        <div className="pane-header">
          <span id="workspace-pane-right-title" className="pane-title-text">Output Deck</span>
          <div className="pane-tools">
            {!isCompact && (
              <>
                <button
                  type="button"
                  className="pane-icon-btn"
                  aria-pressed={wsLayout.maximized === 'right'}
                  aria-label={wsLayout.maximized === 'right' ? 'Restore Output Deck' : 'Maximize Output Deck'}
                  title={wsLayout.maximized === 'right' ? 'Restore pane (Esc)' : 'Maximize pane'}
                  onClick={() => togglePaneMaximized('workspace', 'right')}
                >
                  {wsLayout.maximized === 'right' ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
                </button>
                <button
                  type="button"
                  className="pane-icon-btn"
                  aria-expanded={!wsLayout.rightCollapsed}
                  aria-controls="workspace-pane-right"
                  aria-label="Collapse Output Deck"
                  title="Collapse Output Deck"
                  onClick={() => togglePaneCollapsed('workspace', 'right')}
                >
                  <PanelRightClose size={13} />
                </button>
              </>
            )}
          </div>
        </div>
        <TabList<ResultTab>
          ariaLabel="Output deck views"
          idPrefix="workspace-output"
          className="tabs"
          activeId={resultTab}
          onSelect={setResultTab}
          items={[
            { id: 'chart', label: 'Chart' },
            { id: 'plot', label: `webR Plot${result?.plots.length ? ` (${result.plots.length})` : ''}` },
            { id: 'dataframe', label: 'Dataframe' },
            { id: 'console', label: 'Console' },
            { id: 'registers', label: 'Registers' },
            { id: 'provenance', label: 'Plan' },
          ]}
        />

        <div
          id={`workspace-output-panel-${resultTab}`}
          role="tabpanel"
          aria-labelledby={`workspace-output-tab-${resultTab}`}
          className="pane-scroll"
          style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 12 }}
        >
          {!result ? (
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>
              <p style={{ marginBottom: 12 }}>
                Press <code className="mono">Ctrl+Enter</code> or click <strong>Run File</strong> to execute this R analysis
                in browser <strong>webR</strong> with automatic Grafana PromQL pushdown.
              </p>
              <button className="btn primary" onClick={() => void handleRunCode(editorContent)} disabled={running}>
                <Play size={13} /> Run {runButtonLabel}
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
                    <pre className="code-block" style={{ color: 'var(--accent-rose)', borderColor: 'color-mix(in oklab, var(--color-rose) 40%, transparent)' }}>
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
      </section>

      {/* Save Untitled Script As Modal */}
      {saveAsModal && (
        <div className="modal-backdrop" onClick={() => setSaveAsModal(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="card-header">
              <span className="card-title">Save Untitled Script</span>
            </div>
            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <label style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                Name this script to save it to the workspace (e.g.{' '}
                <code className="mono">analysis/my-investigation.R</code>)
              </label>
              <input
                type="text"
                autoFocus
                value={saveAsName}
                onChange={(e) => {
                  setSaveAsName(e.target.value);
                  if (saveAsError) setSaveAsError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleConfirmSaveAs();
                }}
              />
              {saveAsError && (
                <div style={{ fontSize: 11.5, color: 'var(--accent-rose)' }}>{saveAsError}</div>
              )}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                <button className="btn" onClick={() => setSaveAsModal(false)}>
                  Cancel
                </button>
                <button className="btn primary" onClick={() => void handleConfirmSaveAs()}>
                  <Save size={12} /> Save Script
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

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
    </div>
  );
};
