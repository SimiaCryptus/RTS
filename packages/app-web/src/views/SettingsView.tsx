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
  Plus,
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
  DatasetFrequency,
  GcxStatus,
  MetricSetConfigField,
  MetricSetDefinition,
  Provenance,
  Unit,
} from '@observatory/shared';
import { api, setBridgeUrl } from '../lib/api';
import type { SerializedOdpkg } from '../lib/browser-workspace';

export type SettingsTabId = 'catalog' | 'storage' | 'connections' | 'provenance';

interface SettingsViewProps {
  initialTab?: SettingsTabId;
  onConfigUpdated: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ initialTab = 'catalog', onConfigUpdated }) => {
  const [activeTab, setActiveTab] = useState<SettingsTabId>(initialTab);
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

  // Add custom series form state
  const [customAdapter, setCustomAdapter] = useState<'dbnomics' | 'owid' | 'gdelt'>('dbnomics');
  const [customTitle, setCustomTitle] = useState('');
  const [customProvider, setCustomProvider] = useState('BLS');
  const [customDataset, setCustomDataset] = useState('');
  const [customSeries, setCustomSeries] = useState('');
  const [customCountries, setCustomCountries] = useState('World, United States, China');
  const [customUnit, setCustomUnit] = useState<Unit>('index');
  const [customFreq, setCustomFreq] = useState<DatasetFrequency>('monthly');
  const [customTags, setCustomTags] = useState('#economy, #custom');

  const [bridgeInput, setBridgeInput] = useState<string>(
    () => (typeof localStorage !== 'undefined' ? localStorage.getItem('observatory:bridge-url') || '' : ''),
  );
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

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

  const handleAddCustomSeries = async () => {
    if (!api.addCustomCatalogEntry) return;
    const title = customTitle.trim();
    const dataset = customDataset.trim();
    if (!title || !dataset) {
      setMessage('Please provide both a Title and Dataset / Slug.');
      return;
    }
    const id = `custom_${title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 36)}`;

    const entry: CustomCatalogEntry = {
      id,
      title,
      adapter: customAdapter,
      provider: customAdapter === 'owid' ? 'OWID' : customAdapter === 'gdelt' ? 'GDELT' : customProvider.trim() || 'DBnomics',
      dataset,
      series: customSeries.trim() || undefined,
      countries:
        customAdapter === 'owid'
          ? customCountries
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : undefined,
      unit: customUnit,
      frequency: customFreq,
      tags: customTags
        .split(/[,\s]+/)
        .map((t) => t.trim())
        .filter(Boolean)
        .map((t) => (t.startsWith('#') ? t : `#${t}`)),
    };

    const res = await api.addCustomCatalogEntry(entry);
    setMetricSets(res.sets);
    setCatalogConfig(res.config);
    setCustomTitle('');
    setCustomDataset('');
    setCustomSeries('');
    setMessage(`Added custom series "${title}" (${id}) to catalog.`);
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
        <div style={{ display: 'flex', gap: 4 }}>
          <button className={`tab ${activeTab === 'catalog' ? 'active' : ''}`} onClick={() => setActiveTab('catalog')}>
            <SlidersHorizontal size={13} /> Catalog &amp; Metric Sets ({totalEnabledDatasets})
          </button>
          <button className={`tab ${activeTab === 'storage' ? 'active' : ''}`} onClick={() => setActiveTab('storage')}>
            <Database size={13} /> Storage &amp; Portability
          </button>
          <button className={`tab ${activeTab === 'connections' ? 'active' : ''}`} onClick={() => setActiveTab('connections')}>
            <Link2 size={13} /> Connections &amp; Bridge
          </button>
          <button className={`tab ${activeTab === 'provenance' ? 'active' : ''}`} onClick={() => setActiveTab('provenance')}>
            <ShieldCheck size={13} /> Provenance &amp; Audit ({provenance.length})
          </button>
        </div>
        {message && (
          <span className="pill ok" style={{ maxWidth: 420, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {message}
          </span>
        )}
      </div>

      {/* Single Full-Height Scrollable Tab Body (no nested cramped card scrollbars) */}
      <div style={{ flex: 1, overflow: 'auto', padding: 20 }}>
        <div style={{ maxWidth: 1080, display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* TAB 1: CATALOG & METRIC SETS */}
          {activeTab === 'catalog' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 16 }}>Expandable Metric Catalog &amp; Configurable Sets</h2>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 3 }}>
                    Enable, disable, or customize metric sets (countries, indicators, GDELT topics, or custom DBnomics/OWID series). Changes apply immediately across Explore, Worlds, Dashboards, and Monitors.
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
              <div className="card" style={{ flexShrink: 0 }}>
                <div className="card-header">
                  <span className="card-title">
                    <Plus size={14} color="var(--accent-emerald)" /> Add Custom Series to Catalog
                  </span>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    Connect any DBnomics series, OWID Grapher slug, or GDELT query
                  </span>
                </div>
                <div className="card-body" style={{ overflow: 'visible', display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
                    <div>
                      <label style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
                        Source Adapter
                      </label>
                      <select
                        value={customAdapter}
                        onChange={(e) => setCustomAdapter(e.target.value as 'dbnomics' | 'owid' | 'gdelt')}
                        style={{ width: '100%' }}
                      >
                        <option value="dbnomics">DBnomics (BLS / FED / WB / IMF / EIA)</option>
                        <option value="owid">Our World in Data (Grapher CSV)</option>
                        <option value="gdelt">GDELT 2.0 DOC API</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
                        Display Title
                      </label>
                      <input
                        type="text"
                        placeholder={customAdapter === 'dbnomics' ? 'e.g. Euro Area HICP Inflation' : customAdapter === 'owid' ? 'e.g. Solar Energy Generation' : 'e.g. AI Chip Supply Attention'}
                        value={customTitle}
                        onChange={(e) => setCustomTitle(e.target.value)}
                        style={{ width: '100%' }}
                      />
                    </div>
                    {customAdapter === 'dbnomics' ? (
                      <div>
                        <label style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
                          DBnomics Provider Code
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. BLS, FED, WB, IMF, ECB, EIA"
                          value={customProvider}
                          onChange={(e) => setCustomProvider(e.target.value)}
                          style={{ width: '100%' }}
                        />
                      </div>
                    ) : (
                      <div>
                        <label style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
                          Unit
                        </label>
                        <select value={customUnit} onChange={(e) => setCustomUnit(e.target.value as Unit)} style={{ width: '100%' }}>
                          <option value="index">index</option>
                          <option value="percent">percent</option>
                          <option value="usd">usd</option>
                          <option value="count">count</option>
                          <option value="tonnes">tonnes</option>
                          <option value="articles">articles</option>
                          <option value="tone">tone</option>
                        </select>
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
                    <div>
                      <label style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
                        {customAdapter === 'dbnomics'
                          ? 'Dataset Code'
                          : customAdapter === 'owid'
                            ? 'OWID Grapher Slug'
                            : 'GDELT Mode / Dataset'}
                      </label>
                      <input
                        type="text"
                        placeholder={customAdapter === 'dbnomics' ? 'e.g. H15 or WDI' : customAdapter === 'owid' ? 'e.g. solar-energy-consumption' : 'doc-v2'}
                        value={customDataset}
                        onChange={(e) => setCustomDataset(e.target.value)}
                        style={{ width: '100%' }}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
                        {customAdapter === 'dbnomics'
                          ? 'Series Code'
                          : customAdapter === 'owid'
                            ? 'Countries (comma-separated)'
                            : 'GDELT Search Query'}
                      </label>
                      {customAdapter === 'owid' ? (
                        <input
                          type="text"
                          value={customCountries}
                          onChange={(e) => setCustomCountries(e.target.value)}
                          style={{ width: '100%' }}
                        />
                      ) : (
                        <input
                          type="text"
                          placeholder={customAdapter === 'dbnomics' ? 'e.g. H15.RIFLGFCY10_N.M' : 'e.g. semiconductor OR foundry'}
                          value={customSeries}
                          onChange={(e) => setCustomSeries(e.target.value)}
                          style={{ width: '100%' }}
                        />
                      )}
                    </div>
                    <div>
                      <label style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
                        Semantic #Tags
                      </label>
                      <input
                        type="text"
                        value={customTags}
                        onChange={(e) => setCustomTags(e.target.value)}
                        style={{ width: '100%' }}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Frequency:</span>
                      <select value={customFreq} onChange={(e) => setCustomFreq(e.target.value as DatasetFrequency)}>
                        <option value="daily">daily</option>
                        <option value="monthly">monthly</option>
                        <option value="quarterly">quarterly</option>
                        <option value="annual">annual</option>
                      </select>
                    </div>
                    <button className="btn primary" onClick={() => void handleAddCustomSeries()}>
                      <Plus size={13} /> Add Series to Catalog
                    </button>
                  </div>
                </div>
              </div>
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
