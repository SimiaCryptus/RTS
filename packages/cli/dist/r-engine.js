import fs from 'node:fs';
import path from 'node:path';
import { WebR } from 'webr';
import { BUNDLED_R_PACKAGE } from '@observatory/embed';
import { resolveWebRAssetsDir } from './webr-assets.js';
function rQuote(s) {
    return JSON.stringify(s);
}
function formatDataLoadLog(ev) {
    const cacheDesc = ev.cacheStatus === 'hit'
        ? `HIT (key=${ev.cacheKey ?? 'n/a'})`
        : ev.cacheStatus === 'miss'
            ? `MISS -> stored (key=${ev.cacheKey ?? 'n/a'})`
            : 'BYPASS';
    return `[data-load] ${ev.datasetId} (${ev.adapter}) | op=${ev.operation} | cache=${cacheDesc} | series=${ev.seriesCount} samples=${ev.sampleCount} | ${ev.durationMs}ms`;
}
function buildFrameInjectionR(astKey, wf) {
    const cols = wf.schema.map((c) => c.name);
    const colDefs = cols.map((colName) => {
        const schema = wf.schema.find((c) => c.name === colName);
        const vals = wf.rows.map((r) => r[colName]);
        if (schema?.type === 'number' || schema?.type === 'timestamp') {
            const nums = vals.map((v) => v === null || v === undefined || Number.isNaN(Number(v)) ? 'NA_real_' : String(Number(v)));
            return `${colName} = c(${nums.join(',')})`;
        }
        if (schema?.type === 'boolean') {
            const bools = vals.map((v) => (v ? 'TRUE' : 'FALSE'));
            return `${colName} = c(${bools.join(',')})`;
        }
        const strs = vals.map((v) => (v === null || v === undefined ? 'NA_character_' : rQuote(String(v))));
        return `${colName} = c(${strs.join(',')})`;
    });
    const tagsVec = wf.tags.length > 0 ? `c(${wf.tags.map(rQuote).join(',')})` : 'character()';
    const emptyCols = cols.length > 0
        ? wf.schema
            .map((col) => {
            if (col.type === 'number' || col.type === 'timestamp')
                return `${col.name} = numeric()`;
            if (col.type === 'boolean')
                return `${col.name} = logical()`;
            return `${col.name} = character()`;
        })
            .join(', ')
        : 'timestamp = numeric(), time = character(), metric = character(), series_id = character(), value = numeric()';
    const dfExpr = wf.rows.length > 0
        ? `data.frame(${colDefs.join(', ')}, stringsAsFactors = FALSE)`
        : `data.frame(${emptyCols}, stringsAsFactors = FALSE)`;
    return `
local({
  .df <- ${dfExpr}
  .wf <- new_world_frame(
    .df,
    tags = ${tagsVec},
    provenance = list(id = ${rQuote(wf.source.id)}, evaluatedAt = ${rQuote(wf.source.evaluatedAt)}),
    semantic_type = ${rQuote(wf.semanticType)}
  )
  .observatory_env$cache[[${rQuote(astKey)}]] <- .wf
})
`;
}
export class NodeObservatoryREngine {
    webR = null;
    initPromise = null;
    runtime;
    webrDir;
    allowNetwork;
    includeObservatory;
    defaultStart;
    defaultEnd;
    quiet;
    constructor(options) {
        this.runtime = options.runtime;
        this.webrDir = options.webrDir;
        this.allowNetwork = options.allowNetwork !== false;
        this.includeObservatory = options.includeObservatory !== false;
        this.defaultStart = options.defaultStart ?? 'now-5y';
        this.defaultEnd = options.defaultEnd ?? 'now';
        this.quiet = Boolean(options.quiet);
    }
    async init() {
        if (this.webR)
            return;
        if (this.initPromise)
            return this.initPromise;
        this.initPromise = (async () => {
            const assetsDir = await resolveWebRAssetsDir({
                webrDir: this.webrDir,
                allowNetwork: this.allowNetwork,
                quiet: this.quiet,
            });
            const baseUrl = assetsDir.endsWith(path.sep) ? assetsDir : `${assetsDir}${path.sep}`;
            const webR = new WebR({ baseUrl });
            await webR.init();
            if (this.includeObservatory) {
                await webR.evalRVoid(BUNDLED_R_PACKAGE);
                await webR.evalRVoid(`time_window <- ${rQuote(this.defaultStart)}; time_window_end <- ${rQuote(this.defaultEnd)}; .observatory_env$default_start <- ${rQuote(this.defaultStart)}; .observatory_env$default_end <- ${rQuote(this.defaultEnd)}`);
            }
            this.webR = webR;
        })();
        try {
            await this.initPromise;
        }
        catch (err) {
            this.initPromise = null;
            throw err;
        }
    }
    close() {
        if (this.webR) {
            try {
                this.webR.close();
            }
            catch {
                // Best-effort cleanup
            }
            this.webR = null;
            this.initPromise = null;
        }
    }
    async evaluate(code, opts = {}) {
        if (opts.timeoutMs && opts.timeoutMs > 0) {
            let timer;
            try {
                return await Promise.race([
                    this.evaluateInternal(code, opts),
                    new Promise((_, reject) => {
                        timer = setTimeout(() => {
                            this.close();
                            reject(new Error(`R script execution timed out after ${opts.timeoutMs}ms`));
                        }, opts.timeoutMs);
                    }),
                ]);
            }
            finally {
                if (timer)
                    clearTimeout(timer);
            }
        }
        return this.evaluateInternal(code, opts);
    }
    async resetPlotDevice(format, width, height) {
        if (!this.webR)
            return;
        const ext = format === 'svg' ? 'svg' : 'png';
        const openCmd = format === 'svg'
            ? `grDevices::svg("/tmp/obs_plot_%03d.svg", width = ${(width / 96).toFixed(2)}, height = ${(height / 96).toFixed(2)}, bg = "#ffffff")`
            : `grDevices::png("/tmp/obs_plot_%03d.png", width = ${Math.round(width)}, height = ${Math.round(height)}, bg = "#ffffff")`;
        await this.webR.evalRVoid(`
      local({
        while (grDevices::dev.cur() > 1L) {
          try(grDevices::dev.off(), silent = TRUE)
        }
        old_files <- list.files("/tmp", pattern = "^obs_plot_[0-9]+\\\\.(png|svg)$", full.names = TRUE)
        if (length(old_files) > 0L) unlink(old_files)
        ${openCmd}
      })
    `);
        void ext;
    }
    async collectPlots(opts) {
        if (!this.webR)
            return [];
        const format = opts.plotFormat ?? 'png';
        const ext = format === 'svg' ? 'svg' : 'png';
        const mimeType = format === 'svg' ? 'image/svg+xml' : 'image/png';
        const listJson = await this.webR.evalRString(`
      local({
        while (grDevices::dev.cur() > 1L) {
          try(grDevices::dev.off(), silent = TRUE)
        }
        files <- sort(list.files("/tmp", pattern = "^obs_plot_[0-9]+\\\\.${ext}$", full.names = TRUE))
        if (length(files) == 0L) "[]" else paste0("[", paste(vapply(files, function(f) paste0('"', f, '"'), character(1)), collapse = ","), "]")
      })
    `);
        const vfsPaths = JSON.parse(listJson || '[]');
        if (vfsPaths.length === 0)
            return [];
        if (opts.plotDir) {
            fs.mkdirSync(opts.plotDir, { recursive: true });
        }
        const prefix = opts.plotPrefix || 'plot';
        const captured = [];
        for (let i = 0; i < vfsPaths.length; i++) {
            const vfsPath = vfsPaths[i];
            const bytes = await this.webR.FS.readFile(vfsPath);
            const buf = Buffer.from(bytes);
            const num = String(i + 1).padStart(3, '0');
            let filePath;
            if (opts.plotDir) {
                filePath = path.join(opts.plotDir, `${prefix}-${num}.${ext}`);
                fs.writeFileSync(filePath, buf);
            }
            captured.push({
                index: i + 1,
                format,
                mimeType,
                byteLength: buf.byteLength,
                filePath,
                dataUrl: opts.includePlotDataUrls ? `data:${mimeType};base64,${buf.toString('base64')}` : undefined,
            });
        }
        return captured;
    }
    async evaluateInternal(code, opts) {
        const started = performance.now();
        await this.init();
        if (!this.webR)
            throw new Error('webR failed to initialize');
        const start = opts.start ?? this.defaultStart;
        const end = opts.end ?? this.defaultEnd;
        const step = opts.step;
        const plotFormat = opts.plotFormat ?? 'png';
        const plotWidth = opts.plotWidth ?? 800;
        const plotHeight = opts.plotHeight ?? 440;
        if (this.includeObservatory) {
            await this.webR.evalRVoid(`time_window <- ${rQuote(start)}; time_window_end <- ${rQuote(end)}; .observatory_env$default_start <- ${rQuote(start)}; .observatory_env$default_end <- ${rQuote(end)}; .observatory_env$cache <- list(); .observatory_env$registered_metrics <- list(); .observatory_env$last_frame <- NULL; .observatory_env$last_expr <- NULL`);
        }
        const worldFrames = [];
        const plans = [];
        const registers = [];
        const baselines = [];
        const detections = [];
        const loadLogs = [];
        const maxFetchLoops = 32;
        const fetchedKeys = new Set();
        const registeredKeys = new Set();
        for (let attempt = 0; attempt <= maxFetchLoops; attempt++) {
            await this.resetPlotDevice(plotFormat, plotWidth, plotHeight);
            const shelter = await new this.webR.Shelter();
            try {
                const result = await shelter.captureR(code, {
                    withAutoprint: true,
                    captureStreams: true,
                    captureConditions: true,
                    captureGraphics: false,
                });
                const stdout = result.output
                    .filter((o) => o.type === 'stdout')
                    .map((o) => String(o.data))
                    .join('\n');
                const stderr = result.output
                    .filter((o) => o.type === 'stderr')
                    .map((o) => String(o.data))
                    .join('\n');
                const plots = await this.collectPlots(opts);
                let dataframe;
                if (this.includeObservatory) {
                    try {
                        const dfJson = await this.webR.evalRString(`
              local({
                lf <- .observatory_env$last_frame
                if (is.null(lf) || !is.data.frame(lf)) return("")
                n <- min(nrow(lf), 250)
                sub <- lf[seq_len(n), , drop = FALSE]
                rows <- lapply(seq_len(nrow(sub)), function(i) {
                  as.list(sub[i, , drop = FALSE])
                })
                .obs_to_json(list(
                  columns = as.list(names(sub)),
                  rows = rows,
                  tags = as.list(attr(lf, "tags") %||% character()),
                  semanticType = attr(lf, "semantic_type") %||% "table"
                ))
              })
            `);
                        if (dfJson) {
                            dataframe = JSON.parse(dfJson);
                        }
                    }
                    catch {
                        // Non-fatal
                    }
                    if (worldFrames.length === 0) {
                        try {
                            const lastExprJson = await this.webR.evalRString(`
                local({
                  le <- .observatory_env$last_expr
                  if (is.null(le)) "" else .obs_to_json(le$ast)
                })
              `);
                            if (lastExprJson && !fetchedKeys.has(lastExprJson)) {
                                const ast = JSON.parse(lastExprJson);
                                const executed = await this.runtime.executePlan({
                                    ast,
                                    start,
                                    end,
                                    step,
                                    includeBaseline: true,
                                    includeDetections: true,
                                });
                                worldFrames.push(executed.worldFrame);
                                plans.push(executed.plan);
                                registers.push(...executed.registers);
                                baselines.push(...executed.baselines);
                                detections.push(...executed.detections);
                                for (const ev of executed.loadEvents ?? []) {
                                    loadLogs.push(formatDataLoadLog(ev));
                                }
                            }
                        }
                        catch {
                            // Ignore if no expr
                        }
                    }
                }
                return {
                    ok: true,
                    source: opts.source,
                    stdout,
                    stderr,
                    loadLogs,
                    plots,
                    dataframe,
                    worldFrames,
                    plans,
                    registers,
                    baselines,
                    detections,
                    durationMs: Math.round(performance.now() - started),
                };
            }
            catch (err) {
                const msg = err instanceof Error ? err.message : String(err);
                const regMarkerIdx = msg.indexOf('__OBSERVATORY_REGISTER__:');
                if (this.includeObservatory && regMarkerIdx !== -1 && attempt < maxFetchLoops) {
                    const payloadJson = msg.slice(regMarkerIdx + '__OBSERVATORY_REGISTER__:'.length).split('\n')[0]?.trim() ?? '';
                    if (registeredKeys.has(payloadJson)) {
                        return {
                            ok: false,
                            source: opts.source,
                            stdout: '',
                            stderr: '',
                            loadLogs,
                            error: 'Registration loop detected for register_metric() call',
                            plots: [],
                            worldFrames,
                            plans,
                            registers,
                            baselines,
                            detections,
                            durationMs: Math.round(performance.now() - started),
                        };
                    }
                    registeredKeys.add(payloadJson);
                    try {
                        const payload = JSON.parse(payloadJson);
                        const regRes = await this.runtime.registerMetricByUrl(payload);
                        loadLogs.push(`[register_metric] ${regRes.dataset.id} | status=${regRes.status}`);
                        await this.webR.evalRVoid(`local({ .observatory_env$registered_metrics[[${rQuote(payloadJson)}]] <- list(id = ${rQuote(regRes.dataset.id)}, url = ${rQuote(regRes.url)}, status = ${rQuote(regRes.status)}) })`);
                        continue;
                    }
                    catch (regErr) {
                        const regMsg = regErr instanceof Error ? regErr.message : String(regErr);
                        return {
                            ok: false,
                            source: opts.source,
                            stdout: '',
                            stderr: '',
                            loadLogs,
                            error: regMsg,
                            plots: [],
                            worldFrames,
                            plans,
                            registers,
                            baselines,
                            detections,
                            durationMs: Math.round(performance.now() - started),
                        };
                    }
                }
                const markerIdx = msg.indexOf('__OBSERVATORY_FETCH__:');
                if (this.includeObservatory && markerIdx !== -1 && attempt < maxFetchLoops) {
                    const astJson = msg.slice(markerIdx + '__OBSERVATORY_FETCH__:'.length).split('\n')[0]?.trim() ?? '';
                    if (fetchedKeys.has(astJson)) {
                        return {
                            ok: false,
                            source: opts.source,
                            stdout: '',
                            stderr: '',
                            loadLogs,
                            error: 'Materialization loop detected for expression AST',
                            plots: [],
                            worldFrames,
                            plans,
                            registers,
                            baselines,
                            detections,
                            durationMs: Math.round(performance.now() - started),
                        };
                    }
                    fetchedKeys.add(astJson);
                    try {
                        const ast = JSON.parse(astJson);
                        const executed = await this.runtime.executePlan({
                            ast,
                            start,
                            end,
                            step,
                            includeBaseline: true,
                            includeDetections: true,
                        });
                        worldFrames.push(executed.worldFrame);
                        plans.push(executed.plan);
                        registers.push(...executed.registers);
                        baselines.push(...executed.baselines);
                        detections.push(...executed.detections);
                        for (const ev of executed.loadEvents ?? []) {
                            loadLogs.push(formatDataLoadLog(ev));
                        }
                        await this.webR.evalRVoid(buildFrameInjectionR(astJson, executed.worldFrame));
                        continue;
                    }
                    catch (fetchErr) {
                        const fetchMsg = fetchErr instanceof Error ? fetchErr.message : String(fetchErr);
                        return {
                            ok: false,
                            source: opts.source,
                            stdout: '',
                            stderr: '',
                            loadLogs,
                            error: fetchMsg,
                            plots: [],
                            worldFrames,
                            plans,
                            registers,
                            baselines,
                            detections,
                            durationMs: Math.round(performance.now() - started),
                        };
                    }
                }
                return {
                    ok: false,
                    source: opts.source,
                    stdout: '',
                    stderr: '',
                    loadLogs,
                    error: msg,
                    plots: [],
                    worldFrames,
                    plans,
                    registers,
                    baselines,
                    detections,
                    durationMs: Math.round(performance.now() - started),
                };
            }
            finally {
                await shelter.purge();
            }
        }
        return {
            ok: false,
            source: opts.source,
            stdout: '',
            stderr: '',
            loadLogs,
            error: 'Exceeded maximum telemetry fetch passes',
            plots: [],
            worldFrames,
            plans,
            registers,
            baselines,
            detections,
            durationMs: Math.round(performance.now() - started),
        };
    }
}
//# sourceMappingURL=r-engine.js.map