import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Code2, LayoutDashboard, RefreshCw } from 'lucide-react';
import type { BaselineResult, Dashboard, DetectionEvent, Event, Expr, MetricSeries } from '@observatory/shared';
import { api } from '../lib/api';
import { getUrlParam, updateUrlParams, useUrlSearch } from '../lib/url-state';
import { TimeSeriesChart, type BrushSelection } from '../components/TimeSeriesChart';

interface DashboardsViewProps {
  timeRange: string;
  events: Event[];
  onOpenSourceFile: (path: string) => void;
  onPromoteMonitor: (preset: { name: string; selector: string; service?: string; rCode: string }) => void;
}

interface PanelData {
  series: MetricSeries[];
  baselines: BaselineResult[];
  detections: DetectionEvent[];
  promql?: string;
}

export const DashboardsView: React.FC<DashboardsViewProps> = ({
  timeRange,
  events,
  onOpenSourceFile,
  onPromoteMonitor,
}) => {
  useUrlSearch();
  const urlDashboardId = getUrlParam('dashboard') ?? '';
  const urlStart = getUrlParam('start');
  const urlEnd = getUrlParam('end');
  const customInterval = useMemo(
    () => (urlStart && urlEnd ? { start: urlStart, end: urlEnd } : null),
    [urlStart, urlEnd],
  );

  const [dashboards, setDashboards] = useState<Dashboard[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [panelData, setPanelData] = useState<Record<string, PanelData>>({});
  const [panelLoading, setPanelLoading] = useState<Record<string, boolean>>({});
  const [panelErrors, setPanelErrors] = useState<Record<string, string>>({});
  const [syncHoverTs, setSyncHoverTs] = useState<number | null>(null);
  const loadSeqRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    setLoadingList(true);
    void api
      .listDashboards()
      .then(({ dashboards: list }) => {
        if (cancelled) return;
        setDashboards(list);
        const requested = getUrlParam('dashboard');
        if (list.length > 0 && (!requested || !list.some((d) => d.id === requested))) {
          updateUrlParams({ dashboard: list[0].id }, { push: false });
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingList(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const activeDashboard = useMemo(
    () => dashboards.find((d) => d.id === urlDashboardId) ?? dashboards[0],
    [dashboards, urlDashboardId],
  );
  const activeId = activeDashboard?.id ?? '';

  const setActiveId = (id: string) => {
    updateUrlParams({ dashboard: id, start: null, end: null }, { push: true });
  };

  const setCustomInterval = (interval: { start: string; end: string } | null) => {
    updateUrlParams(
      { start: interval?.start ?? null, end: interval?.end ?? null },
      { push: false },
    );
  };

  const loadPanels = useCallback(async () => {
    if (!activeDashboard) return;
    const seq = ++loadSeqRef.current;
    const start = customInterval?.start || timeRange;
    const end = customInterval?.end || 'now';

    // Immediately show spinner in every panel and clear stale data from previous dashboard/range
    const initialLoading: Record<string, boolean> = {};
    for (const p of activeDashboard.panels) {
      initialLoading[p.id] = true;
    }
    setPanelLoading(initialLoading);
    setPanelData({});
    setPanelErrors({});

    // Progressive loading: each panel renders as soon as its query completes
    await Promise.all(
      activeDashboard.panels.map(async (panel) => {
        try {
          const expr: Expr = panel.expr;
          const res = await api.executePlan({
            ast: expr,
            start,
            end,
            includeBaseline: Boolean(panel.visualization.showBaseline),
            includeDetections: Boolean(panel.visualization.showAnomalies),
          });
          if (loadSeqRef.current !== seq) return;
          setPanelData((prev) => ({
            ...prev,
            [panel.id]: {
              series: res.worldFrame.series ?? [],
              baselines: res.baselines,
              detections: res.detections,
              promql: res.plan.pushedQueries[0]?.promql,
            },
          }));
        } catch (err) {
          if (loadSeqRef.current !== seq) return;
          setPanelErrors((prev) => ({
            ...prev,
            [panel.id]: err instanceof Error ? err.message : String(err),
          }));
        } finally {
          if (loadSeqRef.current === seq) {
            setPanelLoading((prev) => ({ ...prev, [panel.id]: false }));
          }
        }
      }),
    );
  }, [activeDashboard, timeRange, customInterval]);

  useEffect(() => {
    void loadPanels();
  }, [loadPanels]);

  const anyLoading = loadingList || Object.values(panelLoading).some(Boolean);

  const handleBrush = (
    panelTitle: string,
    exprId: string,
    action: 'zoom' | 'correlate' | 'monitor',
    interval: BrushSelection,
  ) => {
    if (action === 'zoom') {
      setCustomInterval({
        start: new Date(interval.startMs).toISOString(),
        end: new Date(interval.endMs).toISOString(),
      });
    } else if (action === 'monitor') {
      onPromoteMonitor({
        name: `${panelTitle} Monitor`,
        selector: exprId,
        rCode: `# Promoted from dashboard panel "${panelTitle}"\nmeasurements("${exprId}") |> anomaly()`,
      });
    }
  };

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }}>
      {/* Global Dashboard Toolbar */}
      <div
        style={{
          padding: '10px 16px',
          borderBottom: '1px solid var(--border-subtle)',
          background: 'var(--bg-surface)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <LayoutDashboard size={15} color="var(--accent-cyan)" />
          <select value={activeId} onChange={(e) => setActiveId(e.target.value)} disabled={loadingList}>
            {dashboards.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </select>
          <span className="pill" style={{ fontSize: 10.5 }}>
            {dashboards.length} dashboards
          </span>
          {activeDashboard?.tags.map((t) => (
            <span key={t} className="tag-chip">
              {t}
            </span>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {customInterval && (
            <button className="btn sm warn" onClick={() => setCustomInterval(null)}>
              Reset Brushed Interval
            </button>
          )}
          <button className="btn sm" onClick={() => void loadPanels()} disabled={anyLoading}>
            <RefreshCw size={12} className={anyLoading ? 'spin' : undefined} />{' '}
            {anyLoading ? 'Loading...' : 'Refresh'}
          </button>
        </div>
      </div>

      {/* Panels Grid */}
      <div style={{ flex: 1, overflow: 'auto', padding: 16 }}>
        {loadingList ? (
          <div className="loading-state" style={{ height: 320 }}>
            <div className="spinner-ring" />
            <span>Loading dashboard library...</span>
          </div>
        ) : !activeDashboard ? (
          <div style={{ padding: 32, textAlign: 'center', color: 'var(--text-muted)' }}>
            No dashboards found in workspace.
          </div>
        ) : (
          <>
            {activeDashboard.description && (
              <div style={{ color: 'var(--text-secondary)', marginBottom: 14, fontSize: 12 }}>
                {activeDashboard.description} · Cross-chart synchronized hover &amp; interval brushing enabled.
              </div>
            )}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                gap: 14,
              }}
            >
              {activeDashboard.panels.map((panel) => {
                const data = panelData[panel.id];
                const isPanelLoading = panelLoading[panel.id] ?? !data;
                const error = panelErrors[panel.id];
                const chartHeight = panel.colSpan === 2 ? 250 : 210;
                return (
                  <div
                    key={panel.id}
                    className="card"
                    style={{ gridColumn: panel.colSpan === 2 ? 'span 2' : 'span 1' }}
                  >
                    <div className="card-header">
                      <div>
                        <div className="card-title">{panel.title}</div>
                        <div className="mono" style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 2 }}>
                          expr: {panel.expressionId}
                          {data?.promql ? ` · ${data.promql}` : ''}
                        </div>
                      </div>
                      {panel.sourceFile && (
                        <button className="btn sm" onClick={() => onOpenSourceFile(panel.sourceFile!)}>
                          <Code2 size={12} /> {panel.sourceFile.split('/').pop()}
                        </button>
                      )}
                    </div>
                    <div className="card-body">
                      {isPanelLoading ? (
                        <div className="loading-state" style={{ height: chartHeight }}>
                          <div className="spinner-ring" />
                          <span>Loading {panel.expressionId}...</span>
                        </div>
                      ) : error ? (
                        <div
                          style={{
                            height: chartHeight,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: 'var(--accent-rose)',
                            fontSize: 12,
                            textAlign: 'center',
                            padding: 16,
                          }}
                        >
                          Failed to load panel: {error}
                        </div>
                      ) : (
                        <TimeSeriesChart
                          series={data?.series ?? []}
                          baselines={data?.baselines ?? []}
                          detections={data?.detections ?? []}
                          events={events}
                          height={chartHeight}
                          yLabel={panel.visualization.yLabel}
                          showBaseline={panel.visualization.showBaseline}
                          showAnomalies={panel.visualization.showAnomalies}
                          showEvents={panel.visualization.showEvents}
                          syncHoverTs={syncHoverTs}
                          onHoverTs={setSyncHoverTs}
                          onBrushAction={(action, interval) =>
                            handleBrush(panel.title, panel.expressionId, action, interval)
                          }
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
