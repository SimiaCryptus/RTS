import {
  getActiveRuntime,
  getBrowserRuntime,
  setBridgeUrl,
  type HealthResponse,
  type MonitorDetailResponse,
  type MonitorWithSummary,
  type ObservatoryRuntime,
  type PlannerExecuteResponse,
} from './runtime';

export {
  getActiveRuntime,
  getBrowserRuntime,
  setBridgeUrl,
  type HealthResponse,
  type MonitorDetailResponse,
  type MonitorWithSummary,
  type ObservatoryRuntime,
  type PlannerExecuteResponse,
};

/**
 * Facade over the active ObservatoryRuntime (100% in-browser BrowserRuntime by default,
 * or optional HttpBridgeRuntime when a local companion URL is configured).
 */
export const api: ObservatoryRuntime = {
  get runtimeMode() {
    return getActiveRuntime().runtimeMode;
  },
  health: () => getActiveRuntime().health(),
  getConfig: () => getActiveRuntime().getConfig(),
  updateConfig: (patch) => getActiveRuntime().updateConfig(patch),
  detectGcx: (binary) => getActiveRuntime().detectGcx(binary),
  getRPackage: () => getActiveRuntime().getRPackage(),
  listDatasources: () => getActiveRuntime().listDatasources(),
  listMetrics: () => getActiveRuntime().listMetrics(),
  listEvents: (selector, start, end) => getActiveRuntime().listEvents(selector, start, end),
  executePlan: (body) => getActiveRuntime().executePlan(body),
  listTags: () => getActiveRuntime().listTags(),
  inspectTag: (id) => getActiveRuntime().inspectTag(id),
  listWorkspaceFiles: () => getActiveRuntime().listWorkspaceFiles(),
  saveWorkspaceFile: (path, content) => getActiveRuntime().saveWorkspaceFile(path, content),
  deleteWorkspaceFile: (path) => getActiveRuntime().deleteWorkspaceFile(path),
  getDag: () => getActiveRuntime().getDag(),
  listRegisters: () => getActiveRuntime().listRegisters(),
  correlate: (body) => getActiveRuntime().correlate(body),
  eventRelative: (body) => getActiveRuntime().eventRelative(body),
  listDashboards: () => getActiveRuntime().listDashboards(),
  saveDashboard: (dashboard) => getActiveRuntime().saveDashboard(dashboard),
  listMonitors: () => getActiveRuntime().listMonitors(),
  createMonitor: (payload) => getActiveRuntime().createMonitor(payload),
  deleteMonitor: (id) => getActiveRuntime().deleteMonitor(id),
  runMonitor: (id) => getActiveRuntime().runMonitor(id),
  getMonitorDetail: (id) => getActiveRuntime().getMonitorDetail(id),
  setDetectionFeedback: (eventId, feedback) => getActiveRuntime().setDetectionFeedback(eventId, feedback),
  listAlertInbox: () => getActiveRuntime().listAlertInbox(),
  acknowledgeAlert: (id) => getActiveRuntime().acknowledgeAlert(id),
  listProvenance: () => getActiveRuntime().listProvenance(),
  listCatalogDatasets: (filter) => getBrowserRuntime().listCatalogDatasets(filter),
  listForecasts: (query) => getBrowserRuntime().listForecasts(query),
  uploadDataset: (input) => getBrowserRuntime().uploadDataset(input),
  exportOdpkg: (meta) => getBrowserRuntime().exportOdpkg(meta),
  importOdpkg: (pkg) => getBrowserRuntime().importOdpkg(pkg),
  clearCache: (includePinned) => getBrowserRuntime().clearCache(includePinned),
};
