import React from 'react';
import type { EventRelativeResult } from '@observatory/shared';

export const EventRelativeChart: React.FC<{ result: EventRelativeResult; height?: number }> = ({
  result,
  height = 240,
}) => {
  const pts = result.series;
  if (pts.length < 2) {
    return (
      <div style={{ height, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>
        Not enough telemetry points around matched events.
      </div>
    );
  }

  const width = 720;
  const padL = 56;
  const padR = 16;
  const padT = 18;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const minTau = Math.min(...pts.map((p) => p.tauMinutes));
  const maxTau = Math.max(...pts.map((p) => p.tauMinutes));
  const minV = Math.min(...pts.map((p) => p.q25)) * 0.92;
  const maxV = Math.max(...pts.map((p) => p.q95)) * 1.08;

  const xOf = (t: number) => padL + ((t - minTau) / Math.max(1, maxTau - minTau)) * plotW;
  const yOf = (v: number) => padT + plotH - ((v - minV) / Math.max(1e-9, maxV - minV)) * plotH;

  const iqrUpper = pts.map((p) => `${xOf(p.tauMinutes)},${yOf(p.q75)}`).join(' ');
  const iqrLower = [...pts]
    .reverse()
    .map((p) => `${xOf(p.tauMinutes)},${yOf(p.q25)}`)
    .join(' ');
  const medianLine = pts.map((p) => `${xOf(p.tauMinutes)},${yOf(p.median)}`).join(' ');
  const q95Line = pts.map((p) => `${xOf(p.tauMinutes)},${yOf(p.q95)}`).join(' ');
  const zeroX = xOf(0);

  return (
    <div>
      <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', marginBottom: 10 }}>
        <div className="stat-box">
          <div className="stat-label">Matched Events</div>
          <div className="stat-val">{result.matchedEvents.length}</div>
        </div>
        <div className="stat-box">
          <div className="stat-label">Pre-Event Median (τ &lt; 0)</div>
          <div className="stat-val">{result.preMedian.toFixed(4)}</div>
        </div>
        <div className="stat-box">
          <div className="stat-label">Post-Event Median (τ &gt; 0)</div>
          <div className="stat-val">{result.postMedian.toFixed(4)}</div>
        </div>
        <div className="stat-box">
          <div className="stat-label">Peak Post Delta</div>
          <div
            className="stat-val"
            style={{ color: result.peakDeltaPct > 0 ? 'var(--accent-amber)' : 'var(--accent-emerald)' }}
          >
            {result.peakDeltaPct > 0 ? '+' : ''}
            {result.peakDeltaPct}%
          </div>
        </div>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height, display: 'block' }}>
        {/* Grid */}
        {[0, 0.25, 0.5, 0.75, 1].map((frac, idx) => {
          const v = minV + (maxV - minV) * frac;
          const y = yOf(v);
          return (
            <g key={idx}>
              <line x1={padL} y1={y} x2={padL + plotW} y2={y} stroke="#1d2736" />
              <text x={padL - 8} y={y + 3} textAnchor="end" fill="#73849c" fontSize={10} fontFamily="var(--font-mono)">
                {v.toFixed(v < 1 ? 3 : 1)}
              </text>
            </g>
          );
        })}

        {/* τ = 0 event anchor line */}
        <line x1={zeroX} y1={padT} x2={zeroX} y2={padT + plotH} stroke="#34d399" strokeWidth={1.6} strokeDasharray="4 3" />
        <text x={zeroX + 5} y={padT + 11} fill="#34d399" fontSize={10} fontFamily="var(--font-mono)">
          τ = 0 ({result.eventTag})
        </text>

        {/* IQR band */}
        <polygon points={`${iqrUpper} ${iqrLower}`} fill="rgba(56, 189, 248, 0.16)" />
        {/* q95 line */}
        <polyline points={q95Line} fill="none" stroke="#fbbf24" strokeWidth={1.3} strokeDasharray="4 3" />
        {/* Median line */}
        <polyline points={medianLine} fill="none" stroke="#38bdf8" strokeWidth={2.2} />

        {/* X labels */}
        {[-result.beforeMinutes, Math.round(-result.beforeMinutes / 2), 0, Math.round(result.afterMinutes / 2), result.afterMinutes].map(
          (tau, i) => (
            <text
              key={i}
              x={xOf(tau)}
              y={height - 8}
              textAnchor="middle"
              fill="#73849c"
              fontSize={10}
              fontFamily="var(--font-mono)"
            >
              {tau > 0 ? `+${tau}m` : `${tau}m`}
            </text>
          ),
        )}
      </svg>
      <div style={{ display: 'flex', gap: 14, fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
        <span>
          <strong style={{ color: '#38bdf8' }}>━</strong> Median P(metric | τ)
        </span>
        <span>
          <strong style={{ color: '#fbbf24' }}>╌</strong> 95th percentile
        </span>
        <span>
          <strong style={{ color: 'rgba(56,189,248,0.6)' }}>■</strong> IQR (q25–q75)
        </span>
      </div>
    </div>
  );
};
