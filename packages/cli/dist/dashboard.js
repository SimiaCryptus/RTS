async function runPanel(panel, runtime, range, opts) {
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
    }
    catch (err) {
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
export async function runDashboard(dashboard, runtime, opts = {}) {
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
//# sourceMappingURL=dashboard.js.map