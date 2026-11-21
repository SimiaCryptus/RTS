import React, { useMemo, useRef, useState } from 'react';
import type { BaselineResult, DetectionEvent, Event, MetricSeries } from '@observatory/shared';

const SERIES_COLORS = ['#38bdf8', '#34d399', '#fbbf24', '#f472b6', '#a78bfa', '#fb923c', '#2dd4bf'];

export interface BrushSelection {
  startMs: number;
  endMs: number;
}

interface TimeSeriesChartProps {
  series: MetricSeries[];
  baselines?: BaselineResult[];
  detections?: DetectionEvent[];
  events?: Event[];
  height?: number;
  yLabel?: string;
  showBaseline?: boolean;
  showAnomalies?: boolean;
  showEvents?: boolean;
  syncHoverTs?: number | null;
  onHoverTs?: (ts: number | null) => void;
  onBrushAction?: (action: 'zoom' | 'correlate' | 'monitor', interval: BrushSelection) => void;
}

function formatTimeShort(ms: number): string {
  const d = new Date(ms);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function formatNum(v: number): string {
  if (!Number.isFinite(v)) return '—';
  const abs = Math.abs(v);
  if (abs >= 1e9) return `${(v / 1e9).toFixed(2)}G`;
  if (abs >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${(v / 1e3).toFixed(2)}k`;
  if (abs < 0.01 && abs > 0) return v.toExponential(2);
  return v.toFixed(abs < 1 ? 3 : 2);
}

export const TimeSeriesChart: React.FC<TimeSeriesChartProps> = ({
  series,
  baselines = [],
  detections = [],
  events = [],
  height = 270,
  yLabel,
  showBaseline = true,
  showAnomalies = true,
  showEvents = true,
  syncHoverTs = null,
  onHoverTs,
  onBrushAction,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(new Set());
  const [localHoverTs, setLocalHoverTs] = useState<number | null>(null);
  const [dragStartTs, setDragStartTs] = useState<number | null>(null);
  const [dragCurrTs, setDragCurrTs] = useState<number | null>(null);
  const [brush, setBrush] = useState<BrushSelection | null>(null);

  const activeHoverTs = syncHoverTs ?? localHoverTs;
  const visibleSeries = useMemo(() => series.filter((s) => !hiddenIds.has(s.id)), [series, hiddenIds]);

  const width = 760;
  const padL = 56;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const { minT, maxT, minV, maxV } = useMemo(() => {
    let mnT = Infinity;
    let mxT = -Infinity;
    let mnV = Infinity;
    let mxV = -Infinity;

    for (const s of visibleSeries) {
      for (const p of s.samples) {
        if (p.timestamp < mnT) mnT = p.timestamp;
        if (p.timestamp > mxT) mxT = p.timestamp;
        if (p.value < mnV) mnV = p.value;
        if (p.value > mxV) mxV = p.value;
      }
    }
    if (showBaseline) {
      for (const b of baselines) {
        for (const p of b.points) {
          if (p.lower95 < mnV) mnV = p.lower95;
          if (p.upper95 > mxV) mxV = p.upper95;
        }
      }
    }

    if (!Number.isFinite(mnT) || mnT === mxT) {
      const now = Date.now();
      return { minT: now - 3_600_000, maxT: now, minV: 0, maxV: 1 };
    }
    const span = mxV - mnV || Math.max(Math.abs(mxV) * 0.2, 1);
    return {
      minT: mnT,
      maxT: mxT,
      minV: mnV - span * 0.08,
      maxV: mxV + span * 0.1,
    };
  }, [visibleSeries, baselines, showBaseline]);

  const xOf = (t: number) => padL + ((t - minT) / Math.max(1, maxT - minT)) * plotW;
  const yOf = (v: number) => padT + plotH - ((v - minV) / Math.max(1e-9, maxV - minV)) * plotH;

  const tsFromMouse = (e: React.MouseEvent<SVGSVGElement>): number => {
    const svg = svgRef.current;
    if (!svg) return minT;
    const rect = svg.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    const clamped = Math.max(padL, Math.min(padL + plotW, relX));
    return minT + ((clamped - padL) / plotW) * (maxT - minT);
  };

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const ts = tsFromMouse(e);
    setLocalHoverTs(ts);
    onHoverTs?.(ts);
    if (dragStartTs !== null) {
      setDragCurrTs(ts);
    }
  };

  const handleMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    const ts = tsFromMouse(e);
    setDragStartTs(ts);
    setDragCurrTs(ts);
    setBrush(null);
  };

  const handleMouseUp = () => {
    if (dragStartTs !== null && dragCurrTs !== null) {
      const a = Math.min(dragStartTs, dragCurrTs);
      const b = Math.max(dragStartTs, dragCurrTs);
      if (b - a > 15_000) {
        setBrush({ startMs: Math.round(a), endMs: Math.round(b) });
      }
    }
    setDragStartTs(null);
    setDragCurrTs(null);
  };

  const handleMouseLeave = () => {
    setLocalHoverTs(null);
    onHoverTs?.(null);
    if (dragStartTs !== null) handleMouseUp();
  };

  // Hover nearest values
  const hoverRows = useMemo(() => {
    if (activeHoverTs === null) return [];
    return visibleSeries.map((s, idx) => {
      let best = s.samples[0];
      let bestDist = Infinity;
      for (const p of s.samples) {
        const d = Math.abs(p.timestamp - activeHoverTs);
        if (d < bestDist) {
          bestDist = d;
          best = p;
        }
      }
      return {
        id: s.id,
        label: s.scope.service ? `${s.scope.service} (${s.name})` : s.id,
        color: SERIES_COLORS[idx % SERIES_COLORS.length],
        value: best?.value ?? NaN,
        timestamp: best?.timestamp ?? activeHoverTs,
      };
    });
  }, [activeHoverTs, visibleSeries]);

  const yTicks = useMemo(() => {
    const count = 4;
    return Array.from({ length: count + 1 }, (_, i) => minV + ((maxV - minV) * i) / count);
  }, [minV, maxV]);

  const xTicks = useMemo(() => {
    const count = 5;
    return Array.from({ length: count + 1 }, (_, i) => minT + ((maxT - minT) * i) / count);
  }, [minT, maxT]);

  const activeBrush =
    dragStartTs !== null && dragCurrTs !== null
      ? { startMs: Math.min(dragStartTs, dragCurrTs), endMs: Math.max(dragStartTs, dragCurrTs) }
      : brush;

  if (series.length === 0) {
    return (
      <div
        style={{
          height,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--text-muted)',
          fontSize: 12,
        }}
      >
        No time-series data loaded. Select a metric or execute an R expression.
      </div>
    );
  }

  return (
    <div style={{ position: 'relative', userSelect: 'none' }}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: '100%', height, display: 'block', cursor: 'crosshair' }}
        onMouseMove={handleMouseMove}
        onMouseDown={handleMouseDown}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseLeave}
      >
        {/* Horizontal grid & Y axis */}
        {yTicks.map((yv, i) => {
          const y = yOf(yv);
          return (
            <g key={i}>
              <line x1={padL} y1={y} x2={padL + plotW} y2={y} stroke="#1d2736" strokeWidth={1} />
              <text x={padL - 8} y={y + 3} textAnchor="end" fill="#73849c" fontSize={10} fontFamily="var(--font-mono)">
                {formatNum(yv)}
              </text>
            </g>
          );
        })}

        {/* X axis ticks */}
        {xTicks.map((tv, i) => {
          const x = xOf(tv);
          return (
            <g key={i}>
              <line x1={x} y1={padT} x2={x} y2={padT + plotH} stroke="#151d29" strokeWidth={1} />
              <text
                x={x}
                y={height - 8}
                textAnchor="middle"
                fill="#73849c"
                fontSize={10}
                fontFamily="var(--font-mono)"
              >
                {formatTimeShort(tv)}
              </text>
            </g>
          );
        })}

        {yLabel && (
          <text
            x={12}
            y={padT + plotH / 2}
            transform={`rotate(-90, 12, ${padT + plotH / 2})`}
            textAnchor="middle"
            fill="#64748b"
            fontSize={10}
          >
            {yLabel}
          </text>
        )}

        {/* Anomaly detection bands */}
        {showAnomalies &&
          detections.map((d) => {
            const sMs = Date.parse(d.start);
            const eMs = d.end ? Math.max(Date.parse(d.end), sMs + 60_000) : sMs + 60_000;
            if (eMs < minT || sMs > maxT) return null;
            const x1 = Math.max(padL, xOf(sMs));
            const x2 = Math.min(padL + plotW, xOf(eMs));
            return (
              <g key={d.id}>
                <rect
                  x={x1}
                  y={padT}
                  width={Math.max(4, x2 - x1)}
                  height={plotH}
                  fill="rgba(251, 113, 133, 0.14)"
                  stroke="rgba(251, 113, 133, 0.45)"
                  strokeWidth={1}
                />
              </g>
            );
          })}

        {/* Baseline 95% CI band + expected line */}
        {showBaseline &&
          baselines.slice(0, 1).map((bl) => {
            if (bl.points.length < 2) return null;
            const upper = bl.points.map((p) => `${xOf(p.timestamp)},${yOf(p.upper95)}`).join(' ');
            const lower = [...bl.points]
              .reverse()
              .map((p) => `${xOf(p.timestamp)},${yOf(p.lower95)}`)
              .join(' ');
            const expectedLine = bl.points.map((p) => `${xOf(p.timestamp)},${yOf(p.expected)}`).join(' ');
            return (
              <g key={bl.seriesId}>
                <polygon points={`${upper} ${lower}`} fill="rgba(56, 189, 248, 0.10)" />
                <polyline
                  points={expectedLine}
                  fill="none"
                  stroke="#94a3b8"
                  strokeWidth={1.25}
                  strokeDasharray="4 4"
                />
              </g>
            );
          })}

        {/* Platform event vertical markers */}
        {showEvents &&
          events.map((ev) => {
            const tMs = Date.parse(ev.start);
            if (Number.isNaN(tMs) || tMs < minT || tMs > maxT) return null;
            const x = xOf(tMs);
            const isScale = ev.tags.includes('#scale-up') || ev.tags.includes('#scale-down');
            const color = isScale ? '#34d399' : ev.tags.includes('#deploy') ? '#a78bfa' : '#fbbf24';
            return (
              <g key={ev.id}>
                <line x1={x} y1={padT} x2={x} y2={padT + plotH} stroke={color} strokeWidth={1.2} strokeDasharray="3 3" />
                <circle cx={x} cy={padT + 5} r={3.5} fill={color} />
                <text x={x + 4} y={padT + 10} fill={color} fontSize={9} fontFamily="var(--font-mono)">
                  {ev.type[0] || ev.tags[0] || '#event'}
                </text>
              </g>
            );
          })}

        {/* Data Series lines */}
        {visibleSeries.map((s, idx) => {
          if (s.samples.length < 2) return null;
          const color = SERIES_COLORS[idx % SERIES_COLORS.length];
          const pts = s.samples.map((p) => `${xOf(p.timestamp)},${yOf(p.value)}`).join(' ');
          return (
            <polyline
              key={s.id}
              points={pts}
              fill="none"
              stroke={color}
              strokeWidth={1.85}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          );
        })}

        {/* Brush selection rectangle */}
        {activeBrush && (
          <rect
            x={xOf(activeBrush.startMs)}
            y={padT}
            width={Math.max(2, xOf(activeBrush.endMs) - xOf(activeBrush.startMs))}
            height={plotH}
            fill="rgba(56, 189, 248, 0.18)"
            stroke="#38bdf8"
            strokeWidth={1.2}
          />
        )}

        {/* Synchronized Hover Crosshair */}
        {activeHoverTs !== null && activeHoverTs >= minT && activeHoverTs <= maxT && (
          <g>
            <line
              x1={xOf(activeHoverTs)}
              y1={padT}
              x2={xOf(activeHoverTs)}
              y2={padT + plotH}
              stroke="#64748b"
              strokeWidth={1}
              strokeDasharray="2 2"
            />
            {hoverRows.map((hr) =>
              Number.isFinite(hr.value) ? (
                <circle key={hr.id} cx={xOf(hr.timestamp)} cy={yOf(hr.value)} r={3.5} fill={hr.color} stroke="#0a0e14" strokeWidth={1.5} />
              ) : null,
            )}
          </g>
        )}
      </svg>

      {/* Hover Tooltip */}
      {hoverRows.length > 0 && activeHoverTs !== null && (
        <div
          style={{
            position: 'absolute',
            top: 8,
            right: 12,
            background: 'rgba(15, 20, 28, 0.94)',
            border: '1px solid var(--border-strong)',
            borderRadius: 6,
            padding: '6px 9px',
            pointerEvents: 'none',
            fontSize: 11,
            minWidth: 170,
            boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
          }}
        >
          <div className="mono" style={{ color: 'var(--text-muted)', marginBottom: 4 }}>
            {formatTimeShort(activeHoverTs)}
          </div>
          {hoverRows.slice(0, 6).map((hr) => (
            <div key={hr.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 5, color: 'var(--text-secondary)' }}>
                <span style={{ width: 7, height: 7, borderRadius: 2, background: hr.color, display: 'inline-block' }} />
                {hr.label}
              </span>
              <span className="mono" style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                {formatNum(hr.value)}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Brush Interval Action Bar (Section 33) */}
      {brush && onBrushAction && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            padding: '6px 10px',
            marginTop: 6,
            borderRadius: 6,
            background: 'rgba(56, 189, 248, 0.08)',
            border: '1px solid rgba(56, 189, 248, 0.3)',
            fontSize: 11,
          }}
        >
          <span className="mono" style={{ color: 'var(--accent-cyan)' }}>
            Selected: {formatTimeShort(brush.startMs)} → {formatTimeShort(brush.endMs)} (
            {Math.round((brush.endMs - brush.startMs) / 60_000)}m)
          </span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              className="btn sm primary"
              onClick={() => {
                onBrushAction('zoom', brush);
                setBrush(null);
              }}
            >
              Analyze interval
            </button>
            <button
              className="btn sm"
              onClick={() => {
                onBrushAction('correlate', brush);
                setBrush(null);
              }}
            >
              Find correlated
            </button>
            <button
              className="btn sm emerald"
              onClick={() => {
                onBrushAction('monitor', brush);
                setBrush(null);
              }}
            >
              Create monitor
            </button>
            <button className="btn sm" onClick={() => setBrush(null)}>
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Interactive Series Legend */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 6, paddingLeft: 4 }}>
        {series.map((s, idx) => {
          const isHidden = hiddenIds.has(s.id);
          const color = SERIES_COLORS[idx % SERIES_COLORS.length];
          const label = s.scope.service ? `${s.scope.service} · ${s.name}` : s.id;
          return (
            <button
              key={s.id}
              onClick={() => {
                const next = new Set(hiddenIds);
                if (next.has(s.id)) next.delete(s.id);
                else next.add(s.id);
                setHiddenIds(next);
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '2px 7px',
                borderRadius: 4,
                border: '1px solid var(--border-subtle)',
                background: isHidden ? 'transparent' : 'var(--bg-elevated)',
                color: isHidden ? 'var(--text-muted)' : 'var(--text-secondary)',
                textDecoration: isHidden ? 'line-through' : 'none',
                fontSize: 11,
                cursor: 'pointer',
              }}
            >
              <span style={{ width: 8, height: 3, borderRadius: 2, background: color, opacity: isHidden ? 0.3 : 1 }} />
              <span className="mono">{label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
