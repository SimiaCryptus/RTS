export * from './types.js';
export * from './gcx-source.js';
export * from './demo-source.js';
import { DemoGrafanaSource } from './demo-source.js';
import { GcxGrafanaSource } from './gcx-source.js';
export class HybridGrafanaSource {
    demo = new DemoGrafanaSource();
    gcx;
    currentMode;
    constructor(config) {
        this.currentMode = config.mode;
        this.gcx = new GcxGrafanaSource({
            binaryPath: config.gcxBinaryPath,
            context: config.grafanaContext,
            defaultDatasource: config.defaultDatasource,
        });
    }
    get mode() {
        return this.currentMode;
    }
    reconfigure(config) {
        this.currentMode = config.mode;
        this.gcx = new GcxGrafanaSource({
            binaryPath: config.gcxBinaryPath,
            context: config.grafanaContext,
            defaultDatasource: config.defaultDatasource,
        });
    }
    active() {
        return this.currentMode === 'gcx' ? this.gcx : this.demo;
    }
    queryMetrics(query) {
        return this.active().queryMetrics(query);
    }
    queryTraceMetrics(query) {
        return this.active().queryTraceMetrics(query);
    }
    inspectDatasources() {
        return this.active().inspectDatasources();
    }
    inspectAlerts() {
        return this.active().inspectAlerts();
    }
    inspectResources(type) {
        return this.active().inspectResources(type);
    }
    listMetricCatalog() {
        return this.active().listMetricCatalog();
    }
    queryEvents(opts) {
        return this.active().queryEvents(opts);
    }
}
//# sourceMappingURL=index.js.map