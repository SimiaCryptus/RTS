import React, { useEffect, useState } from 'react';
import { CheckCircle2, Cpu, Database, Download, Link2, RefreshCw, ShieldCheck, Terminal, Trash2, Upload, XCircle } from 'lucide-react';
import type { AppConfig, DataSource, GcxStatus, Provenance } from '@observatory/shared';
import { api, setBridgeUrl } from '../lib/api';
import type { SerializedOdpkg } from '../lib/browser-workspace';

interface SettingsViewProps {
  onConfigUpdated: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ onConfigUpdated }) => {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [gcxStatus, setGcxStatus] = useState<GcxStatus | null>(null);
  const [datasources, setDatasources] = useState<DataSource[]>([]);
  const [storeStats, setStoreStats] = useState<Record<string, number>>({});
  const [provenance, setProvenance] = useState<Provenance[]>([]);
  const [bridgeInput, setBridgeInput] = useState<string>(
    () => (typeof localStorage !== 'undefined' ? localStorage.getItem('observatory:bridge-url') || '' : ''),
  );
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = async () => {
    const [cfg, health, ds, prov] = await Promise.all([
      api.getConfig(),
      api.health(),
      api.listDatasources(),
      api.listProvenance(),
    ]);
    setConfig(cfg);
    setGcxStatus(health.gcx);
    setStoreStats(health.store);
    setDatasources(ds.datasources);
    setProvenance(prov.records);
  };

  useEffect(() => {
    void load();
  }, []);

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
      setMessage('Configuration saved and Grafana adapter reconfigured.');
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

  return (
    <div style={{ flex: 1, overflow: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 1020 }}>
      {/* Browser PWA Storage, Cache & .odpkg Portability */}
      <div className="card">
        <div className="card-header">
          <span className="card-title">
            <Database size={14} color="var(--accent-cyan)" /> Browser PWA Persistence &amp; .odpkg Portability
          </span>
          <span className="pill ok">IndexedDB Active</span>
        </div>
        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
            Workspaces, registers, monitors, provenance logs, and query caches live locally in your browser (IndexedDB). Export or import portable <code>.odpkg.json</code> bundles to share investigations with zero server storage.
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn primary" onClick={() => void handleExportOdpkg()}>
              <Download size={12} /> Export .odpkg Bundle
            </button>
            <label className="btn" style={{ cursor: 'pointer' }}>
              <Upload size={12} /> Import .odpkg Bundle
              <input type="file" accept=".json,.odpkg.json" style={{ display: 'none' }} onChange={(e) => void handleImportOdpkg(e)} />
            </label>
            <button className="btn" onClick={() => void handleClearCache()}>
              <Trash2 size={12} /> Clear Query Cache
            </button>
          </div>
        </div>
      </div>

      {/* Optional Local Companion Bridge */}
      <div className="card">
        <div className="card-header">
          <span className="card-title">
            <Link2 size={14} color="var(--accent-emerald)" /> Optional Local Companion Bridge (gcx / Private Grafana)
          </span>
          <span className={`pill ${api.runtimeMode === 'bridge' ? 'ok' : 'cyan'}`}>
            {api.runtimeMode === 'bridge' ? 'Bridge Connected' : 'Standalone Browser Mode'}
          </span>
        </div>
        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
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

      {/* Grafana / gcx Configuration */}
      <div className="card">
        <div className="card-header">
          <span className="card-title">
            <Terminal size={14} color="var(--accent-cyan)" /> Grafana Observation Source &amp; gcx CLI Adapter
          </span>
          <span className={`pill ${gcxStatus?.available ? 'ok' : 'warn'}`}>
            {gcxStatus?.available ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
            {gcxStatus?.available ? `gcx ready (${gcxStatus.version})` : 'gcx CLI not detected in PATH'}
          </span>
        </div>
        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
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
                <option value="demo">Demo Mode (Checkout Autoscaling Simulator — zero credentials required)</option>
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
                Default Prometheus Datasource UID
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
          {message && <div style={{ fontSize: 12, color: 'var(--accent-emerald)' }}>{message}</div>}
          {!gcxStatus?.available && (
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              Security boundary: <code className="mono">gcx</code> runs strictly inside the Node host via whitelisted{' '}
              <code className="mono">child_process.spawn()</code> argument arrays (never shell interpolation, never verbose
              credential logging). Browser webR never sees Grafana tokens.
            </div>
          )}
        </div>
      </div>

      {/* Datasources & SQLite Runtime Stats */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        <div className="card">
          <div className="card-header">
            <span className="card-title">
              <Database size={14} color="var(--accent-emerald)" /> Configured Datasources
            </span>
          </div>
          <div className="card-body" style={{ padding: 0 }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>UID</th>
                  <th>Type</th>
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
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <span className="card-title">
              <Cpu size={14} color="var(--accent-violet)" /> Local SQLite Runtime State
            </span>
          </div>
          <div className="card-body">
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
                <div className="stat-label">Provenance Logs</div>
                <div className="stat-val">{storeStats.provenanceRecords ?? 0}</div>
              </div>
            </div>
            <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 10 }}>
              Workspace root: {config.workspaceDir}
            </div>
          </div>
        </div>
      </div>

      {/* Provenance & Reproducibility Log (Section 38) */}
      <div className="card">
        <div className="card-header">
          <span className="card-title">
            <ShieldCheck size={14} color="var(--accent-emerald)" /> Epistemic Provenance &amp; Reproducibility Audit Log
          </span>
          <span className="pill ok">FOSS Core · Zero AI Required</span>
        </div>
        <div className="card-body" style={{ padding: 0 }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Evaluated At</th>
                <th>Provenance ID</th>
                <th>Expression / Query</th>
                <th>Runtime</th>
              </tr>
            </thead>
            <tbody>
              {provenance.slice(0, 10).map((p) => (
                <tr key={p.id}>
                  <td className="mono">{new Date(p.evaluatedAt).toLocaleTimeString()}</td>
                  <td className="mono">{p.id.slice(0, 12)}</td>
                  <td className="mono">{p.expressionId.slice(0, 60)}</td>
                  <td className="mono">v{p.runtimeVersion}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
