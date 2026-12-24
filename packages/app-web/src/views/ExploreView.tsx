import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  GitBranch,
  Layers,
  Maximize2,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Play,
  Search,
  SlidersHorizontal,
  Sparkles,
  Tag as TagIcon,
  Upload,
} from 'lucide-react';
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
import { getUrlParam, updateUrlParams, useUrlSearch } from '../lib/url-state';
import { TimeSeriesChart, type BrushSelection } from '../components/TimeSeriesChart';
import { DataframeGrid } from '../components/DataframeGrid';
import { MonacoREditor } from '../components/MonacoREditor';
import { Splitter } from '../components/Splitter';
import { TabList } from '../components/TabList';
import { useElementWidth, useLayout } from '../components/LayoutContext';
import { clampThreeColumnSizes, EXPLORE_BOUNDS, SPLITTER_SIZE, type PaneId } from '../lib/layout';

type ExploreBottomTab = 'r-console' | 'dataframe' | 'plan' | 'webr-plot';
const VALID_BOTTOM_TABS: readonly ExploreBottomTab[] = ['r-console', 'dataframe', 'plan', 'webr-plot'];

interface ExploreViewProps {
  timeRange: string;
  metrics: MetricCatalogEntry[];
  tags: Tag[];
  events: Event[];
  onPromoteMonitor: (preset: { name: string; selector: string; service?: string; rCode: string }) => void;
  onOpenInWorkspace: (rCode: string, suggestedName?: string) => void;
  onOpenCatalogConfig?: () => void;
  onDatasetsChanged?: () => void;
}

export const ExploreView: React.FC<ExploreViewProps> = ({
  timeRange,
  metrics,
  tags,
  events,
  onPromoteMonitor,
  onOpenInWorkspace,
  onOpenCatalogConfig,
  onDatasetsChanged,
}) => {
  // React to URL param changes (including browser Back/Forward)
  useUrlSearch();

  const filterText = getUrlParam('q') ?? '';
  const selectedSelector = getUrlParam('metric') || 'us_treasury_yield_curve';
  const applyRate = getUrlParam('rate') === '1';
  const showBaseline = getUrlParam('baseline') !== '0';
  const showAnomalies = getUrlParam('anomalies') !== '0';
  const showEvents = getUrlParam('events') === '1';
  const urlStart = getUrlParam('start');
  const urlEnd = getUrlParam('end');
  const customRange = useMemo(
    () => (urlStart && urlEnd ? { start: urlStart, end: urlEnd } : null),
    [urlStart, urlEnd],
  );
  const rawPanel = getUrlParam('panel');
  const bottomTab: ExploreBottomTab =
    rawPanel && (VALID_BOTTOM_TABS as readonly string[]).includes(rawPanel)
      ? (rawPanel as ExploreBottomTab)
      : 'r-console';

  const setFilterText = (val: string) => updateUrlParams({ q: val || null }, { push: false });
  const setSelectedSelector = (selector: string, push = true) =>
    updateUrlParams({ metric: selector }, { push });
  const setShowBaseline = (val: boolean) => updateUrlParams({ baseline: val ? null : '0' }, { push: false });
  const setShowAnomalies = (val: boolean) => updateUrlParams({ anomalies: val ? null : '0' }, { push: false });
  const setShowEvents = (val: boolean) => updateUrlParams({ events: val ? '1' : null }, { push: false });
  const setCustomRange = (range: { start: string; end: string } | null) =>
    updateUrlParams({ start: range?.start ?? null, end: range?.end ?? null }, { push: false });
  const setBottomTab = (tab: ExploreBottomTab) =>
    updateUrlParams({ panel: tab === 'r-console' ? null : tab }, { push: false });

  const [expandedSets, setExpandedSets] = useState<Record<string, boolean>>({});
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [plan, setPlan] = useState<QueryPlan | null>(null);
  const [worldFrame, setWorldFrame] = useState<WorldFrame | null>(null);
  const [registers, setRegisters] = useState<StatisticalRegister[]>([]);
  const [baselines, setBaselines] = useState<BaselineResult[]>([]);
  const [detections, setDetections] = useState<DetectionEvent[]>([]);
  const [correlations, setCorrelations] = useState<CorrelationMatch[]>([]);
  const [corrLoading, setCorrLoading] = useState(false);

  const [rSnippet, setRSnippet] = useState('');
  const [rRunning, setRRunning] = useState(false);
  const [rResult, setRResult] = useState<REvalResult | null>(null);

  const {
    layout,
    isCompact,
    isMobile,
    updateSplitView,
    togglePaneCollapsed,
    togglePaneMaximized,
    commitLayout,
  } = useLayout();
  const exploreLayout = layout.explore;
  const gridRef = useRef<HTMLDivElement | null>(null);
  const gridWidth = useElementWidth(gridRef);
  const leftDragStartRef = useRef<number>(exploreLayout.leftWidth);
  const rightDragStartRef = useRef<number>(exploreLayout.rightWidth);
  const [mobilePane, setMobilePane] = useState<PaneId>('center');

  const showLeft = !isCompact && !exploreLayout.leftCollapsed;
  const showRight = !isCompact && !exploreLayout.rightCollapsed;
  const clamped = clampThreeColumnSizes(
    gridWidth,
    exploreLayout.leftWidth,
    exploreLayout.rightWidth,
    showLeft,
    showRight,
    EXPLORE_BOUNDS,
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

  // Keep selectedSelector valid when metrics catalog loads or changes
  useEffect(() => {
    if (metrics.length === 0) return;
    const isTag = selectedSelector.startsWith('#');
    if (!isTag && !metrics.some((m) => m.name === selectedSelector)) {
      const preferred =
        metrics.find((m) => m.name === 'us_treasury_yield_curve') ??
        metrics.find((m) => m.name === 'us_cpi_all_items') ??
        metrics[0];
      if (preferred) updateUrlParams({ metric: preferred.name }, { push: false });
    } else if (!getUrlParam('metric')) {
      updateUrlParams({ metric: selectedSelector }, { push: false });
    }
  }, [metrics, selectedSelector]);

  const handleFileUpload = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file || !api.uploadDataset) return;
    try {
      const text = await file.text();
      const res = await api.uploadDataset({
        title: file.name,
        filename: file.name,
        text,
        tags: ['#uploaded'],
      });
      setUploadStatus(`Loaded "${res.dataset.title}"`);
      onDatasetsChanged?.();
      updateUrlParams({ metric: res.dataset.id, start: null, end: null }, { push: true });
    } catch (err) {
      setUploadStatus(`Upload error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      ev.target.value = '';
    }
  };

  const activeMetricObj = metrics.find((m) => m.name === selectedSelector);

  // Sync generated R snippet whenever selector/rate/range changes (uses global time_window)
  useEffect(() => {
    const fnName = selectedSelector.startsWith('#') ? 'metrics' : 'measurements';
    const lines = [`x <- ${fnName}("${selectedSelector}", start = time_window)`];
    if (applyRate || activeMetricObj?.metricType === 'counter') {
      lines.push(`  rate("1m")`);
    }
    const piped = lines.length > 1 ? lines.join(' |>\n') : lines[0];
    setRSnippet(`${piped}\n\nsummary(x)\nplot(baseline(x))`);
  }, [selectedSelector, applyRate, activeMetricObj?.metricType]);

  const isInitialBootQueryRef = useRef(!getUrlParam('metric'));

  // Auto-run query on selection/range change (wait for catalog hydration to avoid duplicate boot queries)
  useEffect(() => {
    if (!selectedSelector) return;
    if (metrics.length === 0 && !getUrlParam('metric')) return;
    const preferSnapshot = isInitialBootQueryRef.current;
    isInitialBootQueryRef.current = false;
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
        if (applyRate || activeMetricObj?.metricType === 'counter') {
          ast = { kind: 'RateExpr', input: ast, window: '1m' };
        }
        const res = await api.executePlan({
          ast,
          start,
          end,
          includeBaseline: true,
          includeDetections: true,
          preferSnapshot,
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
    const timer = window.setTimeout(() => {
      if (!cancelled) void run();
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [selectedSelector, applyRate, timeRange, customRange, metrics.length, activeMetricObj?.metricType]);

  const handleFindCorrelated = async (interval?: BrushSelection) => {
    const targetMetric = activeMetricObj?.name || worldFrame?.series?.[0]?.name || metrics[0]?.name || '';
    if (!targetMetric) return;
    setCorrLoading(true);
    try {
      const res = await api.correlate({
        targetMetric,
        start: interval ? new Date(interval.startMs).toISOString() : customRange?.start || timeRange,
        end: interval ? new Date(interval.endMs).toISOString() : customRange?.end || 'now',
        maxLagMinutes: 15,
      });
      setCorrelations(res.matches);
    } finally {
      setCorrLoading(false);
    }
  };

  const handleRunR = async (codeOverride?: string) => {
    const code = (codeOverride ?? rSnippet).trim();
    if (!code) return;
    setRRunning(true);
    try {
      const res = await webrBridge.evaluate(code, {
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
        name: `${activeMetricObj?.title || selectedSelector} Anomaly`,
        selector: selectedSelector,
        rCode: rSnippet,
      });
    }
  };

  const q = filterText.trim().toLowerCase();
  const filteredMetrics = useMemo(
    () =>
      metrics.filter(
        (m) =>
          !q ||
          m.name.toLowerCase().includes(q) ||
          (m.title ?? '').toLowerCase().includes(q) ||
          (m.setName ?? '').toLowerCase().includes(q) ||
          (m.provider ?? '').toLowerCase().includes(q) ||
          m.tags.some((t) => t.toLowerCase().includes(q)),
      ),
    [metrics, q],
  );

  // Group metrics by expandable Metric Set
  const groupedSets = useMemo(() => {
    const map = new Map<string, { setId: string; setName: string; items: MetricCatalogEntry[] }>();
    for (const m of filteredMetrics) {
      const setId = m.setId || 'other';
      const setName = m.setName || m.provider || 'General';
      if (!map.has(setId)) {
        map.set(setId, { setId, setName, items: [] });
      }
      map.get(setId)!.items.push(m);
    }
    return Array.from(map.values());
  }, [filteredMetrics]);

  // Expand all sets by default when first seen
  useEffect(() => {
    if (groupedSets.length === 0) return;
    setExpandedSets((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const g of groupedSets) {
        if (next[g.setId] === undefined) {
          next[g.setId] = true;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [groupedSets]);

  const filteredTags = tags.filter(
    (t) =>
      !q ||
      t.id.toLowerCase().includes(q) ||
      t.name.toLowerCase().includes(q) ||
      t.description.toLowerCase().includes(q),
  );

  const primaryReg = registers[0];
  const totalSeriesCount = metrics.reduce((acc, m) => acc + (m.seriesCount ?? 1), 0);

  return (
    <div className="view-shell">
      {isMobile && (
        <TabList<PaneId>
          ariaLabel="Explore panes"
          idPrefix="explore-mobile-pane"
          className="tabs mobile-pane-tabs"
          activeId={mobilePane}
          onSelect={setMobilePane}
          items={[
            { id: 'left', label: 'Catalog', controls: 'explore-pane-left' },
            { id: 'center', label: 'Chart & R', controls: 'explore-pane-center' },
            { id: 'right', label: 'Inspector', controls: 'explore-pane-right' },
          ]}
        />
      )}
      <div
        ref={gridRef}
        className={`explore-grid ${exploreLayout.maximized ? 'has-maximized' : ''}`.trim()}
        style={gridStyle}
      >
      {/* Left: Expandable Metric Set & Semantic Tag Browser */}
      <section
        id="explore-pane-left"
        role={isMobile ? 'tabpanel' : 'region'}
        aria-labelledby={isMobile ? 'explore-mobile-pane-tab-left' : 'explore-pane-left-title'}
        className={`pane ${!isCompact && exploreLayout.leftCollapsed ? 'is-collapsed' : ''} ${!isCompact && exploreLayout.maximized === 'left' ? 'is-maximized' : ''} ${isMobile && mobilePane !== 'left' ? 'is-mobile-hidden' : ''}`.trim()}
      >
        <div className="pane-header">
          <span id="explore-pane-left-title" className="pane-title-text">Catalog Browser</span>
          <div className="pane-tools">
            <span className="mono" style={{ fontSize: 10, color: 'var(--text-muted)' }}>
              {metrics.length} · {totalSeriesCount}s
            </span>
            {onOpenCatalogConfig && (
              <button
                type="button"
                className="btn sm"
                style={{ padding: '2px 6px' }}
                onClick={onOpenCatalogConfig}
                aria-label="Configure metric sets"
                title="Configure metric sets & add custom series"
              >
                <SlidersHorizontal size={11} />
              </button>
            )}
            {!isCompact && (
              <>
                <button
                  type="button"
                  className="pane-icon-btn"
                  aria-pressed={exploreLayout.maximized === 'left'}
                  aria-label={exploreLayout.maximized === 'left' ? 'Restore Catalog Browser' : 'Maximize Catalog Browser'}
                  title={exploreLayout.maximized === 'left' ? 'Restore pane (Esc)' : 'Maximize pane'}
                  onClick={() => togglePaneMaximized('explore', 'left')}
                >
                  {exploreLayout.maximized === 'left' ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
                </button>
                <button
                  type="button"
                  className="pane-icon-btn"
                  aria-expanded={!exploreLayout.leftCollapsed}
                  aria-controls="explore-pane-left"
                  aria-label="Collapse Catalog Browser"
                  title="Collapse Catalog Browser"
                  onClick={() => togglePaneCollapsed('explore', 'left')}
                >
                  <PanelLeftClose size={13} />
                </button>
              </>
            )}
          </div>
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
              placeholder="Filter sets, metrics, or #tags..."
              style={{ width: '100%', paddingLeft: 28 }}
            />
          </div>
        </div>

        <div className="pane-scroll" style={{ flex: 1, overflow: 'auto', padding: 8, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {/* Expandable Metric Set Groups */}
          {groupedSets.map((group) => {
            const isOpen = q ? true : expandedSets[group.setId] !== false;
            return (
              <div key={group.setId}>
                <button
                  onClick={() => setExpandedSets((p) => ({ ...p, [group.setId]: !isOpen }))}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 4,
                    padding: '4px 4px',
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--text-secondary)',
                    cursor: 'pointer',
                    fontSize: 10.5,
                    fontWeight: 600,
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                    textAlign: 'left',
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
                    {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {group.setName}
                    </span>
                  </span>
                  <span className="mono" style={{ fontSize: 10, color: 'var(--text-muted)', flexShrink: 0 }}>
                    {group.items.length}
                  </span>
                </button>

                {isOpen && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginTop: 2 }}>
                    {group.items.map((m) => (
                      <div
                        key={m.name}
                        className={`list-item ${selectedSelector === m.name ? 'active' : ''}`}
                        onClick={() => {
                          updateUrlParams(
                            {
                              metric: m.name,
                              rate: m.metricType === 'counter' ? '1' : null,
                              start: null,
                              end: null,
                            },
                            { push: true },
                          );
                        }}
                        title={m.description}
                      >
                        <div style={{ fontSize: 11.5, fontWeight: 500, color: 'var(--text-primary)', lineHeight: 1.3 }}>
                          {m.title || m.name}
                        </div>
                        <div style={{ display: 'flex', gap: 5, alignItems: 'center', fontSize: 10, color: 'var(--text-muted)', flexWrap: 'wrap' }}>
                          <span className="mono">{m.provider || m.datasource}</span>
                          <span>·</span>
                          <span>{m.frequency || m.metricType}</span>
                          <span>·</span>
                          <span>{m.unit}</span>
                          {(m.seriesCount ?? 1) > 1 && (
                            <span className="pill cyan" style={{ padding: '0 5px', fontSize: 9.5 }}>
                              <Layers size={9} /> {m.seriesCount} series
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 2 }}>
            {onOpenCatalogConfig && (
              <button
                className="btn sm"
                style={{ justifyContent: 'center' }}
                onClick={onOpenCatalogConfig}
              >
                <SlidersHorizontal size={11} /> Configure Metric Sets
              </button>
            )}
            {api.uploadDataset && (
              <label className="btn sm" style={{ justifyContent: 'center', cursor: 'pointer' }}>
                <Upload size={11} /> Upload CSV / JSON
                <input
                  type="file"
                  accept=".csv,.tsv,.json,.ndjson,.jsonl"
                  style={{ display: 'none' }}
                  onChange={(e) => void handleFileUpload(e)}
                />
              </label>
            )}
            {uploadStatus && (
              <div className="pill ok" style={{ fontSize: 10.5, justifyContent: 'center' }}>
                {uploadStatus}
              </div>
            )}
          </div>

          {/* Semantic Ontology Tags */}
          {filteredTags.length > 0 && (
            <div style={{ marginTop: 4, paddingTop: 8, borderTop: '1px solid var(--border-subtle)' }}>
              <div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)', marginBottom: 6, paddingLeft: 4 }}>
                Semantic Tags
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, paddingLeft: 2 }}>
                {filteredTags.map((t) => (
                  <button
                    key={t.id}
                    className="tag-chip"
                    style={
                      selectedSelector === t.id
                        ? { background: 'color-mix(in oklab, var(--color-accent) 20%, transparent)', borderColor: 'var(--accent-cyan)', color: 'var(--accent-cyan)' }
                        : undefined
                    }
                    onClick={() => {
                      updateUrlParams({ metric: t.id, start: null, end: null }, { push: true });
                    }}
                    title={t.description}
                  >
                    {t.id}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      <Splitter
        orientation="vertical"
        label="Resize Catalog Browser"
        valueNow={clamped.left}
        valueMin={EXPLORE_BOUNDS.minLeft}
        valueMax={EXPLORE_BOUNDS.maxLeft}
        direction={1}
        hidden={!showLeft}
        onDragStart={() => {
          leftDragStartRef.current = clamped.left;
        }}
        onDelta={(delta, mode) => {
          updateSplitView(
            'explore',
            (prev) => ({
              ...prev,
              leftWidth: mode === 'absolute-from-start' ? leftDragStartRef.current + delta : prev.leftWidth + delta,
            }),
            false,
          );
        }}
        onCommit={commitLayout}
        onReset={() =>
          updateSplitView('explore', (prev) => ({ ...prev, leftWidth: EXPLORE_BOUNDS.defaultLeft }), true)
        }
      />

      {/* Center: Interactive Chart + Bottom R Workbench */}
      <section
        id="explore-pane-center"
        role={isMobile ? 'tabpanel' : 'region'}
        aria-labelledby={isMobile ? 'explore-mobile-pane-tab-center' : 'explore-pane-center-title'}
        className={`pane ${!isCompact && exploreLayout.maximized === 'center' ? 'is-maximized' : ''} ${isMobile && mobilePane !== 'center' ? 'is-mobile-hidden' : ''}`.trim()}
        style={{ background: 'var(--bg-root)' }}
      >
        <div className="pane-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            {!isCompact && exploreLayout.leftCollapsed && (
              <button
                type="button"
                className="btn sm"
                aria-expanded={false}
                aria-controls="explore-pane-left"
                title="Show Catalog Browser"
                onClick={() => togglePaneCollapsed('explore', 'left')}
              >
                <PanelLeftOpen size={12} /> Catalog
              </button>
            )}
            <Activity size={14} color="var(--accent-cyan)" style={{ flexShrink: 0 }} />
            <span id="explore-pane-center-title" style={{ color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {activeMetricObj?.title || selectedSelector}
            </span>
            {(worldFrame?.series?.length ?? 0) > 1 && (
              <span className="pill cyan">{worldFrame?.series?.length} series</span>
            )}
            {customRange && (
              <button type="button" className="btn sm" onClick={() => setCustomRange(null)}>
                Reset Zoom
              </button>
            )}
          </div>
          <div className="pane-tools">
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
              type="button"
              className="btn sm emerald"
              onClick={() =>
                onPromoteMonitor({
                  name: `${activeMetricObj?.title || selectedSelector} Monitor`,
                  selector: selectedSelector,
                  rCode: rSnippet,
                })
              }
            >
              Create Monitor
            </button>
            {!isCompact && (
              <>
                <button
                  type="button"
                  className="pane-icon-btn"
                  aria-pressed={exploreLayout.maximized === 'center'}
                  aria-label={exploreLayout.maximized === 'center' ? 'Restore Chart & R Workbench' : 'Maximize Chart & R Workbench'}
                  title={exploreLayout.maximized === 'center' ? 'Restore pane (Esc)' : 'Maximize pane'}
                  onClick={() => togglePaneMaximized('explore', 'center')}
                >
                  {exploreLayout.maximized === 'center' ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
                </button>
                {exploreLayout.rightCollapsed && (
                  <button
                    type="button"
                    className="btn sm"
                    aria-expanded={false}
                    aria-controls="explore-pane-right"
                    title="Show Statistical Inspector"
                    onClick={() => togglePaneCollapsed('explore', 'right')}
                  >
                    <PanelRightOpen size={12} /> Inspector
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Chart Area */}
        <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--border-subtle)', background: 'var(--bg-surface)' }}>
          {loading ? (
            <div className="loading-state" style={{ height: 260 }}>
              <div className="spinner-ring" />
              <span>Fetching observations...</span>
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
            Tip: Click and drag across any interval on the chart to zoom, correlate peer series, or create a monitor.
          </div>
        </div>

        {/* Bottom Tabs */}
        <TabList<ExploreBottomTab>
          ariaLabel="Explore workbench panels"
          idPrefix="explore-bottom"
          className="tabs"
          activeId={bottomTab}
          onSelect={setBottomTab}
          items={[
            { id: 'r-console', label: 'R Expression Console' },
            { id: 'dataframe', label: `WorldFrame (${worldFrame?.rows.length ?? 0})` },
            { id: 'plan', label: 'Query Plan & Provenance' },
            { id: 'webr-plot', label: `webR Plot${rResult?.plots.length ? ` (${rResult.plots.length})` : ''}` },
          ]}
        />

        <div className="pane-scroll" style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 12 }}>
          <div
            id="explore-bottom-panel-r-console"
            role="tabpanel"
            aria-labelledby="explore-bottom-tab-r-console"
            hidden={bottomTab !== 'r-console'}
            style={{ display: bottomTab === 'r-console' ? 'flex' : 'none', flexDirection: 'column', gap: 10, height: '100%' }}
          >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                  Author R with <code className="mono">observatory</code> (Ctrl+Enter runs selection or block in webR)
                </span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    className="btn sm"
                    onClick={() => {
                      const slug = selectedSelector
                        .replace(/^#/, '')
                        .replace(/[^a-zA-Z0-9_-]+/g, '-')
                        .toLowerCase();
                      const header = `# ${activeMetricObj?.title || selectedSelector}\n# Opened from Observatory Explore\n\n`;
                      onOpenInWorkspace(
                        rSnippet.trim() ? `${header}${rSnippet}` : header,
                        `analysis/${slug || 'explore-analysis'}.R`,
                      );
                    }}
                  >
                    Open in Workspace
                  </button>
                  <button className="btn sm primary" onClick={() => void handleRunR()} disabled={rRunning}>
                    <Play size={12} /> {rRunning ? 'Running in webR...' : 'Run in webR'}
                  </button>
                </div>
              </div>
              <div
                style={{
                  height: 175,
                  minHeight: 140,
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 6,
                  overflow: 'hidden',
                  flexShrink: 0,
                }}
              >
                <MonacoREditor
                  uri="observatory:///explore/console.R"
                  value={rSnippet}
                  language="r"
                  tags={tags}
                  metrics={metrics}
                  onChange={setRSnippet}
                  onRunSelection={(code) => void handleRunR(code)}
                  onSave={() => {}}
                />
              </div>
              {rResult && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    Evaluated in webR ({rResult.durationMs}ms)
                  </div>
                  {rResult.error && (
                    <pre className="code-block" style={{ color: 'var(--accent-rose)', borderColor: 'color-mix(in oklab, var(--color-rose) 40%, transparent)' }}>
                      {rResult.error}
                    </pre>
                  )}
                  {rResult.stdout && <pre className="code-block">{rResult.stdout}</pre>}
                </div>
              )}
          </div>

          {bottomTab === 'dataframe' && (
            <div id="explore-bottom-panel-dataframe" role="tabpanel" aria-labelledby="explore-bottom-tab-dataframe">
              <DataframeGrid
                columns={worldFrame?.schema.map((s) => s.name) ?? []}
                rows={worldFrame?.rows ?? []}
                tags={worldFrame?.tags}
                semanticType={worldFrame?.semanticType}
              />
            </div>
          )}

          {bottomTab === 'plan' && plan && (
            <div id="explore-bottom-panel-plan" role="tabpanel" aria-labelledby="explore-bottom-tab-plan" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <div className="stat-label" style={{ marginBottom: 4 }}>
                  Observation Queries ({plan.mode.toUpperCase()})
                </div>
                {plan.pushedQueries.map((qItem, idx) => (
                  <pre key={idx} className="code-block" style={{ marginBottom: 6 }}>
                    {qItem.promql}
                    {'\n'}# datasource={qItem.datasource || 'default'} range=[{qItem.start} → {qItem.end}] step={qItem.step}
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
            <div id="explore-bottom-panel-webr-plot" role="tabpanel" aria-labelledby="explore-bottom-tab-webr-plot" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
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
      </section>

      <Splitter
        orientation="vertical"
        label="Resize Statistical Inspector"
        valueNow={clamped.right}
        valueMin={EXPLORE_BOUNDS.minRight}
        valueMax={EXPLORE_BOUNDS.maxRight}
        direction={-1}
        hidden={!showRight}
        onDragStart={() => {
          rightDragStartRef.current = clamped.right;
        }}
        onDelta={(delta, mode) => {
          updateSplitView(
            'explore',
            (prev) => ({
              ...prev,
              rightWidth: mode === 'absolute-from-start' ? rightDragStartRef.current + delta : prev.rightWidth + delta,
            }),
            false,
          );
        }}
        onCommit={commitLayout}
        onReset={() =>
          updateSplitView('explore', (prev) => ({ ...prev, rightWidth: EXPLORE_BOUNDS.defaultRight }), true)
        }
      />

      {/* Right: Statistical Register, Semantic Diagnostics, Correlations & Detections */}
      <section
        id="explore-pane-right"
        role={isMobile ? 'tabpanel' : 'region'}
        aria-labelledby={isMobile ? 'explore-mobile-pane-tab-right' : 'explore-pane-right-title'}
        className={`pane ${!isCompact && exploreLayout.rightCollapsed ? 'is-collapsed' : ''} ${!isCompact && exploreLayout.maximized === 'right' ? 'is-maximized' : ''} ${isMobile && mobilePane !== 'right' ? 'is-mobile-hidden' : ''}`.trim()}
        style={{ background: 'var(--bg-surface)' }}
      >
        <div className="pane-header">
          <span id="explore-pane-right-title" className="pane-title-text">Statistical Inspector</span>
          <div className="pane-tools">
            {primaryReg && <span className="pill ok">n={primaryReg.support}</span>}
            {!isCompact && (
              <>
                <button
                  type="button"
                  className="pane-icon-btn"
                  aria-pressed={exploreLayout.maximized === 'right'}
                  aria-label={exploreLayout.maximized === 'right' ? 'Restore Statistical Inspector' : 'Maximize Statistical Inspector'}
                  title={exploreLayout.maximized === 'right' ? 'Restore pane (Esc)' : 'Maximize pane'}
                  onClick={() => togglePaneMaximized('explore', 'right')}
                >
                  {exploreLayout.maximized === 'right' ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
                </button>
                <button
                  type="button"
                  className="pane-icon-btn"
                  aria-expanded={!exploreLayout.rightCollapsed}
                  aria-controls="explore-pane-right"
                  aria-label="Collapse Statistical Inspector"
                  title="Collapse Statistical Inspector"
                  onClick={() => togglePaneCollapsed('explore', 'right')}
                >
                  <PanelRightClose size={13} />
                </button>
              </>
            )}
          </div>
        </div>
        <div className="pane-scroll" style={{ flex: 1, overflow: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Semantic Diagnostics */}
          {plan && plan.diagnostics.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {plan.diagnostics.map((d, i) => (
                <div
                  key={i}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 6,
                    background:
                      d.severity === 'warning'
                        ? 'color-mix(in oklab, var(--color-amber) 10%, transparent)'
                        : 'color-mix(in oklab, var(--color-accent) 8%, transparent)',
                    border: `1px solid ${
                      d.severity === 'warning'
                        ? 'color-mix(in oklab, var(--color-amber) 35%, transparent)'
                        : 'color-mix(in oklab, var(--color-accent) 30%, transparent)'
                    }`,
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
                    <div className="stat-label">Slope</div>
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

          {/* Lagged Correlation Discovery */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <span className="stat-label" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <GitBranch size={11} /> Peer Correlations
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
                Click <strong>Find Correlated</strong> to scan cross-lagged relationships across same-cadence catalog series.
              </div>
            )}
          </div>

          {/* Detected Anomalies in current window */}
          <div>
            <div className="stat-label" style={{ marginBottom: 6 }}>
              Active Detections ({detections.length})
            </div>
            {detections.length === 0 ? (
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>No baseline deviations exceeding 2.3σ in window.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {detections.slice(0, 4).map((d) => (
                  <div
                    key={d.id}
                    style={{
                      padding: '7px 9px',
                      borderRadius: 6,
                      background: 'color-mix(in oklab, var(--color-rose) 8%, transparent)',
                      border: '1px solid color-mix(in oklab, var(--color-rose) 30%, transparent)',
                      fontSize: 11,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600, color: 'var(--accent-rose)' }}>
                      <span>Score {d.score}</span>
                      <span>Sev {(d.severity * 100).toFixed(0)}%</span>
                    </div>
                    <div style={{ color: 'var(--text-primary)', marginTop: 2 }}>{d.summary}</div>
                    <div className="mono" style={{ color: 'var(--text-muted)', fontSize: 10, marginTop: 2 }}>
                      {new Date(d.start).toLocaleDateString()} → {d.end ? new Date(d.end).toLocaleDateString() : 'ongoing'}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
      </div>
    </div>
  );
};
