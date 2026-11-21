import React from 'react';
import type { WorldFrameRow } from '@observatory/shared';

interface DataframeGridProps {
  columns: string[];
  rows: WorldFrameRow[];
  tags?: string[];
  semanticType?: string;
}

export const DataframeGrid: React.FC<DataframeGridProps> = ({ columns, rows, tags = [], semanticType }) => {
  if (columns.length === 0 || rows.length === 0) {
    return (
      <div style={{ padding: 18, color: 'var(--text-muted)', fontSize: 12 }}>
        No dataframe rows yet. Materialize an expression via <code className="mono">collect()</code>,{' '}
        <code className="mono">summary()</code>, or <code className="mono">register()</code>.
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '6px 10px',
          borderBottom: '1px solid var(--border-subtle)',
          fontSize: 11,
          color: 'var(--text-secondary)',
          flexWrap: 'wrap',
        }}
      >
        <span className="pill cyan">{semanticType || 'world_frame'}</span>
        <span className="mono">
          {rows.length} rows × {columns.length} cols
        </span>
        {tags.map((t) => (
          <span key={t} className="tag-chip">
            {t}
          </span>
        ))}
      </div>
      <div style={{ flex: 1, overflow: 'auto' }}>
        <table className="data-table">
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 200).map((r, i) => (
              <tr key={i}>
                {columns.map((c) => {
                  const val = r[c];
                  const formatted =
                    val === null || val === undefined
                      ? 'NA'
                      : typeof val === 'number'
                        ? Number.isInteger(val)
                          ? String(val)
                          : val.toFixed(4)
                        : String(val);
                  return (
                    <td key={c} className={typeof val === 'number' || c === 'timestamp' ? 'mono' : undefined}>
                      {formatted}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
