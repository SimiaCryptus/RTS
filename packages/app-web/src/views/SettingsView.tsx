import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cpu,
  Database,
  Download,
  Layers,
  Link2,
  Palette,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Terminal,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import type {
  AppConfig,
  CatalogConfigState,
  CustomCatalogEntry,
  DataSource,
  GcxStatus,
  MetricSetConfigField,
  MetricSetDefinition,
  Provenance,
} from '@observatory/shared';
import { api, setBridgeUrl } from '../lib/api';
import { getUrlParam, updateUrlParams, useUrlSearch } from '../lib/url-state';
import { TabList } from '../components/TabList';
import { useTheme } from '../lib/theme';
import type { SerializedOdpkg } from '../lib/browser-workspace';
import { CustomSeriesPanel } from '../components/CustomSeriesPanel';

export type SettingsTabId = 'catalog' | 'appearance' | 'storage' | 'connections' | 'provenance';
const VALID_SETTINGS_TABS: readonly SettingsTabId[] = ['catalog', 'appearance', 'storage', 'connections', 'provenance'];

interface SettingsViewProps {
  initialTab?: SettingsTabId;
  onConfigUpdated: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ initialTab = 'catalog', onConfigUpdated }) => {
  useUrlSearch();
  const { preference: themePreference, activeTheme, themes, setTheme } = useTheme();
  const rawSub = getUrlParam('sub');
  const activeTab: SettingsTabId =
    rawSub && (VALID_SETTINGS_TABS as readonly string[]).includes(rawSub)
      ? (rawSub as SettingsTabId)
      : initialTab;
  const setActiveTab = (tab: SettingsTabId) =>
    updateUrlParams({ sub: tab === 'catalog' ? null : tab }, { push: true });

  const [config, setConfig] = useState<AppConfig | null>(null);
  const [gcxStatus, setGcxStatus] = useState<GcxStatus | null>(null);
  const [datasources, setDatasources] = useState<DataSource[]>([]);
  const [storeStats, setStoreStats] = useState<Record<string, number>>({});
  const [provenance, setProvenance] = useState<Provenance[]>([]);
  const [metricSets, setMetricSets] = useState<MetricSetDefinition[]>([]);
  const [catalogConfig, setCatalogConfig] = useState<CatalogConfigState>({ sets: {}, customEntries: [] });
  const [expandedSets, setExpandedSets] = useState<Record<string, boolean>>({
    'us-macro': true,
    'global-macro': true,
  });

  const [bridgeInput, setBridgeInput] = useState<string>(
    () => (typeof localStorage !== 'undefined' ? localStorage.getItem('observatory:bridge-url') || '' : ''),
  );
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = async () => {
    const [cfg, health, ds, prov, setsRes] = await Promise.all([
      api.getConfig(),
      api.health(),
      api.listDatasources(),
      api.listProvenance(),
      api.listMetricSets ? api.listMetricSets() : Promise.resolve({ sets: [], config: { sets: {}, customEntries: [] } }),
    ]);
    setConfig(cfg);
    setGcxStatus(health.gcx);
    setStoreStats(health.store);
    setDatasources(ds.datasources);
    setProvenance(prov.records);
    setMetricSets(setsRes.sets);
    setCatalogConfig(setsRes.config);
  };

  useEffect(() => {
    void load();
  }, []);

  const applyCatalogUpdate = async (nextConfig: CatalogConfigState, notice?: string) => {
    if (!api.updateCatalogConfig) return;
    const res = await api.updateCatalogConfig(nextConfig);
    setMetricSets(res.sets);
    setCatalogConfig(res.config);
    if (notice) setMessage(notice);
    onConfigUpdated();
  };

  const handleToggleSet = async (setDef: MetricSetDefinition) => {
    const nextConfig: CatalogConfigState = {
      ...catalogConfig,
      sets: {
        ...catalogConfig.sets,
        [setDef.id]: {
          ...catalogConfig.sets[setDef.id],
          enabled: !setDef.enabled,
          config: catalogConfig.sets[setDef.id]?.config ?? setDef.config,
        },
      },
    };
    await applyCatalogUpdate(
      nextConfig,
      `${setDef.name} ${!setDef.enabled ? 'enabled' : 'disabled'} in catalog.`,
    );
  };

  const handleUpdateSetField = async (
    setDef: MetricSetDefinition,
    fieldKey: string,
    value: string | string[],
  ) => {
    const currentSetCfg = {
      ...setDef.config,
      ...(catalogConfig.sets[setDef.id]?.config ?? {}),
      [fieldKey]: value,
    };
    const nextConfig: CatalogConfigState = {
      ...catalogConfig,
      sets: {
        ...catalogConfig.sets,
        [setDef.id]: {
          enabled: catalogConfig.sets[setDef.id]?.enabled ?? setDef.enabled,
          config: currentSetCfg,
        },
      },
    };
    await applyCatalogUpdate(nextConfig, `Updated "${setDef.name}" configuration.`);
  };

  const handleToggleMultiOption = async (
    setDef: MetricSetDefinition,
    field: MetricSetConfigField,
    optionVal: string,
  ) => {
    const current = Array.isArray(setDef.config[field.key])
      ? (setDef.config[field.key] as string[])
      : [];
    const exists = current.includes(optionVal);
    const next = exists ? current.filter((v) => v !== optionVal) : [...current, optionVal];
    if (next.length === 0) {
      setMessage(`At least one option must remain selected for ${field.label}.`);
      return;
    }
    await handleUpdateSetField(setDef, field.key, next);
  };

  const handleAddCustomSeries = async (entry: CustomCatalogEntry) => {
    if (!api.addCustomCatalogEntry) return;
    const res = await api.addCustomCatalogEntry(entry);
    setMetricSets(res.sets);
    setCatalogConfig(res.config);
    setMessage(`Added custom series "${entry.title}" (${entry.id}) to catalog.`);
    onConfigUpdated();
  };

  const handleRemoveCustomSeries = async (id: string) => {
    if (!api.removeCustomCatalogEntry) return;
    const res = await api.removeCustomCatalogEntry(id);
    setMetricSets(res.sets);
    setCatalogConfig(res.config);
    setMessage(`Removed custom series ${id}.`);
    onConfigUpdated();
  };

  const handleSave = async () => {
    if (!config) return;
    setSaving(true);
    setMessage(null);
    try {
      const updated = await api.updateConfig(config);
      setConfig(updated);
      const status = await api.detectGcx(updated.gcxBinaryPath);
      setGcxStatus(status);
      const ds = await api.listDatasources().catch(() => ({ datasources: [] }));
      setDatasources(ds.datasources);
      setMessage('Configuration saved.');
      onConfigUpdated();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleProbeGcx = async () => {
    const status = await api.detectGcx(config?.gcxBinaryPath || 'gcx');
    setGcxStatus(status);
  };

  const handleExportOdpkg = async () => {
    if (!api.exportOdpkg) return;
    const pkg = await api.exportOdpkg({
      id: `observatory-workspace-${new Date().toISOString().slice(0, 10)}`,
      title: 'Observatory Workspace Export',
      description: 'Portable Observatory Data Package (.odpkg.json)',
      tags: ['#observatory', '#workspace'],
    });
    const blob = new Blob([JSON.stringify(pkg, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${pkg.manifest.id}.odpkg.json`;
    a.click();
    URL.revokeObjectURL(url);
    setMessage('Exported portable .odpkg.json workspace bundle.');
  };

  const handleImportOdpkg = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file || !api.importOdpkg) return;
    try {
      const parsed = JSON.parse(await file.text()) as SerializedOdpkg;
      const res = await api.importOdpkg(parsed);
      setMessage(`Imported ${res.importedFiles} workspace files from ${file.name}.`);
      onConfigUpdated();
    } catch (err) {
      setMessage(`Import failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      ev.target.value = '';
    }
  };

  const handleClearCache = async () => {
    await api.clearCache?.(false);
    await load();
    setMessage('Cleared browser query cache (pinned datasets preserved).');
  };

  const handleApplyBridge = async (url: string | null) => {
    setBridgeUrl(url);
    setBridgeInput(url ?? '');
    setMessage(url ? `Connected to companion bridge at ${url}.` : 'Switched to 100% in-browser static PWA runtime.');
    onConfigUpdated();
    await load();
  };

  if (!config) return <div style={{ padding: 20, color: 'var(--text-muted)' }}>Loading configuration...</div>;

  const totalEnabledDatasets = metricSets.filter((s) => s.enabled).reduce((acc, s) => acc + s.datasets.length, 0);

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }}>
      {/* Settings Tab Bar */}
      <div className="tabs" style={{ justifyContent: 'space-between', alignItems: 'center', paddingRight: 16 }}>
        <TabList<SettingsTabId>
          ariaLabel="Settings sections"
          idPrefix="settings-sub"
          className="tabs-inline"
          activeId={activeTab}
          onSelect={setActiveTab}
          items={[
            {
              id: 'catalog',
              label: (
                <>
                  <SlidersHorizontal size={13} /> Catalog &amp; Metric Sets ({totalEnabledDatasets})
                </>
              ),
            },
            {
              id: 'appearance',
              label: (
                <>
                  <Palette size={13} /> Appearance ({themes.length})
                </>
              ),
            },
            {
              id: 'storage',
              label: (
                <>
                  <Database size={13} /> Storage &amp; Portability
                </>
              ),
            },
            {
              id: 'connections',
              label: (
                <>
                  <Link2 size={13} /> Connections &amp; Bridge
                </>
              ),
            },
            {
              id: 'provenance',
              label: (
                <>
                  <ShieldCheck size={13} /> Provenance &amp; Audit ({provenance.length})
                </>
              ),
            },
          ]}
        />
        {message && (
          <span className="pill ok" style={{ maxWidth: 420, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {message}
          </span>
        )}
      </div>

      {/* Single Full-Height Scrollable Tab Body (no nested cramped card scrollbars) */}
      <div
        id={`settings-sub-panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`settings-sub-tab-${activeTab}`}
        className="pane-scroll"
        style={{ flex: 1, overflow: 'auto', padding: 20 }}
      >
        <div style={{ maxWidth: 1080, display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* TAB 1: CATALOG & METRIC SETS */}
          {activeTab === 'catalog' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 16 }}>Expandable Metric Catalog &amp; Configurable Sets</h2>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 3 }}>
                    Enable, disable, or customize metric sets (countries, indicators, GDELT topics, or custom DBnomics/OWID series). Changes apply immediately across Explore, Dashboards, Workspace, and Monitors.
                  </div>
                </div>
                <span className="pill cyan">
                  <Layers size={12} /> {metricSets.filter((s) => s.enabled).length}/{metricSets.length} sets active · {totalEnabledDatasets} datasets
                </span>
              </div>

              {metricSets.map((setDef) => {
                const isExpanded = Boolean(expandedSets[setDef.id]);
                const totalSeries = setDef.datasets.reduce(
                  (acc, d) => acc + (d.seriesMembers?.length ?? d.countries?.length ?? 1),
                  0,
                );
                return (
                  <div key={setDef.id} className="card" style={{ flexShrink: 0, opacity: setDef.enabled ? 1 : 0.65 }}>
                    <div className="card-header" style={{ padding: '11px 14px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                        <button
                          className="btn sm"
                          style={{ padding: '3px 6px' }}
                          onClick={() => setExpandedSets((p) => ({ ...p, [setDef.id]: !p[setDef.id] }))}
                          title={isExpanded ? 'Collapse' : 'Expand configuration'}
                        >
                          {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                        </button>
                        <div style={{ minWidth: 0 }}>
                          <div className="card-title" style={{ fontSize: 13 }}>
                            {setDef.name}
                            <span className="pill" style={{ fontSize: 10 }}>{setDef.provider}</span>
                            <span className="pill cyan" style={{ fontSize: 10 }}>
                              {setDef.datasets.length} datasets · {totalSeries} series
                            </span>
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                            {setDef.description}
                          </div>
                        </div>
                      </div>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer', flexShrink: 0 }}>
                        <input
                          type="checkbox"
                          checked={setDef.enabled}
                          onChange={() => void handleToggleSet(setDef)}
                        />
                        {setDef.enabled ? 'Enabled' : 'Disabled'}
                      </label>
                    </div>

                    {isExpanded && (
                      <div className="card-body" style={{ overflow: 'visible', display: 'flex', flexDirection: 'column', gap: 14 }}>
                        {setDef.configurable && setDef.configSchema.length > 0 && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                            {setDef.configSchema.map((field) => {
                              if (field.type === 'multi-select' && field.options) {
                                const selected = Array.isArray(setDef.config[field.key])
                                  ? (setDef.config[field.key] as string[])
                                  : [];
                                return (
                                  <div key={field.key}>
                                    <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6 }}>
                                      {field.label}
                                    </div>
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                                      {field.options.map((opt) => {
                                        const active = selected.includes(opt.value);
                                        return (
                                          <button
                                            key={opt.value}
                                            className={`btn sm ${active ? 'primary' : ''}`}
                                            onClick={() => void handleToggleMultiOption(setDef, field, opt.value)}
                                          >
                                            {active ? '✓ ' : '+ '}
                                            {opt.label}
                                          </button>
                                        );
                                      })}
                                    </div>
                                    {field.helpText && (
                                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                                        {field.helpText}
                                      </div>
                                    )}
                                  </div>
                                );
                              }

                              if (field.type === 'select' && field.options) {
                                const val = String(setDef.config[field.key] ?? field.options[0]?.value ?? '');
                                return (
                                  <div key={field.key} style={{ maxWidth: 280 }}>
                                    <label style={{ fontSize: 11.5, fontWeight: 600, display: 'block', marginBottom: 5 }}>
                                      {field.label}
                                    </label>
                                    <select
                                      value={val}
                                      onChange={(e) => void handleUpdateSetField(setDef, field.key, e.target.value)}
                                      style={{ width: '100%' }}
                                    >
                                      {field.options.map((opt) => (
                                        <option key={opt.value} value={opt.value}>
                                          {opt.label}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                );
                              }

                              if (field.type === 'string-list') {
                                const list = Array.isArray(setDef.config[field.key])
                                  ? (setDef.config[field.key] as string[])
                                  : [];
                                return (
                                  <StringListEditor
                                    key={field.key}
                                    label={field.label}
                                    helpText={field.helpText}
                                    placeholder={field.placeholder}
                                    values={list}
                                    onSave={(next) => void handleUpdateSetField(setDef, field.key, next)}
                                  />
                                );
                              }

                              return null;
                            })}
                          </div>
                        )}

                        {/* Preview of datasets produced by this set */}
                        <div>
                          <div style={{ fontSize: 10.5, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', marginBottom: 6 }}>
                            Active Datasets in Set ({setDef.datasets.length})
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 8 }}>
                            {setDef.datasets.map((ds) => {
                              const count = ds.seriesMembers?.length ?? ds.countries?.length ?? 1;
                              return (
                                <div
                                  key={ds.id}
                                  className="stat-box"
                                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}
                                >
                                  <div style={{ minWidth: 0 }}>
                                    <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-primary)' }}>{ds.title}</div>
                                    <div className="mono" style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 2 }}>
                                      {ds.id} · {ds.frequency} · {ds.unit}
                                      {count > 1 ? ` · ${count} series` : ''}
                                    </div>
                                  </div>
                                  {setDef.id === 'custom-catalog' && (
                                    <button
                                      className="btn sm danger"
                                      onClick={() => void handleRemoveCustomSeries(ds.id)}
                                      title="Remove custom series"
                                    >
                                      <Trash2 size={11} />
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Add Custom Series Card */}
              <CustomSeriesPanel
                onAddEntry={handleAddCustomSeries}
                onNotice={(msg) => setMessage(msg)}
              />
            </>
          )}

          {/* TAB 2: STORAGE & PORTABILITY */}
          {activeTab === 'storage' && (
            <>
              <div className="card" style={{ flexShrink: 0 }}>
                <div className="card-header">
                  <span className="card-title">
                    <Database size={14} color="var(--accent-cyan)" /> Browser PWA Persistence &amp; .odpkg Portability
                  </span>
                  <span className="pill ok">IndexedDB Active</span>
                </div>
                <div className="card-body" style={{ overflow: 'visible', display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                    Workspaces, catalog configurations, statistical registers, monitors, provenance logs, and query caches live locally in your browser (IndexedDB). Export or import portable <code>.odpkg.json</code> bundles to share investigations with zero server storage.
                  </div>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <button className="btn primary" onClick={() => void handleExportOdpkg()}>
                      <Download size={13} /> Export .odpkg Bundle
                    </button>
                    <label className="btn" style={{ cursor: 'pointer' }}>
                      <Upload size={13} /> Import .odpkg Bundle
                      <input type="file" accept=".json,.odpkg.json" style={{ display: 'none' }} onChange={(e) => void handleImportOdpkg(e)} />
                    </label>
                    <button className="btn" onClick={() => void handleClearCache()}>
                      <Trash2 size={13} /> Clear Query Cache
                    </button>
                  </div>
                </div>
              </div>

              <div className="card" style={{ flexShrink: 0 }}>
                <div className="card-header">
                  <span className="card-title">
                    <Cpu size={14} color="var(--accent-violet)" /> Local Runtime State
                  </span>
                </div>
                <div className="card-body" style={{ overflow: 'visible' }}>
                  <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
                    <div className="stat-box">
                      <div className="stat-label">Registers</div>
                      <div className="stat-val">{storeStats.registers ?? 0}</div>
                    </div>
                    <div className="stat-box">
                      <div className="stat-label">Monitors</div>
                      <div className="stat-val">{storeStats.monitors ?? 0}</div>
                    </div>
                    <div className="stat-box">
                      <div className="stat-label">Monitor Runs</div>
                      <div className="stat-val">{storeStats.monitorRuns ?? 0}</div>
                    </div>
                    <div className="stat-box">
                      <div className="stat-label">Detections</div>
                      <div className="stat-val">{storeStats.detections ?? 0}</div>
                    </div>
                    <div className="stat-box">
                      <div className="stat-label">Unread Alerts</div>
                      <div className="stat-val">{storeStats.unackedAlerts ?? 0}</div>
                    </div>
                    <div className="stat-box">
                      <div className="stat-label">Cached Queries</div>
                      <div className="stat-val">{storeStats.cachedQueries ?? 0}</div>
                    </div>
                  </div>
                  <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 12 }}>
                    Workspace root: {config.workspaceDir}
                  </div>
                </div>
              </div>
            </>
          )}

          {/* TAB 3: CONNECTIONS & BRIDGE */}
          {activeTab === 'connections' && (
            <>
              <div className="card" style={{ flexShrink: 0 }}>
                <div className="card-header">
                  <span className="card-title">
                    <Link2 size={14} color="var(--accent-emerald)" /> Optional Local Companion Bridge (gcx / Private Grafana)
                  </span>
                  <span className={`pill ${api.runtimeMode === 'bridge' ? 'ok' : 'cyan'}`}>
                    {api.runtimeMode === 'bridge' ? 'Bridge Connected' : 'Standalone Browser Mode'}
                  </span>
                </div>
                <div className="card-body" style={{ overflow: 'visible', display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                    Public datasets run directly in your browser without a server. Optionally point to a local <code>app-node</code> companion (e.g. <code>http://127.0.0.1:4173</code>) or private CORS gateway for authenticated Grafana/<code>gcx</code> access.
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      type="text"
                      placeholder="http://127.0.0.1:4173"
                      value={bridgeInput}
                      onChange={(e) => setBridgeInput(e.target.value)}
                      style={{ flex: 1 }}
                    />
                    <button className="btn primary" onClick={() => void handleApplyBridge(bridgeInput || null)}>
                      Connect Bridge
                    </button>
                    {api.runtimeMode === 'bridge' && (
                      <button className="btn" onClick={() => void handleApplyBridge(null)}>
                        Disconnect
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="card" style={{ flexShrink: 0 }}>
                <div className="card-header">
                  <span className="card-title">
                    <Terminal size={14} color="var(--accent-cyan)" /> Grafana Observation Source &amp; gcx CLI Adapter
                  </span>
                  <span className={`pill ${gcxStatus?.available ? 'ok' : 'warn'}`}>
                    {gcxStatus?.available ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                    {gcxStatus?.available ? `gcx ready (${gcxStatus.version})` : 'gcx CLI not detected in PATH'}
                  </span>
                </div>
                <div className="card-body" style={{ overflow: 'visible', display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <div>
                      <label style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
                        Data Source Mode
                      </label>
                      <select
                        value={config.mode}
                        onChange={(e) => setConfig({ ...config, mode: e.target.value as 'demo' | 'gcx' })}
                        style={{ width: '100%' }}
                      >
                        <option value="demo">Public Observatory Catalog (Browser-Native — zero credentials required)</option>
                        <option value="gcx">Live Grafana via local gcx subprocess</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
                        gcx Binary Path
                      </label>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <input
                          type="text"
                          value={config.gcxBinaryPath || 'gcx'}
                          onChange={(e) => setConfig({ ...config, gcxBinaryPath: e.target.value })}
                          style={{ flex: 1 }}
                        />
                        <button className="btn" onClick={() => void handleProbeGcx()}>
                          <RefreshCw size={12} /> Detect
                        </button>
                      </div>
                    </div>
                    <div>
                      <label style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
                        Grafana gcx Context
                      </label>
                      <input
                        type="text"
                        value={config.grafanaContext || ''}
                        onChange={(e) => setConfig({ ...config, grafanaContext: e.target.value })}
                        style={{ width: '100%' }}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
                        Default Datasource UID
                      </label>
                      <input
                        type="text"
                        value={config.defaultDatasource}
                        onChange={(e) => setConfig({ ...config, defaultDatasource: e.target.value })}
                        style={{ width: '100%' }}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={config.schedulerEnabled}
                        onChange={(e) => setConfig({ ...config, schedulerEnabled: e.target.checked })}
                      />
                      Enable background monitor scheduler (Node runtime)
                    </label>
                    <button className="btn primary" onClick={() => void handleSave()} disabled={saving}>
                      {saving ? 'Saving...' : 'Save & Apply'}
                    </button>
                  </div>
                </div>
              </div>

              <div className="card" style={{ flexShrink: 0 }}>
                <div className="card-header">
                  <span className="card-title">
                    <Database size={14} color="var(--accent-emerald)" /> Active Observation Datasources ({datasources.length})
                  </span>
                </div>
                <div className="card-body" style={{ padding: 0, overflow: 'visible' }}>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>UID</th>
                        <th>Type</th>
                        <th>Endpoint</th>
                      </tr>
                    </thead>
                    <tbody>
                      {datasources.map((d) => (
                        <tr key={d.uid}>
                          <td>{d.name}</td>
                          <td className="mono">{d.uid}</td>
                          <td>
                            <span className="pill cyan">{d.type}</span>
                          </td>
                          <td className="mono" style={{ color: 'var(--text-muted)' }}>
                            {d.url || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* TAB: APPEARANCE & THEMES */}
          {activeTab === 'appearance' && (
            <div className="card">
              <div className="card-header">
                <div className="card-title">
                  <Palette size={14} /> Themes (ThemeCAD)
                </div>
                <span className="pill cyan">
                  Active: {activeTheme.label} ({activeTheme.colorScheme})
                </span>
              </div>
              <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  Themes are constraint-solved in perceptual OKLab space with guaranteed WCAG contrast floors from{' '}
                  <code className="mono">packages/app-web/theme.themecad.js</code>. Selecting <strong>System</strong>{' '}
                  follows your OS <code className="mono">prefers-color-scheme</code> setting.
                </div>

                <div className="theme-grid">
                  <button
                    type="button"
                    className={`theme-card ${themePreference === 'system' ? 'active' : ''}`}
                    onClick={() => setTheme('system')}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                      <span style={{ fontWeight: 600, fontSize: 13 }}>System</span>
                      <span className="pill" style={{ fontSize: 10, padding: '1px 6px' }}>
                        auto
                      </span>
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      Follow OS appearance ({activeTheme.colorScheme})
                    </div>
                  </button>

                  {themes.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className={`theme-card ${themePreference === t.id ? 'active' : ''}`}
                      onClick={() => setTheme(t.id)}
                    >
                      <div
                        className="theme-preview-strip"
                        style={{
                          background: t.swatches.canvas,
                          color: t.swatches.text,
                          borderColor: t.tokens['--color-border'] || t.swatches.surface,
                        }}
                      >
                        <span
                          className="theme-preview-dot"
                          style={{ background: t.swatches.brand }}
                        />
                        <span style={{ fontWeight: 600, fontSize: 11, color: t.swatches.text }}>
                          Ω {t.label}
                        </span>
                        <span
                          className="theme-preview-chip"
                          style={{
                            background: t.swatches.surface,
                            color: t.swatches.accent,
                          }}
                        >
                          {t.colorScheme}
                        </span>
                      </div>
                      <div className="theme-swatch-row">
                        <span className="theme-swatch" style={{ background: t.swatches.canvas }} title="Canvas" />
                        <span className="theme-swatch" style={{ background: t.swatches.surface }} title="Surface" />
                        <span className="theme-swatch" style={{ background: t.swatches.text }} title="Text" />
                        <span className="theme-swatch" style={{ background: t.swatches.brand }} title="Brand" />
                        <span className="theme-swatch" style={{ background: t.swatches.accent }} title="Accent" />
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: PROVENANCE & AUDIT */}
          {activeTab === 'provenance' && (
            <div className="card" style={{ flexShrink: 0 }}>
              <div className="card-header">
                <span className="card-title">
                  <ShieldCheck size={14} color="var(--accent-emerald)" /> Epistemic Provenance &amp; Reproducibility Audit Log
                </span>
                <span className="pill ok">FOSS Core · Zero AI Required</span>
              </div>
              <div className="card-body" style={{ padding: 0, overflow: 'visible' }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Evaluated At</th>
                      <th>Provenance ID</th>
                      <th>Expression / Query</th>
                      <th>Sources</th>
                      <th>Runtime</th>
                    </tr>
                  </thead>
                  <tbody>
                    {provenance.length === 0 ? (
                      <tr>
                        <td colSpan={5} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>
                          No provenance records yet. Query any dataset to record reproducible provenance.
                        </td>
                      </tr>
                    ) : (
                      provenance.map((p) => (
                        <tr key={p.id}>
                          <td className="mono">{new Date(p.evaluatedAt).toLocaleTimeString()}</td>
                          <td className="mono">{p.id.slice(0, 12)}</td>
                          <td className="mono">{p.expressionId.slice(0, 60)}</td>
                          <td className="mono" style={{ color: 'var(--text-secondary)' }}>
                            {p.source.map((s) => s.datasource || s.kind).join(', ')}
                          </td>
                          <td className="mono">v{p.runtimeVersion}</td>
                        </tr>
                      ))
                    )}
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

interface StringListEditorProps {
  label: string;
  helpText?: string;
  placeholder?: string;
  values: string[];
  onSave: (next: string[]) => void;
}

const StringListEditor: React.FC<StringListEditorProps> = ({ label, helpText, placeholder, values, onSave }) => {
  const [draft, setDraft] = useState(values.join('\n'));
  useEffect(() => {
    setDraft(values.join('\n'));
  }, [values]);

  const handleApply = () => {
    const parsed = draft
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parsed.length > 0) onSave(parsed);
  };

  return (
    <div>
      <label style={{ fontSize: 11.5, fontWeight: 600, display: 'block', marginBottom: 4 }}>{label}</label>
      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
        <textarea
          rows={3}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={placeholder}
          className="mono"
          style={{ flex: 1, fontSize: 12, lineHeight: 1.5 }}
        />
        <button className="btn primary" onClick={handleApply}>
          Apply Topics
        </button>
      </div>
      {helpText && <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>{helpText}</div>}
    </div>
  );
};
