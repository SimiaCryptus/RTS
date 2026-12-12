import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Bell,
  CalendarClock,
  Code2,
  Compass,
  HelpCircle,
  LayoutDashboard,
  Palette,
  RefreshCw,
  Settings,
  ShieldAlert,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { Event, MetricCatalogEntry, Tag } from '@observatory/shared';
import { api } from './lib/api';
import { duckdbBridge, type DuckDBStatus } from './lib/duckdb-bridge';
import { webrBridge, type WebRChannelMode, type WebRStatus } from './lib/webr-bridge';
import { useTheme } from './lib/theme';
import { createLogger, formatError } from './logger';
import { AboutModal } from './components/AboutModal';
import {
  DEFAULT_TIME_RANGE,
  getNavTabFromUrl,
  getTimeRangeFromUrl,
  getUrlParam,
  navigateToView,
  updateUrlParams,
  useUrlSearch,
  type NavTab,
} from './lib/url-state';
import { ExploreView } from './views/ExploreView';
import { WorkspaceView, type InjectedWorkspaceDraft } from './views/WorkspaceView';
import { DashboardsView } from './views/DashboardsView';
import { MonitorsView } from './views/MonitorsView';
import { EventsView } from './views/EventsView';
import { SettingsView } from './views/SettingsView';

const log = createLogger('app');

export const App: React.FC = () => {
  // Subscribe to URL search param changes (including browser Back/Forward)
  useUrlSearch();
  const nav: NavTab = getNavTabFromUrl();
  const timeRange: string = getTimeRangeFromUrl();
  const { preference: themePreference, themes, setTheme } = useTheme();

  const [mode, setMode] = useState<'demo' | 'gcx'>('demo');
  const [runtimeMode, setRuntimeMode] = useState<'browser' | 'bridge'>('browser');
  const [webrStatus, setWebrStatus] = useState<WebRStatus>('idle');
  const [webrChannel, setWebrChannel] = useState<WebRChannelMode>('postmessage');
  const [webrError, setWebrError] = useState<string | undefined>(undefined);
  const [duckdbStatus, setDuckdbStatus] = useState<DuckDBStatus>('idle');
  const [online, setOnline] = useState<boolean>(typeof navigator !== 'undefined' ? navigator.onLine : true);

  const [metrics, setMetrics] = useState<MetricCatalogEntry[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [events, setEvents] = useState<Event[]>([]);
  const [unackedAlerts, setUnackedAlerts] = useState<number>(0);

  const [workspaceDraft, setWorkspaceDraft] = useState<InjectedWorkspaceDraft | null>(null);
  const [aboutOpen, setAboutOpen] = useState(false);
  const aboutTriggerRef = useRef<HTMLButtonElement | null>(null);
  const [monitorPreset, setMonitorPreset] = useState<{
    name: string;
    selector: string;
    service?: string;
    rCode: string;
  } | null>(null);

  // Ensure canonical `view` param is present in the URL on initial load
  useEffect(() => {
    const rawView = getUrlParam('view');
    if (rawView !== nav) {
      updateUrlParams({ view: nav }, { push: false });
    }
  }, [nav]);

  const setNav = useCallback((nextNav: NavTab) => {
    navigateToView(nextNav, {}, { push: true });
  }, []);

  const setTimeRange = useCallback((nextRange: string) => {
    updateUrlParams(
      { range: nextRange === DEFAULT_TIME_RANGE ? null : nextRange },
      { push: false },
    );
  }, []);

  const refreshGlobal = useCallback(async () => {
    try {
      const [health, metricsRes, tagsRes, inboxRes] = await Promise.all([
        api.health(),
        api.listMetrics(),
        api.listTags(),
        api.listAlertInbox(),
      ]);
      setMode(health.mode);
      setRuntimeMode(health.runtimeMode);
      setMetrics(metricsRes.metrics);
      setTags(tagsRes.tags);
      setUnackedAlerts(inboxRes.alerts.filter((a) => !a.acknowledged).length);
    } catch (err) {
      log.error('Failed to refresh Observatory runtime', formatError(err));
    }
    // Events may hit external news/API endpoints (e.g. GDELT); load independently so local UI is instant.
    void api
      .listEvents('*', 'now-6h', 'now')
      .then((eventsRes) => setEvents(eventsRes.events))
      .catch((err) => {
        log.warn('Failed to refresh Observatory events', formatError(err));
      });
  }, []);

  useEffect(() => {
    void refreshGlobal();
  }, [refreshGlobal]);

  useEffect(() => {
    const unsub = webrBridge.subscribe((status, err, channel) => {
      setWebrStatus(status);
      setWebrError(err);
      if (channel) setWebrChannel(channel);
    });
    // Warm up webR in background so first R execution is instant
    void webrBridge.init().catch(() => {});
    const unsubDuck = duckdbBridge.subscribe((s) => setDuckdbStatus(s));
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      unsub();
      unsubDuck();
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    void webrBridge.setDefaultTimeRange(timeRange, 'now');
  }, [timeRange]);

  const handlePromoteMonitor = useCallback(
    (preset: { name: string; selector: string; service?: string; rCode: string }) => {
      setMonitorPreset(preset);
      navigateToView('monitors', { sub: 'monitors' }, { push: true });
    },
    [],
  );

  const handleOpenInWorkspace = useCallback((rCode: string, suggestedName?: string) => {
    setWorkspaceDraft({
      id: Date.now(),
      code: rCode,
      suggestedName,
    });
    navigateToView('workspace', { untitled: '1' }, { push: true });
  }, []);

  const handleOpenSourceFile = useCallback((path: string) => {
    navigateToView('workspace', { file: path }, { push: true });
  }, []);

  const handleCloseAbout = useCallback(() => {
    setAboutOpen(false);
    aboutTriggerRef.current?.focus();
  }, []);

  return (
    <div className="app-shell">
      {/* Top Bar */}
      <header className="topbar">
        <div className="topbar-left">
          <div className="brand">
            <div className="brand-mark">Ω</div>
            <span>Observatory</span>
          </div>
          <a
            href="https://tools.cognotik.com"
            target="_blank"
            rel="noopener noreferrer"
            className="portal-link"
            aria-label="All Cognotik Tools"
            title="Browse all Cognotik Tools"
          >
            Cognotik Tools <ArrowUpRight size={11} />
          </a>
          <span className={`pill ${mode === 'gcx' ? 'ok' : 'cyan'}`}>
            <Activity size={11} />
            {runtimeMode === 'browser'
              ? 'Browser Runtime'
              : mode === 'gcx'
                ? 'Bridge (gcx live)'
                : 'Bridge (demo)'}
          </span>
          <span
            className={`pill ${webrStatus === 'ready' ? 'ok' : webrStatus === 'loading' ? 'warn' : webrStatus === 'error' ? 'alert' : ''}`}
            title={
              webrError ||
              `Browser-side R statistical runtime via webR WASM (${webrChannel === 'sab' ? 'SharedArrayBuffer' : 'PostMessage'})`
            }
          >
            webR: {webrStatus}
            {webrStatus === 'ready' ? ` (${webrChannel === 'sab' ? 'SAB' : 'PM'})` : ''}
          </span>
          {duckdbStatus !== 'idle' && (
            <span className={`pill ${duckdbStatus === 'ready' ? 'ok' : duckdbStatus === 'loading' ? 'warn' : 'alert'}`}>
              DuckDB: {duckdbStatus}
            </span>
          )}
          <span className={`pill ${online ? 'ok' : 'warn'}`} title={online ? 'Connected to live public APIs' : 'Offline PWA mode (cached & synthetic datasets active)'}>
            {online ? <Wifi size={11} /> : <WifiOff size={11} />}
            {online ? 'Online' : 'Offline'}
          </span>
        </div>

        <div className="topbar-right">
          <span
            style={{ fontSize: 11, color: 'var(--text-muted)' }}
            title="Defines the global R variable time_window (used by default in measurements(), metrics(), forecasts(), and events())"
          >
            Window (<code className="mono">time_window</code>):
          </span>
          <select
            value={timeRange}
            onChange={(e) => setTimeRange(e.target.value)}
            title="Global time window (sets R global variable time_window)"
          >
            <option value="all">All history</option>
            <option value="now-10y">Last 10y</option>
            <option value="now-5y">Last 5y</option>
            <option value="now-1y">Last 1y</option>
            <option value="now-90d">Last 90d</option>
            <option value="now-30d">Last 30d</option>
            <option value="now-7d">Last 7d</option>
            <option value="now-24h">Last 24h</option>
            <option value="now-6h">Last 6h</option>
            <option value="now-2h">Last 2h</option>
            <option value="now-1h">Last 1h</option>
            <option value="now-30m">Last 30m</option>
          </select>
          <span className="theme-select-wrap" title="Switch UI colour theme (powered by ThemeCAD)">
            <Palette size={13} style={{ color: 'var(--text-muted)' }} />
            <select
              aria-label="Theme"
              value={themePreference}
              onChange={(e) => setTheme(e.target.value)}
            >
              <option value="system">System</option>
              {themes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </span>
          <button
            className="btn sm"
            onClick={() => navigateToView('monitors', { sub: 'inbox' }, { push: true })}
            title="Alert Inbox"
          >
            <Bell size={13} color={unackedAlerts > 0 ? 'var(--accent-rose)' : undefined} />
            {unackedAlerts > 0 && <span style={{ color: 'var(--accent-rose)', fontWeight: 600 }}>{unackedAlerts}</span>}
          </button>
          <button className="btn sm" onClick={() => void refreshGlobal()}>
            <RefreshCw size={12} /> Sync
          </button>
          <button
            ref={aboutTriggerRef}
            type="button"
            className="btn sm"
            onClick={() => setAboutOpen(true)}
            aria-label="About Observatory"
            title="About Observatory & Diagnostics"
          >
            <HelpCircle size={13} /> About
          </button>
        </div>
      </header>

      <div className="app-body">
        {/* Left Navigation Sidebar */}
        <nav className="sidebar">
          <button className={`nav-btn ${nav === 'explore' ? 'active' : ''}`} onClick={() => setNav('explore')}>
            <Compass size={15} /> Explore
          </button>
          <button className={`nav-btn ${nav === 'workspace' ? 'active' : ''}`} onClick={() => setNav('workspace')}>
            <Code2 size={15} /> Workspace
          </button>
          <button className={`nav-btn ${nav === 'dashboards' ? 'active' : ''}`} onClick={() => setNav('dashboards')}>
            <LayoutDashboard size={15} /> Dashboards
          </button>
          <button className={`nav-btn ${nav === 'monitors' ? 'active' : ''}`} onClick={() => setNav('monitors')}>
            <ShieldAlert size={15} /> Monitors
            {unackedAlerts > 0 && <span className="nav-badge">{unackedAlerts}</span>}
          </button>
          <button className={`nav-btn ${nav === 'events' ? 'active' : ''}`} onClick={() => setNav('events')}>
            <CalendarClock size={15} /> Events
          </button>

          <div style={{ flex: 1 }} />

          <button className={`nav-btn ${nav === 'settings' ? 'active' : ''}`} onClick={() => setNav('settings')}>
            <Settings size={15} /> Settings
          </button>
        </nav>

        {/* Active View */}
        <main className="main-content">
          {nav === 'explore' && (
            <ExploreView
              timeRange={timeRange}
              metrics={metrics}
              tags={tags}
              events={events}
              onPromoteMonitor={handlePromoteMonitor}
              onOpenInWorkspace={handleOpenInWorkspace}
              onOpenCatalogConfig={() => navigateToView('settings', { sub: 'catalog' }, { push: true })}
              onDatasetsChanged={() => void refreshGlobal()}
            />
          )}
          {nav === 'workspace' && (
            <WorkspaceView
              timeRange={timeRange}
              tags={tags}
              metrics={metrics}
              events={events}
              injectedDraft={workspaceDraft}
              onDraftConsumed={() => setWorkspaceDraft(null)}
              onPromoteMonitor={handlePromoteMonitor}
            />
          )}
          {nav === 'dashboards' && (
            <DashboardsView
              timeRange={timeRange}
              events={events}
              onOpenSourceFile={handleOpenSourceFile}
              onPromoteMonitor={handlePromoteMonitor}
            />
          )}
          {nav === 'monitors' && (
            <MonitorsView
              metrics={metrics}
              events={events}
              createPreset={monitorPreset}
              onPresetConsumed={() => setMonitorPreset(null)}
              onInboxChanged={() => void refreshGlobal()}
            />
          )}
          {nav === 'events' && <EventsView events={events} metrics={metrics} />}
          {nav === 'settings' && <SettingsView onConfigUpdated={() => void refreshGlobal()} />}
        </main>
      </div>

      <AboutModal
        open={aboutOpen}
        onClose={handleCloseAbout}
        context={{
          view: nav,
          timeRange,
          runtimeMode,
          mode,
          webrStatus,
          webrChannel,
          duckdbStatus,
          theme: themePreference,
          online,
        }}
      />
    </div>
  );
};
