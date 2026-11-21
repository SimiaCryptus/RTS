import React, { useEffect, useState } from 'react';
import { Code2, LayoutDashboard, RefreshCw } from 'lucide-react';
import type { BaselineResult, Dashboard, DetectionEvent, Event, Expr, MetricSeries } from '@observatory/shared';
import { api } from '../lib/api';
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
  const [dashboards, setDashboards] = useState<Dashboard[]>([]);
  const [activeId, setActiveId] = useState<string>('');
  const [serviceFilter, setServiceFilter] = useState<string>('all');
  const [customInterval, setCustomInterval] = useState<{ start: string; end: string } | null>(null);
  const [panelData, setPanelData] = useState<Record<string, PanelData>>({});
  const [loading, setLoading] = useState(false);
  const [syncHoverTs, setSyncHoverTs] = useState<number | null>(null);

  useEffect(() => {
    void api.listDashboards().then(({ dashboards: list }) => {
      setDashboards(list);
      if (list[0]) setActiveId(list[0].id);
    });
  }, []);

  const activeDashboard = dashboards.find((d) => d.id === activeId);

  const loadPanels = async () => {
    if (!activeDashboard) return;
    setLoading(true);
    try {
      const start = customInterval?.start || timeRange;
      const end = customInterval?.end || 'now';
      const entries = await Promise.all(
        activeDashboard.panels.map(async (panel) => {
          let expr: Expr = panel.expr;
          if (serviceFilter !== 'all') {
            expr = {
              kind: 'FilterExpr',
              input: expr,
              predicates: [{ field: 'service', op: '=', value: serviceFilter }],
            };
          }
          const res = await api.executePlan({
            ast: expr,
            start,
            end,
            includeBaseline: Boolean(panel.visualization.showBaseline),
            includeDetections: Boolean(panel.visualization.showAnomalies),
          });
          return [
            panel.id,
            {
              series: res.worldFrame.series ?? [],
              baselines: res.baselines,
              detections: res.detections,
              promql: res.plan.pushedQueries[0]?.promql,
            },
          ] as const;
        }),
      );
      setPanelData(Object.fromEntries(entries));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadPanels();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDashboard?.id, timeRange, serviceFilter, customInterval]);

  const handleBrush = (panelTitle: string, exprId: string, action: 'zoom' | 'correlate' | 'monitor', interval: BrushSelection) => {
    if (action === 'zoom') {
      setCustomInterval({
        start: new Date(interval.startMs).toISOString(),
        end: new Date(interval.endMs).toISOString(),
      });
    } else if (action === 'monitor') {
      onPromoteMonitor({
        name: `${panelTitle} Monitor`,
        selector: exprId,
        service: serviceFilter !== 'all' ? serviceFilter : 'checkout',
        rCode: `# Promoted from dashboard panel "${panelTitle}"\nmetrics("${exprId}") |> since("1h") |> anomaly()`,
      });
    }
  };

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }}>
      {/* Global Dashboard Toolbar (Section 33) */}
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
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <LayoutDashboard size={15} color="var(--accent-cyan)" />
          <select value={activeId} onChange={(e) => setActiveId(e.target.value)}>
            {dashboards.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </select>
          {activeDashboard?.tags.map((t) => (
            <span key={t} className="tag-chip">
              {t}
            </span>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Service filter:</span>
          <select value={serviceFilter} onChange={(e) => setServiceFilter(e.target.value)}>
            <option value="all">All services</option>
            <option value="checkout">checkout</option>
            <option value="payments">payments</option>
            <option value="inventory">inventory</option>
            <option value="api-gateway">api-gateway</option>
            <option value="auth">auth</option>
          </select>
          {customInterval && (
            <button className="btn sm warn" onClick={() => setCustomInterval(null)}>
              Reset Brushed Interval
            </button>
          )}
          <button className="btn sm" onClick={() => void loadPanels()} disabled={loading}>
            <RefreshCw size={12} /> Refresh
          </button>
        </div>
      </div>

      {/* Panels Grid */}
      <div style={{ flex: 1, overflow: 'auto', padding: 16 }}>
        {activeDashboard?.description && (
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
          {activeDashboard?.panels.map((panel) => {
            const data = panelData[panel.id];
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
                  <TimeSeriesChart
                    series={data?.series ?? []}
                    baselines={data?.baselines ?? []}
                    detections={data?.detections ?? []}
                    events={events}
                    height={panel.colSpan === 2 ? 250 : 210}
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
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
