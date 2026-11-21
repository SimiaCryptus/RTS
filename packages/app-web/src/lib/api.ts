import type {
  AlertInboxItem,
  AppConfig,
  BaselineResult,
  CorrelationMatch,
  Dashboard,
  DataSource,
  DependencyGraph,
  DetectionEvent,
  DetectorSpec,
  Event,
  EventRelativeResult,
  Expr,
  GcxStatus,
  MetricCatalogEntry,
  MetricSeries,
  MonitorDefinition,
  MonitorRun,
  MonitorSummaryStats,
  Provenance,
  QueryPlan,
  StatisticalRegister,
  Tag,
  TagInspection,
  WorkspaceFile,
  WorldFrame,
} from '@observatory/shared';

async function reqJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed: ${res.status}`);
  }
  return data as T;
}

export interface PlannerExecuteResponse {
  plan: QueryPlan;
  worldFrame: WorldFrame;
  registers: StatisticalRegister[];
  baselines: BaselineResult[];
  detections: DetectionEvent[];
  events?: Event[];
}

export interface MonitorWithSummary extends MonitorDefinition {
  summary: MonitorSummaryStats;
}

export interface MonitorDetailResponse {
  monitor: MonitorDefinition;
  runs: MonitorRun[];
  detections: DetectionEvent[];
  summary: MonitorSummaryStats;
  plan: QueryPlan;
  series: MetricSeries[];
  baselines: BaselineResult[];
}

export const api = {
  health: () =>
    reqJson<{
      ok: boolean;
      mode: 'demo' | 'gcx';
      gcx: GcxStatus;
      store: {
        registers: number;
        monitors: number;
        monitorRuns: number;
        detections: number;
        unackedAlerts: number;
        provenanceRecords: number;
        cachedQueries: number;
      };
      timestamp: string;
    }>('/api/health'),

  getConfig: () => reqJson<AppConfig>('/api/config'),
  updateConfig: (patch: Partial<AppConfig>) =>
    reqJson<AppConfig>('/api/config', { method: 'PUT', body: JSON.stringify(patch) }),

  detectGcx: (binary?: string) =>
    reqJson<GcxStatus>(`/api/gcx/status${binary ? `?binary=${encodeURIComponent(binary)}` : ''}`),

  getRPackage: () => reqJson<{ version: string; combined: string }>('/api/r-package'),

  listDatasources: () => reqJson<{ mode: string; datasources: DataSource[] }>('/api/grafana/datasources'),
  listMetrics: () => reqJson<{ mode: string; metrics: MetricCatalogEntry[] }>('/api/grafana/metrics'),
  listEvents: (selector = '*', start = 'now-6h', end = 'now') =>
    reqJson<{ events: Event[] }>(
      `/api/grafana/events?selector=${encodeURIComponent(selector)}&start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`,
    ),

  executePlan: (body: {
    ast: Expr;
    start?: string;
    end?: string;
    step?: string;
    includeBaseline?: boolean;
    includeDetections?: boolean;
    detector?: DetectorSpec;
  }) => reqJson<PlannerExecuteResponse>('/api/planner/execute', { method: 'POST', body: JSON.stringify(body) }),

  listTags: () => reqJson<{ tags: Tag[] }>('/api/tags'),
  inspectTag: (id: string) => reqJson<TagInspection>(`/api/tags/inspect?id=${encodeURIComponent(id)}`),

  listWorkspaceFiles: () => reqJson<{ files: WorkspaceFile[] }>('/api/workspace/files'),
  saveWorkspaceFile: (path: string, content: string) =>
    reqJson<{ file: WorkspaceFile; dag: DependencyGraph }>('/api/workspace/file', {
      method: 'PUT',
      body: JSON.stringify({ path, content }),
    }),
  deleteWorkspaceFile: (path: string) =>
    reqJson<{ deleted: boolean }>(`/api/workspace/file?path=${encodeURIComponent(path)}`, { method: 'DELETE' }),
  getDag: () => reqJson<{ dag: DependencyGraph }>('/api/workspace/dag'),

  listRegisters: () => reqJson<{ registers: StatisticalRegister[] }>('/api/registers'),

  correlate: (body: { targetMetric: string; service?: string; start?: string; end?: string; maxLagMinutes?: number }) =>
    reqJson<{ target: string; matches: CorrelationMatch[] }>('/api/analytics/correlate', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  eventRelative: (body: {
    metric: string;
    service?: string;
    eventTag: string;
    beforeMinutes?: number;
    afterMinutes?: number;
    start?: string;
    end?: string;
  }) =>
    reqJson<{ result: EventRelativeResult }>('/api/analytics/event-relative', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  listDashboards: () => reqJson<{ dashboards: Dashboard[] }>('/api/dashboards'),
  saveDashboard: (dashboard: Dashboard) =>
    reqJson<{ dashboard: Dashboard }>('/api/dashboards', { method: 'PUT', body: JSON.stringify({ dashboard }) }),

  listMonitors: () => reqJson<{ monitors: MonitorWithSummary[] }>('/api/monitors'),
  createMonitor: (payload: Partial<MonitorDefinition>) =>
    reqJson<{ monitor: MonitorDefinition; summary: MonitorSummaryStats }>('/api/monitors', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteMonitor: (id: string) => reqJson<{ deleted: boolean }>(`/api/monitors/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  runMonitor: (id: string) =>
    reqJson<{ evaluation: unknown; summary: MonitorSummaryStats }>(`/api/monitors/${encodeURIComponent(id)}/run`, {
      method: 'POST',
    }),
  getMonitorDetail: (id: string) => reqJson<MonitorDetailResponse>(`/api/monitors/${encodeURIComponent(id)}/detail`),
  setDetectionFeedback: (eventId: string, feedback: 'true_positive' | 'false_positive' | 'unreviewed') =>
    reqJson<{ event: DetectionEvent; summary: MonitorSummaryStats }>(
      `/api/monitors/events/${encodeURIComponent(eventId)}/feedback`,
      { method: 'POST', body: JSON.stringify({ feedback }) },
    ),

  listAlertInbox: () => reqJson<{ alerts: AlertInboxItem[] }>('/api/alerts/inbox'),
  acknowledgeAlert: (id: string) =>
    reqJson<{ alert: AlertInboxItem }>(`/api/alerts/inbox/${encodeURIComponent(id)}/ack`, { method: 'POST' }),

  listProvenance: () => reqJson<{ records: Provenance[] }>('/api/provenance'),
};
