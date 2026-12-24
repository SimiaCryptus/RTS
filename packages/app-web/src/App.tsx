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
  Menu,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Settings,
  ShieldAlert,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type { Event, MetricCatalogEntry, Tag } from '@observatory/shared';
import { api } from './lib/api';
import { duckdbBridge, type DuckDBStatus } from './lib/duckdb-bridge';
import { webrBridge, type WebRChannelMode, type WebRStatus } from './lib/webr-bridge';
import { useTheme } from './lib/theme';
import { createLogger, formatError } from './logger';
import { AboutModal } from './components/AboutModal';
import { LayoutProvider, useLayout } from './components/LayoutContext';
import { LayoutMenu } from './components/LayoutMenu';
import { Splitter } from './components/Splitter';
import { SIDEBAR_BOUNDS } from './lib/layout';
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

const AppShell: React.FC = () => {
  // Subscribe to URL search param changes (including browser Back/Forward)
  useUrlSearch();
  const nav: NavTab = getNavTabFromUrl();
  const timeRange: string = getTimeRangeFromUrl();
  const { preference: themePreference, themes, setTheme } = useTheme();
  const {
    layout,
    isCompact,
    setSidebarWidth,
    toggleSidebarCollapsed,
    resetSidebarWidth,
    clearMaximized,
    commitLayout,
  } = useLayout();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const sidebarToggleRef = useRef<HTMLButtonElement | null>(null);
  const sidebarRef = useRef<HTMLElement | null>(null);
  const sidebarDragStartRef = useRef<number>(layout.sidebar.width);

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

  const closeDrawer = useCallback((restoreFocus = false) => {
    setDrawerOpen(false);
    if (restoreFocus) {
      window.requestAnimationFrame(() => sidebarToggleRef.current?.focus());
    }
  }, []);

  useEffect(() => {
    if (!isCompact && drawerOpen) {
      setDrawerOpen(false);
    }
  }, [isCompact, drawerOpen]);

  useEffect(() => {
    if (!drawerOpen) return;
    const firstNav = sidebarRef.current?.querySelector<HTMLButtonElement>('button');
    firstNav?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeDrawer(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen, closeDrawer]);

  // Escape restores a maximized pane when no dialog/drawer/menu is open
  useEffect(() => {
    const hasMax = Boolean(layout.explore.maximized || layout.workspace.maximized);
    if (!hasMax || aboutOpen || drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const activeEl = document.activeElement;
      if (activeEl && activeEl.closest('[role="menu"], dialog[open], .modal-box')) return;
      clearMaximized();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [layout.explore.maximized, layout.workspace.maximized, aboutOpen, drawerOpen, clearMaximized]);

  const setNav = useCallback(
    (nextNav: NavTab) => {
      navigateToView(nextNav, {}, { push: true });
      if (isCompact) setDrawerOpen(false);
    },
    [isCompact],
  );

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
    // Defer webR WASM initialization until first R evaluation or Workspace interaction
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
          <button
            ref={sidebarToggleRef}
            type="button"
            className="btn sm sidebar-toggle-btn"
            aria-expanded={isCompact ? drawerOpen : !layout.sidebar.collapsed}
            aria-controls="app-sidebar"
            aria-label={
              isCompact
                ? drawerOpen
                  ? 'Close navigation menu'
                  : 'Open navigation menu'
                : layout.sidebar.collapsed
                  ? 'Expand navigation sidebar'
                  : 'Collapse navigation sidebar'
            }
            title={
              isCompact
                ? 'Toggle navigation menu'
                : layout.sidebar.collapsed
                  ? 'Expand sidebar'
                  : 'Collapse sidebar'
            }
            onClick={() => {
              if (isCompact) {
                setDrawerOpen((prev) => !prev);
              } else {
                toggleSidebarCollapsed();
              }
            }}
          >
            {isCompact ? (
              drawerOpen ? <X size={14} /> : <Menu size={14} />
            ) : layout.sidebar.collapsed ? (
              <PanelLeftOpen size={14} />
            ) : (
              <PanelLeftClose size={14} />
            )}
          </button>
          <div className="brand">
            <div className="brand-mark">Ω</div>
            <span>Observatory</span>
          </div>
          <a
            href="https://tools.cognotik.com"
            target="_blank"
            rel="noopener noreferrer"
            className="portal-link topbar-secondary"
            aria-label="All Cognotik Tools"
            title="Browse all Cognotik Tools"
          >
            Cognotik Tools <ArrowUpRight size={11} />
          </a>
          <span className={`pill topbar-secondary ${mode === 'gcx' ? 'ok' : 'cyan'}`}>
            <Activity size={11} />
            {runtimeMode === 'browser'
              ? 'Browser Runtime'
              : mode === 'gcx'
                ? 'Bridge (gcx live)'
                : 'Bridge (demo)'}
          </span>
          <span
            className={`pill topbar-secondary ${webrStatus === 'ready' ? 'ok' : webrStatus === 'loading' ? 'warn' : webrStatus === 'error' ? 'alert' : ''}`}
            title={
              webrError ||
              `Browser-side R statistical runtime via webR WASM (${webrChannel === 'sab' ? 'SharedArrayBuffer' : 'PostMessage'})`
            }
          >
            webR: {webrStatus}
            {webrStatus === 'ready' ? ` (${webrChannel === 'sab' ? 'SAB' : 'PM'})` : ''}
          </span>
          {duckdbStatus !== 'idle' && (
            <span className={`pill topbar-secondary ${duckdbStatus === 'ready' ? 'ok' : duckdbStatus === 'loading' ? 'warn' : 'alert'}`}>
              DuckDB: {duckdbStatus}
            </span>
          )}
          <span className={`pill topbar-secondary ${online ? 'ok' : 'warn'}`} title={online ? 'Connected to live public APIs' : 'Offline PWA mode (cached & synthetic datasets active)'}>
            {online ? <Wifi size={11} /> : <WifiOff size={11} />}
            {online ? 'Online' : 'Offline'}
          </span>
        </div>

        <div className="topbar-right">
          <span
            className="topbar-window-label"
            style={{ fontSize: 11, color: 'var(--text-muted)' }}
            title="Defines the global R variable time_window (used by default in measurements(), metrics(), forecasts(), and events())"
          >
            Window (<code className="mono">time_window</code>):
          </span>
          <select
            aria-label="Global time window"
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
          <LayoutMenu activeNav={nav} />
          <button
            type="button"
            className="btn sm"
            onClick={() => navigateToView('monitors', { sub: 'inbox' }, { push: true })}
            aria-label={unackedAlerts > 0 ? `Alert Inbox (${unackedAlerts} unread)` : 'Alert Inbox'}
            title="Alert Inbox"
          >
            <Bell size={13} color={unackedAlerts > 0 ? 'var(--accent-rose)' : undefined} />
            {unackedAlerts > 0 && <span style={{ color: 'var(--accent-rose)', fontWeight: 600 }}>{unackedAlerts}</span>}
          </button>
          <button type="button" className="btn sm" onClick={() => void refreshGlobal()} aria-label="Sync data" title="Sync data">
            <RefreshCw size={12} /> <span className="topbar-btn-label">Sync</span>
          </button>
          <button
            ref={aboutTriggerRef}
            type="button"
            className="btn sm"
            onClick={() => setAboutOpen(true)}
            aria-label="About Observatory"
            title="About Observatory & Diagnostics"
          >
            <HelpCircle size={13} /> <span className="topbar-btn-label">About</span>
          </button>
        </div>
      </header>

      <div className="app-body">
        {isCompact && drawerOpen && (
          <div
            className="drawer-backdrop"
            aria-hidden="true"
            onClick={() => closeDrawer(true)}
          />
        )}

        {/* Left Navigation Sidebar (desktop collapsible/resizable; mobile slide-over drawer) */}
        <nav
          ref={sidebarRef}
          id="app-sidebar"
          aria-label="Primary navigation"
          aria-hidden={isCompact ? !drawerOpen : layout.sidebar.collapsed}
          className={`sidebar ${!isCompact && layout.sidebar.collapsed ? 'is-collapsed' : ''} ${isCompact ? 'is-drawer' : ''} ${isCompact && drawerOpen ? 'is-open' : ''}`.trim()}
          style={!isCompact ? { width: layout.sidebar.width } : undefined}
        >
          {isCompact && (
            <div className="sidebar-drawer-head">
              <span className="brand" style={{ fontSize: 13 }}>
                <span className="brand-mark">Ω</span>
                <span>Observatory</span>
              </span>
              <button
                type="button"
                className="btn sm"
                aria-label="Close navigation menu"
                onClick={() => closeDrawer(true)}
              >
                <X size={14} />
              </button>
            </div>
          )}
          <button
            type="button"
            className={`nav-btn ${nav === 'explore' ? 'active' : ''}`}
            aria-current={nav === 'explore' ? 'page' : undefined}
            onClick={() => setNav('explore')}
          >
            <Compass size={15} /> Explore
          </button>
          <button
            type="button"
            className={`nav-btn ${nav === 'workspace' ? 'active' : ''}`}
            aria-current={nav === 'workspace' ? 'page' : undefined}
            onClick={() => setNav('workspace')}
          >
            <Code2 size={15} /> Workspace
          </button>
          <button
            type="button"
            className={`nav-btn ${nav === 'dashboards' ? 'active' : ''}`}
            aria-current={nav === 'dashboards' ? 'page' : undefined}
            onClick={() => setNav('dashboards')}
          >
            <LayoutDashboard size={15} /> Dashboards
          </button>
          <button
            type="button"
            className={`nav-btn ${nav === 'monitors' ? 'active' : ''}`}
            aria-current={nav === 'monitors' ? 'page' : undefined}
            onClick={() => setNav('monitors')}
          >
            <ShieldAlert size={15} /> Monitors
            {unackedAlerts > 0 && <span className="nav-badge">{unackedAlerts}</span>}
          </button>
          <button
            type="button"
            className={`nav-btn ${nav === 'events' ? 'active' : ''}`}
            aria-current={nav === 'events' ? 'page' : undefined}
            onClick={() => setNav('events')}
          >
            <CalendarClock size={15} /> Events
          </button>

          <div style={{ flex: 1 }} />

          <button
            type="button"
            className={`nav-btn ${nav === 'settings' ? 'active' : ''}`}
            aria-current={nav === 'settings' ? 'page' : undefined}
            onClick={() => setNav('settings')}
          >
            <Settings size={15} /> Settings
          </button>
        </nav>

        <Splitter
          orientation="vertical"
          label="Resize navigation sidebar"
          valueNow={layout.sidebar.width}
          valueMin={SIDEBAR_BOUNDS.min}
          valueMax={SIDEBAR_BOUNDS.max}
          direction={1}
          hidden={isCompact || layout.sidebar.collapsed}
          onDragStart={() => {
            sidebarDragStartRef.current = layout.sidebar.width;
          }}
          onDelta={(delta, mode) => {
            const target = mode === 'absolute-from-start' ? sidebarDragStartRef.current + delta : layout.sidebar.width + delta;
            setSidebarWidth(target, false);
          }}
          onCommit={commitLayout}
          onReset={resetSidebarWidth}
        />

        {/* Active View */}
        <main className="main-content" aria-label="Workspace">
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

export const App: React.FC = () => (
  <LayoutProvider>
    <AppShell />
  </LayoutProvider>
);
