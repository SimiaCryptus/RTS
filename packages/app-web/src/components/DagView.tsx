import React from 'react';
import type { DependencyGraph, ExpressionNodeMeta } from '@observatory/shared';

const KIND_COLORS: Record<ExpressionNodeMeta['kind'], string> = {
  metric: 'var(--color-accent)',
  transform: 'var(--color-brand)',
  register: 'var(--color-violet)',
  baseline: 'var(--color-emerald)',
  anomaly: 'var(--color-amber)',
  monitor: 'var(--color-rose)',
  event: 'color-mix(in oklab, var(--color-rose) 65%, var(--color-violet))',
  plot: 'color-mix(in oklab, var(--color-emerald) 60%, var(--color-accent))',
  other: 'var(--color-text-muted)',
};

interface DagViewProps {
  dag: DependencyGraph;
  onSelectNode?: (node: ExpressionNodeMeta) => void;
}

export const DagView: React.FC<DagViewProps> = ({ dag, onSelectNode }) => {
  if (dag.nodes.length === 0) {
    return (
      <div style={{ padding: 20, color: 'var(--text-muted)' }}>
        No named expressions discovered yet. Define expressions like <code className="mono">cpu &lt;- metrics(...)</code>{' '}
        in your workspace <code className="mono">.R</code> files.
      </div>
    );
  }

  // Group into topological depth layers
  const depthMap = new Map<string, number>();
  for (const id of dag.topologicalOrder) {
    const node = dag.nodes.find((n) => n.id === id);
    if (!node) continue;
    const d = node.dependencies.reduce((m, dep) => Math.max(m, (depthMap.get(dep) ?? 0) + 1), 0);
    depthMap.set(id, d);
  }

  const maxDepth = Math.max(0, ...depthMap.values());
  const layers: ExpressionNodeMeta[][] = Array.from({ length: maxDepth + 1 }, () => []);
  for (const n of dag.nodes) {
    layers[depthMap.get(n.id) ?? 0].push(n);
  }

  const colW = 210;
  const rowH = 74;
  const nodeW = 172;
  const nodeH = 48;
  const maxRows = Math.max(1, ...layers.map((l) => l.length));
  const svgW = Math.max(600, (maxDepth + 1) * colW + 40);
  const svgH = Math.max(260, maxRows * rowH + 40);

  const pos = new Map<string, { x: number; y: number }>();
  layers.forEach((layer, colIdx) => {
    layer.forEach((n, rowIdx) => {
      pos.set(n.id, { x: 24 + colIdx * colW, y: 24 + rowIdx * rowH });
    });
  });

  return (
    <div style={{ overflow: 'auto', height: '100%', padding: 8 }}>
      <div style={{ display: 'flex', gap: 10, marginBottom: 8, flexWrap: 'wrap', fontSize: 11 }}>
        {Object.entries(KIND_COLORS).map(([k, col]) => (
          <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--text-secondary)' }}>
            <span style={{ width: 8, height: 8, borderRadius: 2, background: col }} />
            {k}
          </span>
        ))}
      </div>
      <svg width={svgW} height={svgH} style={{ display: 'block' }}>
        <defs>
          <marker id="dag-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--color-border-strong)" />
          </marker>
        </defs>

        {dag.edges.map((e, idx) => {
          const from = pos.get(e.from);
          const to = pos.get(e.to);
          if (!from || !to) return null;
          const x1 = from.x + nodeW;
          const y1 = from.y + nodeH / 2;
          const x2 = to.x;
          const y2 = to.y + nodeH / 2;
          const mx = (x1 + x2) / 2;
          return (
            <path
              key={idx}
              d={`M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`}
              fill="none"
              stroke="var(--color-border-strong)"
              strokeWidth={1.5}
              markerEnd="url(#dag-arrow)"
            />
          );
        })}

        {dag.nodes.map((n) => {
          const p = pos.get(n.id);
          if (!p) return null;
          const color = KIND_COLORS[n.kind] ?? 'var(--color-text-muted)';
          return (
            <g
              key={n.id}
              transform={`translate(${p.x}, ${p.y})`}
              style={{ cursor: 'pointer' }}
              onClick={() => onSelectNode?.(n)}
            >
              <rect
                width={nodeW}
                height={nodeH}
                rx={6}
                fill="var(--color-surface-2)"
                stroke={color}
                strokeWidth={1.4}
              />
              <rect width={4} height={nodeH} rx={2} fill={color} />
              <text x={12} y={19} fill="var(--color-text)" fontSize={12} fontWeight={600} fontFamily="var(--font-mono)">
                {n.id.length > 20 ? `${n.id.slice(0, 19)}…` : n.id}
              </text>
              <text x={12} y={36} fill="var(--color-text-muted)" fontSize={10} fontFamily="var(--font-mono)">
                {n.kind} · {n.filePath.split('/').pop()}:{n.line}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};
