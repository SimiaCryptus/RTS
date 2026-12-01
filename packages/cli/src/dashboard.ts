import type {
  BaselineResult,
  Dashboard,
  DashboardViewRef,
  DataLoadLogEntry,
  DetectionEvent,
  MetricSeries,
  SemanticDiagnostic,
  StatisticalRegister,
} from '@observatory/shared';
import type { CliRuntime } from './runtime.js';

export interface PanelRunResult {
  id: string;
  title: string;
  expressionId: string;
  sourceFile?: string | undefined;
  ok: boolean;
  error?: string | undefined;
  durationMs: number;
  unit?: string | undefined;
  yLabel?: string | undefined;
  seriesCount: number;
  sampleCount: number;
  series: MetricSeries[];
  registers: StatisticalRegister[];
  baselines: BaselineResult[];
  detections: DetectionEvent[];
  diagnostics: SemanticDiagnostic[];
  loadEvents: DataLoadLogEntry[];
}

export interface DashboardRunResult {
  ok: boolean;
  id: string;
  title: string;
  description?: string | undefined;
  sourceFile?: string | undefined;
  tags: string[];
  range: { start: string; end: string; step?: string | undefined };
  durationMs: number;
  panelCount: number;
  okPanelCount: number;
  failedPanelCount: number;
  totalDetections: number;
  panels: PanelRunResult[];
}

export interface DashboardRunOptions {
  start?: string | undefined;
  end?: string | undefined;
  step?: string | undefined;
  includeBaseline?: boolean | undefined;
  includeDetections?: boolean | undefined;
}

async function runPanel(
  panel: DashboardViewRef,
  runtime: CliRuntime,
  range: { start: string; end: string; step?: string | undefined },
  opts: DashboardRunOptions,
): Promise<PanelRunResult> {
  const started = performance.now();
  try {
    const res = await runtime.executePlan({
      ast: panel.expr,
      start: range.start,
      end: range.end,
      step: range.step,
      includeBaseline: opts.includeBaseline ?? Boolean(panel.visualization.showBaseline),
      includeDetections: opts.includeDetections ?? Boolean(panel.visualization.showAnomalies),
    });
    const series = res.worldFrame.series ?? [];
    const sampleCount = series.reduce((acc, s) => acc + s.samples.length, 0);
    return {
      id: panel.id,
      title: panel.title,
      expressionId: panel.expressionId,
      sourceFile: panel.sourceFile,
      ok: true,
      durationMs: Math.round(performance.now() - started),
      unit: panel.visualization.unit,
      yLabel: panel.visualization.yLabel,
      seriesCount: series.length,
      sampleCount,
      series,
      registers: res.registers,
      baselines: res.baselines,
      detections: res.detections,
      diagnostics: res.plan.diagnostics,
      loadEvents: res.loadEvents,
    };
  } catch (err) {
    return {
      id: panel.id,
      title: panel.title,
      expressionId: panel.expressionId,
      sourceFile: panel.sourceFile,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      durationMs: Math.round(performance.now() - started),
      unit: panel.visualization.unit,
      yLabel: panel.visualization.yLabel,
      seriesCount: 0,
      sampleCount: 0,
      series: [],
      registers: [],
      baselines: [],
      detections: [],
      diagnostics: [],
      loadEvents: [],
    };
  }
}

export async function runDashboard(
  dashboard: Dashboard,
  runtime: CliRuntime,
  opts: DashboardRunOptions = {},
): Promise<DashboardRunResult> {
  const started = performance.now();
  const range = {
    start: opts.start || dashboard.defaultRange || 'now-5y',
    end: opts.end || 'now',
    step: opts.step,
  };

  const panels = await Promise.all(dashboard.panels.map((p) => runPanel(p, runtime, range, opts)));
  const okPanelCount = panels.filter((p) => p.ok).length;
  const failedPanelCount = panels.length - okPanelCount;
  const totalDetections = panels.reduce((acc, p) => acc + p.detections.length, 0);

  return {
    ok: failedPanelCount === 0,
    id: dashboard.id,
    title: dashboard.title,
    description: dashboard.description,
    sourceFile: dashboard.sourceFile,
    tags: dashboard.tags ?? [],
    range,
    durationMs: Math.round(performance.now() - started),
    panelCount: panels.length,
    okPanelCount,
    failedPanelCount,
    totalDetections,
    panels,
  };
}
