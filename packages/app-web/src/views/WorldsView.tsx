import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Code2,
  Database,
  Globe2,
  LineChart,
  Search,
  Sparkles,
  Upload,
} from 'lucide-react';
import type {
  BaselineResult,
  CatalogDataset,
  DetectionEvent,
  ForecastObservation,
  MetricSeries,
  SemanticDiagnostic,
} from '@observatory/shared';
import { api } from '../lib/api';
import { TimeSeriesChart } from '../components/TimeSeriesChart';

export interface WorldCardDef {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  starterFile: string;
  defaultDatasetId: string;
}

export const COMPOSED_WORLDS: WorldCardDef[] = [
  {
    id: 'us-economic-pulse',
    title: 'US Economic Pulse',
    subtitle: 'CPI inflation, unemployment, Fed funds, WTI crude, and live recession markets.',
    badge: 'DBnomics + Markets',
    starterFile: 'analysis/us-economic-pulse.R',
    defaultDatasetId: 'us_cpi_all_items',
  },
  {
    id: 'global-country-observatory',
    title: 'Global Country Observatory',
    subtitle: 'World Bank GDP, Our World in Data indicators, and GDELT media attention & tone.',
    badge: 'WB + OWID + GDELT',
    starterFile: 'analysis/global-observatory.R',
    defaultDatasetId: 'gdelt_inflation_attention',
  },
  {
    id: 'confidence-observatory',
    title: 'Confidence Observatory',
    subtitle: 'Polymarket & Kalshi probabilities, spreads, Brier calibration, and cross-venue disagreement.',
    badge: 'Polymarket + Kalshi',
    starterFile: 'analysis/confidence-calibration.R',
    defaultDatasetId: 'polymarket_us_recession',
  },
  {
    id: 'incident-lab',
    title: 'Operational Incident Lab',
    subtitle: "Offline causal traps: coordinated omission, Simpson's paradox, and delayed deploy leaks.",
    badge: '100% Offline',
    starterFile: 'analysis/incident-lab.R',
    defaultDatasetId: 'syn_simpsons_latency',
  },
];

interface WorldsViewProps {
  timeRange: string;
  activeWorldId: string;
  onSelectWorld: (worldId: string) => void;
  onOpenInWorkspace: (rCode: string) => void;
  onOpenSourceFile: (path: string) => void;
  onDatasetsChanged: () => void;
}

export const WorldsView: React.FC<WorldsViewProps> = ({
  timeRange,
  activeWorldId,
  onSelectWorld,
  onOpenInWorkspace,
  onOpenSourceFile,
  onDatasetsChanged,
}) => {
  const [datasets, setDatasets] = useState<CatalogDataset[]>([]);
  const [search, setSearch] = useState('');
  const [selectedDatasetId, setSelectedDatasetId] = useState<string>('');
  const [series, setSeries] = useState<MetricSeries[]>([]);
  const [baselines, setBaselines] = useState<BaselineResult[]>([]);
  const [detections, setDetections] = useState<DetectionEvent[]>([]);
  const [diagnostics, setDiagnostics] = useState<SemanticDiagnostic[]>([]);
  const [forecasts, setForecasts] = useState<ForecastObservation[]>([]);
  const [loadingChart, setLoadingChart] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);

  const activeWorld = COMPOSED_WORLDS.find((w) => w.id === activeWorldId) ?? COMPOSED_WORLDS[0];

  const loadCatalog = useCallback(async () => {
    if (!api.listCatalogDatasets) return;
    const res = await api.listCatalogDatasets({
      worldId: search.trim() ? undefined : activeWorldId,
      query: search.trim() || undefined,
    });
    setDatasets(res.datasets);
    if (res.datasets.length > 0 && !res.datasets.some((d) => d.id === selectedDatasetId)) {
      const preferred = res.datasets.find((d) => d.id === activeWorld.defaultDatasetId) ?? res.datasets[0];
      setSelectedDatasetId(preferred.id);
    }
  }, [activeWorldId, activeWorld.defaultDatasetId, search, selectedDatasetId]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  useEffect(() => {
    if (activeWorldId === 'confidence-observatory' || activeWorldId === 'us-economic-pulse') {
      void api.listForecasts?.().then((res) => setForecasts(res.forecasts.slice(0, 8))).catch(() => {});
    }
  }, [activeWorldId]);

  useEffect(() => {
    if (!selectedDatasetId) return;
    let cancelled = false;
    setLoadingChart(true);
    void api
      .executePlan({
        ast: { kind: 'MetricExpr', selector: selectedDatasetId, start: timeRange, end: 'now' },
        start: timeRange,
        end: 'now',
        includeBaseline: true,
        includeDetections: true,
      })
      .then((res) => {
        if (cancelled) return;
        setSeries(res.worldFrame.series ?? []);
        setBaselines(res.baselines);
        setDetections(res.detections);
        setDiagnostics(res.plan.diagnostics ?? []);
      })
      .catch(() => {
        if (!cancelled) setSeries([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingChart(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedDatasetId, timeRange]);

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
      setUploadStatus(`Loaded "${res.dataset.title}" (${res.dataset.id})`);
      setSearch(res.dataset.id);
      setSelectedDatasetId(res.dataset.id);
      onDatasetsChanged();
      await loadCatalog();
    } catch (err) {
      setUploadStatus(`Upload error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      ev.target.value = '';
    }
  };

  const selectedDataset = datasets.find((d) => d.id === selectedDatasetId);

  return (
    <div style={{ flex: 1, overflow: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Hero Hook Banner */}
      <div className="card" style={{ borderColor: 'rgba(56, 189, 248, 0.35)' }}>
        <div className="card-body" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <Sparkles size={15} color="var(--accent-cyan)" />
              <span style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.8, color: 'var(--accent-cyan)', fontWeight: 600 }}>
                Browser-Native Statistical Observatory · Zero Installation
              </span>
            </div>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>
              Where do markets, official forecasts, measurements, and media signals currently disagree?
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--text-secondary)' }}>
              Explore public datasets from DBnomics, Our World in Data, GDELT, Polymarket, and Kalshi — or drop your own CSV/JSON — and interrogate them live in R (webR WASM).
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn primary" onClick={() => onOpenSourceFile(activeWorld.starterFile)}>
              <Code2 size={13} /> Open {activeWorld.title} in R
            </button>
            <label className="btn" style={{ cursor: 'pointer' }}>
              <Upload size={13} /> Upload CSV / JSON
              <input
                type="file"
                accept=".csv,.tsv,.json,.ndjson,.jsonl"
                style={{ display: 'none' }}
                onChange={(e) => void handleFileUpload(e)}
              />
            </label>
          </div>
        </div>
      </div>

      {uploadStatus && (
        <div className="pill ok" style={{ alignSelf: 'flex-start' }}>
          {uploadStatus}
        </div>
      )}

      {/* 4 Composed World Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
        {COMPOSED_WORLDS.map((w) => {
          const active = w.id === activeWorldId;
          return (
            <button
              key={w.id}
              onClick={() => {
                setSearch('');
                onSelectWorld(w.id);
                setSelectedDatasetId(w.defaultDatasetId);
              }}
              className="card"
              style={{
                textAlign: 'left',
                cursor: 'pointer',
                padding: 12,
                borderColor: active ? 'var(--accent-cyan)' : undefined,
                background: active ? 'rgba(56, 189, 248, 0.08)' : undefined,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span style={{ fontWeight: 600, fontSize: 13, color: 'var(--text-primary)' }}>{w.title}</span>
                <span className={`pill ${active ? 'cyan' : ''}`} style={{ fontSize: 10 }}>{w.badge}</span>
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-secondary)', lineHeight: 1.4 }}>{w.subtitle}</div>
            </button>
          );
        })}
      </div>

      {/* Main Split: Semantic Catalog + Live Preview Chart */}
      <div style={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: 14, minHeight: 380 }}>
        {/* Left: Catalog Search & Dataset Picker */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div className="card-header">
            <span className="card-title">
              <Database size={13} color="var(--accent-cyan)" /> Semantic Catalog ({datasets.length})
            </span>
          </div>
          <div style={{ padding: '8px 10px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Search size={13} color="var(--text-muted)" />
            <input
              type="text"
              placeholder="Search #tags, provider, or title..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ flex: 1, fontSize: 12 }}
            />
          </div>
          <div style={{ flex: 1, overflow: 'auto', padding: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
            {datasets.map((ds) => {
              const isSelected = ds.id === selectedDatasetId;
              return (
                <button
                  key={ds.id}
                  onClick={() => setSelectedDatasetId(ds.id)}
                  style={{
                    textAlign: 'left',
                    padding: '8px 10px',
                    borderRadius: 6,
                    border: `1px solid ${isSelected ? 'var(--accent-cyan)' : 'var(--border-subtle)'}`,
                    background: isSelected ? 'rgba(56, 189, 248, 0.1)' : 'rgba(255,255,255,0.02)',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-primary)' }}>{ds.title}</span>
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 3 }}>
                    {ds.provider} · {ds.frequency} · {ds.unit}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 5 }}>
                    {ds.tags.slice(0, 4).map((t) => (
                      <span key={t} className="tag-chip" style={{ fontSize: 10 }}>{t}</span>
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Live Preview + Semantic Honesty Diagnostics */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="card">
            <div className="card-header">
              <span className="card-title">
                <LineChart size={14} color="var(--accent-cyan)" />{' '}
                {selectedDataset ? selectedDataset.title : 'Select a dataset'}
              </span>
              {selectedDataset && (
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    className="btn sm primary"
                    onClick={() =>
                      onOpenInWorkspace(
                        `# Interrogate ${selectedDataset.title}\nx <- measurements("${selectedDataset.id}", start = time_window) |> collect()\nsummary(x)\nplot(x, main = "${selectedDataset.title}")\n`,
                      )
                    }
                  >
                    <Code2 size={12} /> Analyze in R
                  </button>
                </div>
              )}
            </div>
            <div className="card-body">
              {selectedDataset && (
                <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginBottom: 8 }}>
                  {selectedDataset.description} · Source:{' '}
                  <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-cyan)' }}>
                    {selectedDataset.provider}/{selectedDataset.dataset}
                  </span>
                </div>
              )}

              {diagnostics.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
                  {diagnostics.map((d, idx) => (
                    <div
                      key={idx}
                      style={{
                        padding: '6px 10px',
                        borderRadius: 6,
                        fontSize: 11,
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 8,
                        background: d.severity === 'warning' ? 'rgba(245, 158, 11, 0.12)' : 'rgba(56, 189, 248, 0.1)',
                        border: `1px solid ${d.severity === 'warning' ? 'rgba(245, 158, 11, 0.35)' : 'rgba(56, 189, 248, 0.3)'}`,
                      }}
                    >
                      <AlertTriangle size={13} color={d.severity === 'warning' ? 'var(--accent-amber)' : 'var(--accent-cyan)'} style={{ flexShrink: 0, marginTop: 1 }} />
                      <div>
                        <strong>{d.code}:</strong> {d.message}
                        {d.suggestion && <div style={{ color: 'var(--text-muted)', marginTop: 2 }}>{d.suggestion}</div>}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {loadingChart ? (
                <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)', fontSize: 12 }}>
                  Fetching observations...
                </div>
              ) : series.length > 0 ? (
                <TimeSeriesChart
                  series={series}
                  baselines={baselines}
                  detections={detections}
                  height={260}
                  yLabel={selectedDataset?.unit}
                />
              ) : (
                <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)', fontSize: 12 }}>
                  No observations loaded for this selector.
                </div>
              )}
            </div>
          </div>

          {/* Live Confidence Markets Table when in Confidence or Economic Pulse world */}
          {(activeWorldId === 'confidence-observatory' || activeWorldId === 'us-economic-pulse') && forecasts.length > 0 && (
            <div className="card">
              <div className="card-header">
                <span className="card-title">
                  <Activity size={14} color="var(--accent-emerald)" /> Live Confidence Sensors (Polymarket &amp; Kalshi)
                </span>
                <span className="pill cyan">
                  <Globe2 size={11} /> {forecasts.length} contracts
                </span>
              </div>
              <div className="card-body" style={{ overflowX: 'auto', padding: 0 }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Source</th>
                      <th>Question</th>
                      <th>Prob</th>
                      <th>Spread</th>
                      <th>Volume</th>
                    </tr>
                  </thead>
                  <tbody>
                    {forecasts.map((f) => (
                      <tr key={`${f.source}-${f.questionId}`}>
                        <td><span className="pill">{f.source}</span></td>
                        <td style={{ maxWidth: 360 }}>{f.title}</td>
                        <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                          {f.probability !== undefined ? `${(f.probability * 100).toFixed(1)}%` : '—'}
                        </td>
                        <td style={{ fontFamily: 'var(--font-mono)' }}>
                          {f.spread !== undefined ? `${(f.spread * 100).toFixed(1)}¢` : '—'}
                        </td>
                        <td style={{ fontFamily: 'var(--font-mono)' }}>
                          {f.volume ? `$${Math.round(f.volume).toLocaleString()}` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
