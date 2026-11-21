export * from './types.js';
export * from './gcx-source.js';
export * from './demo-source.js';

import type {
  AlertDefinition,
  AppConfig,
  DataSource,
  Event,
  MetricCatalogEntry,
  PromQuery,
  SeriesFrame,
  TraceQuery,
} from '@observatory/shared';
import { DemoGrafanaSource } from './demo-source.js';
import { GcxGrafanaSource } from './gcx-source.js';
import type { GrafanaSource } from './types.js';

export class HybridGrafanaSource implements GrafanaSource {
  private demo = new DemoGrafanaSource();
  private gcx: GcxGrafanaSource;
  private currentMode: 'demo' | 'gcx';

  constructor(config: Pick<AppConfig, 'mode' | 'gcxBinaryPath' | 'grafanaContext' | 'defaultDatasource'>) {
    this.currentMode = config.mode;
    this.gcx = new GcxGrafanaSource({
      binaryPath: config.gcxBinaryPath,
      context: config.grafanaContext,
      defaultDatasource: config.defaultDatasource,
    });
  }

  get mode(): 'demo' | 'gcx' {
    return this.currentMode;
  }

  reconfigure(config: Pick<AppConfig, 'mode' | 'gcxBinaryPath' | 'grafanaContext' | 'defaultDatasource'>): void {
    this.currentMode = config.mode;
    this.gcx = new GcxGrafanaSource({
      binaryPath: config.gcxBinaryPath,
      context: config.grafanaContext,
      defaultDatasource: config.defaultDatasource,
    });
  }

  private active(): GrafanaSource {
    return this.currentMode === 'gcx' ? this.gcx : this.demo;
  }

  queryMetrics(query: PromQuery): Promise<SeriesFrame> {
    return this.active().queryMetrics(query);
  }

  queryTraceMetrics(query: TraceQuery): Promise<SeriesFrame> {
    return this.active().queryTraceMetrics(query);
  }

  inspectDatasources(): Promise<DataSource[]> {
    return this.active().inspectDatasources();
  }

  inspectAlerts(): Promise<AlertDefinition[]> {
    return this.active().inspectAlerts();
  }

  inspectResources(type: string): Promise<unknown[]> {
    return this.active().inspectResources(type);
  }

  listMetricCatalog(): Promise<MetricCatalogEntry[]> {
    return this.active().listMetricCatalog();
  }

  queryEvents(opts?: { selector?: string; start?: string; end?: string }): Promise<Event[]> {
    return this.active().queryEvents(opts);
  }
}
