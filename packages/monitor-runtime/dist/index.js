import { randomId, } from '@observatory/shared';
import { planExpression } from '@observatory/query-planner';
import { computeBaseline, computeStatisticalRegister, runDetector } from '@observatory/register-runtime';
export class MonitorEngine {
    grafana;
    store;
    getTags;
    datasetBackend;
    timer = null;
    lastAlertTime = new Map();
    constructor(grafana, store, getTags, datasetBackend) {
        this.grafana = grafana;
        this.store = store;
        this.getTags = getTags;
        this.datasetBackend = datasetBackend;
    }
    start(intervalMs = 30_000) {
        if (this.timer)
            return;
        this.timer = setInterval(() => {
            void this.tickDueMonitors();
        }, intervalMs);
    }
    stop() {
        if (this.timer) {
            clearInterval(this.timer);
            this.timer = null;
        }
    }
    async tickDueMonitors() {
        const monitors = this.store.listMonitors();
        const now = Date.now();
        for (const mon of monitors) {
            if (!mon.enabled)
                continue;
            const last = mon.lastRunAt ? Date.parse(mon.lastRunAt) : 0;
            if (now - last >= mon.cadenceSeconds * 1000) {
                try {
                    await this.evaluateMonitor(mon.id);
                }
                catch {
                    // Recorded in monitor_run inside evaluateMonitor
                }
            }
        }
    }
    async evaluateMonitor(monitorId) {
        const mon = this.store.getMonitor(monitorId);
        if (!mon)
            throw new Error(`Monitor not found: ${monitorId}`);
        const startedMs = Date.now();
        const [catalog, datasets] = await Promise.all([
            this.grafana.listMetricCatalog(),
            this.datasetBackend ? this.datasetBackend.listDatasets() : Promise.resolve([]),
        ]);
        const plan = planExpression(mon.expressionAst, {
            catalog,
            datasets,
            tags: this.getTags(),
            defaultStart: mon.lookback || 'now-1h',
            defaultEnd: 'now',
            defaultStep: '30s',
        });
        try {
            const frames = await Promise.all(plan.pushedQueries.map(async (q) => {
                if (q.datasetId && this.datasetBackend) {
                    const dsFrame = await this.datasetBackend.queryDataset({
                        selector: q.metricName,
                        datasetId: q.datasetId,
                        start: q.start,
                        end: q.end,
                        step: q.step,
                    });
                    if (dsFrame)
                        return dsFrame;
                }
                return plan.mode === 'traceql'
                    ? this.grafana.queryTraceMetrics({
                        expr: q.promql,
                        datasource: q.datasource,
                        start: q.start,
                        end: q.end,
                        step: q.step,
                    })
                    : this.grafana.queryMetrics({
                        expr: q.promql,
                        datasource: q.datasource,
                        start: q.start,
                        end: q.end,
                        step: q.step,
                    });
            }));
            const allSeries = frames.flatMap((f) => f.series);
            const registers = [];
            const baselines = [];
            const detections = [];
            for (const s of allSeries) {
                const reg = computeStatisticalRegister(s, mon.lookback || '1h');
                this.store.upsertRegister(reg);
                registers.push(reg);
                baselines.push(computeBaseline(s, { seasonal: 'daily' }));
                const dets = runDetector(s, mon.detector, {
                    monitorId: mon.id,
                    monitorName: mon.name,
                });
                for (const d of dets) {
                    this.store.recordDetectionEvent(d);
                    detections.push(d);
                }
            }
            const maxSeverity = detections.reduce((m, d) => Math.max(m, d.severity), 0);
            const maxScore = detections.reduce((m, d) => Math.max(m, d.score), 0);
            const status = detections.length > 0 ? 'alerting' : 'ok';
            const prov = frames[0]?.provenance;
            if (prov)
                this.store.recordProvenance(prov);
            const run = {
                id: `run_${randomId().slice(0, 12)}`,
                monitorId: mon.id,
                ranAt: new Date().toISOString(),
                durationMs: Date.now() - startedMs,
                status,
                detectionsCount: detections.length,
                maxSeverity,
                maxScore,
                provenanceId: prov?.id ?? 'none',
            };
            this.store.recordMonitorRun(run);
            // Alert policy evaluation (detection != notification, Section 20)
            const alertsEmitted = [];
            const debounceMs = (mon.alertPolicy.debounceMinutes ?? 10) * 60_000;
            const lastAlerted = this.lastAlertTime.get(mon.id) ?? 0;
            if (detections.length > 0 && maxSeverity >= mon.alertPolicy.minSeverity && Date.now() - lastAlerted >= debounceMs) {
                const topDet = detections.reduce((a, b) => (b.severity > a.severity ? b : a), detections[0]);
                const alertItem = {
                    id: `alrt_${randomId().slice(0, 10)}`,
                    monitorId: mon.id,
                    monitorName: mon.name,
                    eventId: topDet.id,
                    createdAt: new Date().toISOString(),
                    severity: topDet.severity,
                    title: `[${mon.name}] Anomaly Detected (severity ${(topDet.severity * 100).toFixed(0)}%)`,
                    message: topDet.summary,
                    acknowledged: false,
                    route: mon.alertPolicy.route,
                    scope: topDet.scope,
                    tags: topDet.tags,
                };
                this.store.recordAlertInbox(alertItem);
                this.lastAlertTime.set(mon.id, Date.now());
                alertsEmitted.push(alertItem);
            }
            const updated = {
                ...mon,
                lastState: status,
                lastRunAt: run.ranAt,
                updatedAt: run.ranAt,
            };
            this.store.upsertMonitor(updated);
            return {
                monitor: updated,
                run,
                plan,
                series: allSeries,
                baselines,
                registers,
                detections,
                alertsEmitted,
            };
        }
        catch (err) {
            const run = {
                id: `run_${randomId().slice(0, 12)}`,
                monitorId: mon.id,
                ranAt: new Date().toISOString(),
                durationMs: Date.now() - startedMs,
                status: 'error',
                detectionsCount: 0,
                maxSeverity: 0,
                maxScore: 0,
                errorMessage: err instanceof Error ? err.message : String(err),
                provenanceId: 'error',
            };
            this.store.recordMonitorRun(run);
            this.store.upsertMonitor({ ...mon, lastState: 'error', lastRunAt: run.ranAt, updatedAt: run.ranAt });
            throw err;
        }
    }
    /**
     * Computes monitor self-statistics & calibration (Section 48: "Every monitor learns").
     */
    summarizeMonitor(monitorId) {
        const runs = this.store.listMonitorRuns(monitorId, 200);
        const events = this.store.listDetectionEvents(monitorId, 200);
        const totalRuns = runs.length;
        const activations = runs.filter((r) => r.status === 'alerting').length;
        const activationRate = totalRuns > 0 ? Math.round((activations / totalRuns) * 1000) / 1000 : 0;
        const meanDurationMs = totalRuns > 0 ? Math.round(runs.reduce((a, r) => a + r.durationMs, 0) / totalRuns) : 0;
        const meanSeverity = events.length > 0
            ? Math.round((events.reduce((a, e) => a + e.severity, 0) / events.length) * 1000) / 1000
            : 0;
        const truePositives = events.filter((e) => e.feedback === 'true_positive').length;
        const falsePositives = events.filter((e) => e.feedback === 'false_positive').length;
        const unreviewed = events.filter((e) => !e.feedback || e.feedback === 'unreviewed').length;
        const labeled = truePositives + falsePositives;
        const precision = labeled > 0 ? Math.round((truePositives / labeled) * 1000) / 1000 : null;
        let calibrationNote = 'Run monitor and annotate detections to establish precision calibration.';
        if (precision !== null) {
            if (precision < 0.6) {
                calibrationNote = `High false-positive rate (${((1 - precision) * 100).toFixed(0)}%). Consider raising persistence or detector threshold.`;
            }
            else if (precision >= 0.85) {
                calibrationNote = `Well-calibrated policy (${(precision * 100).toFixed(0)}% precision across ${labeled} labeled events).`;
            }
            else {
                calibrationNote = `Moderate calibration (${(precision * 100).toFixed(0)}% precision across ${labeled} labeled events).`;
            }
        }
        else if (activationRate > 0.75 && totalRuns >= 3) {
            calibrationNote = 'Monitor is firing on >75% of runs — verify baseline drift or threshold sensitivity.';
        }
        return {
            monitorId,
            totalRuns,
            activations,
            activationRate,
            meanDurationMs,
            meanSeverity,
            truePositives,
            falsePositives,
            unreviewed,
            precision,
            calibrationNote,
        };
    }
}
//# sourceMappingURL=index.js.map