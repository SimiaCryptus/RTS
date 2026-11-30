import { ChannelType, WebR } from 'webr';
import type {
  BaselineResult,
  DataLoadLogEntry,
  DetectionEvent,
  Expr,
  QueryPlan,
  RegisterMetricByUrlInput,
  StatisticalRegister,
  WorldFrame,
  WorldFrameRow,
} from '@observatory/shared';
import { BUNDLED_R_PACKAGE } from './r-package.js';
import { createEmbedRuntime, type EmbedRuntime } from './runtime.js';

export type EmbedWebRStatus = 'idle' | 'loading' | 'ready' | 'error';
export type EmbedTheme = 'light' | 'dark';

export interface REmbedEvalResult {
  stdout: string;
  stderr: string;
  error?: string | undefined;
  plots: string[];
  dataframe?:
    | {
        columns: string[];
        rows: WorldFrameRow[];
        tags: string[];
        semanticType: string;
      }
    | undefined;
  worldFrames: WorldFrame[];
  plans: QueryPlan[];
  registers: StatisticalRegister[];
  baselines: BaselineResult[];
  detections: DetectionEvent[];
  durationMs: number;
}

export interface EmbedEngineOptions {
  /** Custom baseUrl for webR WASM/worker assets (defaults to webR's CDN). */
  webrBaseUrl?: string | undefined;
  /** Whether to load the bundled `observatory` R package on init (default true). */
  includeObservatory?: boolean | undefined;
  /** Allow external network data fetches from Observatory sources (default false). */
  allowNetwork?: boolean | undefined;
  /** Optional custom EmbedRuntime instance. */
  runtime?: EmbedRuntime | undefined;
  /** Default time range start (default 'now-5y'). */
  defaultStart?: string | undefined;
  /** Default time range end (default 'now'). */
  defaultEnd?: string | undefined;
}

export interface EmbedEvalOptions {
  start?: string | undefined;
  end?: string | undefined;
  theme?: EmbedTheme | undefined;
  plotWidth?: number | undefined;
  plotHeight?: number | undefined;
}

function rQuote(s: string): string {
  return JSON.stringify(s);
}

function bitmapToDataUrl(bitmap: ImageBitmap): string {
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.drawImage(bitmap, 0, 0);
  }
  return canvas.toDataURL('image/png');
}

function formatDataLoadLog(ev: DataLoadLogEntry): string {
  const cacheDesc =
    ev.cacheStatus === 'hit'
      ? `HIT (key=${ev.cacheKey ?? 'n/a'})`
      : ev.cacheStatus === 'miss'
        ? `MISS -> stored (key=${ev.cacheKey ?? 'n/a'})`
        : 'BYPASS';
  return `[data-load] ${ev.datasetId} (${ev.adapter}) | op=${ev.operation} | cache=${cacheDesc} | series=${ev.seriesCount} samples=${ev.sampleCount} | ${ev.durationMs}ms`;
}

function buildFrameInjectionR(astKey: string, wf: WorldFrame): string {
  const cols = wf.schema.map((c) => c.name);
  const colDefs = cols.map((colName) => {
    const schema = wf.schema.find((c) => c.name === colName);
    const vals = wf.rows.map((r) => r[colName]);
    if (schema?.type === 'number' || schema?.type === 'timestamp') {
      const nums = vals.map((v) =>
        v === null || v === undefined || Number.isNaN(Number(v)) ? 'NA_real_' : String(Number(v)),
      );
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
  const emptyCols =
    cols.length > 0
      ? wf.schema
          .map((col) => {
            if (col.type === 'number' || col.type === 'timestamp') return `${col.name} = numeric()`;
            if (col.type === 'boolean') return `${col.name} = logical()`;
            return `${col.name} = character()`;
          })
          .join(', ')
      : 'timestamp = numeric(), time = character(), metric = character(), series_id = character(), value = numeric()';
  const dfExpr =
    wf.rows.length > 0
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

function plotThemePalette(theme: EmbedTheme): { bg: string; fg: string; axis: string; main: string } {
  if (theme === 'dark') {
    return { bg: '#16151d', fg: '#e6e0d3', axis: '#a9a2b3', main: '#f3eee4' };
  }
  return { bg: '#fffdf8', fg: '#25222c', axis: '#5f5968', main: '#1e1b24' };
}

/**
 * Self-contained, sandbox-safe WebR execution engine for embedded R components.
 * Supports both pure R (stats, graphics, data.frames) and the Observatory R DSL.
 */
export class ObservatoryEmbedEngine {
  private webR: WebR | null = null;
  private status: EmbedWebRStatus = 'idle';
  private lastError: string | undefined;
  private initPromise: Promise<void> | null = null;
  private listeners = new Set<(status: EmbedWebRStatus, error?: string) => void>();
  private readonly runtime: EmbedRuntime;
  private readonly includeObservatory: boolean;
  private readonly webrBaseUrl: string | undefined;
  private defaultStart: string;
  private defaultEnd: string;
  private evalChain: Promise<unknown> = Promise.resolve();

  constructor(options: EmbedEngineOptions = {}) {
    this.includeObservatory = options.includeObservatory !== false;
    this.webrBaseUrl = options.webrBaseUrl;
    this.defaultStart = options.defaultStart ?? 'now-5y';
    this.defaultEnd = options.defaultEnd ?? 'now';
    this.runtime = options.runtime ?? createEmbedRuntime({ allowNetwork: options.allowNetwork });
  }

  getStatus(): { status: EmbedWebRStatus; error?: string | undefined } {
    return { status: this.status, error: this.lastError };
  }

  subscribe(fn: (status: EmbedWebRStatus, error?: string) => void): () => void {
    this.listeners.add(fn);
    fn(this.status, this.lastError);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private setStatus(status: EmbedWebRStatus, error?: string): void {
    this.status = status;
    this.lastError = error;
    for (const fn of this.listeners) fn(status, error);
  }

  async init(): Promise<void> {
    if (this.status === 'ready') return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      try {
        this.setStatus('loading');
        const isolated = typeof globalThis.crossOriginIsolated === 'boolean' && globalThis.crossOriginIsolated;
        const cfg: ConstructorParameters<typeof WebR>[0] = {
          channelType: isolated ? ChannelType.SharedArrayBuffer : ChannelType.PostMessage,
        };
        if (this.webrBaseUrl !== undefined && this.webrBaseUrl !== '') {
          cfg.baseUrl = this.webrBaseUrl;
        }
        const webR = new WebR(cfg);
        await webR.init();
        if (this.includeObservatory) {
          await webR.evalRVoid(BUNDLED_R_PACKAGE);
          await webR.evalRVoid(
            `time_window <- ${rQuote(this.defaultStart)}; time_window_end <- ${rQuote(this.defaultEnd)}; .observatory_env$default_start <- ${rQuote(this.defaultStart)}; .observatory_env$default_end <- ${rQuote(this.defaultEnd)}`,
          );
        }
        this.webR = webR;
        this.setStatus('ready');
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.setStatus('error', msg);
        this.initPromise = null;
        throw err;
      }
    })();

    return this.initPromise;
  }

  /** Serializes concurrent evaluations on the same WebR worker cleanly. */
  evaluate(code: string, opts: EmbedEvalOptions = {}): Promise<REmbedEvalResult> {
    const run = this.evalChain.then(
      () => this.evaluateInternal(code, opts),
      () => this.evaluateInternal(code, opts),
    );
    this.evalChain = run.catch(() => {});
    return run;
  }

  private async evaluateInternal(code: string, opts: EmbedEvalOptions): Promise<REmbedEvalResult> {
    const started = performance.now();
    await this.init();
    if (!this.webR) throw new Error('webR failed to initialize');

    const start = opts.start ?? this.defaultStart;
    const end = opts.end ?? this.defaultEnd;
    const theme: EmbedTheme = opts.theme ?? 'light';
    const palette = plotThemePalette(theme);
    const width = opts.plotWidth ?? 720;
    const height = opts.plotHeight ?? 380;

    if (this.includeObservatory) {
      await this.webR.evalRVoid(
        `time_window <- ${rQuote(start)}; time_window_end <- ${rQuote(end)}; .observatory_env$default_start <- ${rQuote(start)}; .observatory_env$default_end <- ${rQuote(end)}; .observatory_env$cache <- list(); .observatory_env$registered_metrics <- list(); .observatory_env$last_frame <- NULL; .observatory_env$last_expr <- NULL`,
      );
    }

    // Apply theme-aware plotting defaults via plot.new hook so base R plots match light/dark documents
    await this.webR.evalRVoid(
      `setHook("before.plot.new", function() { par(bg = ${rQuote(palette.bg)}, fg = ${rQuote(palette.fg)}, col.axis = ${rQuote(palette.axis)}, col.lab = ${rQuote(palette.fg)}, col.main = ${rQuote(palette.main)}, col.sub = ${rQuote(palette.axis)}) }, action = "replace")`,
    );

    const worldFrames: WorldFrame[] = [];
    const plans: QueryPlan[] = [];
    const registers: StatisticalRegister[] = [];
    const baselines: BaselineResult[] = [];
    const detections: DetectionEvent[] = [];
    const loadLogs: string[] = [];

    const maxFetchLoops = 32;
    const fetchedKeys = new Set<string>();
    const registeredKeys = new Set<string>();

    for (let attempt = 0; attempt <= maxFetchLoops; attempt++) {
      const shelter = await new this.webR.Shelter();
      try {
        const result = await shelter.captureR(code, {
          withAutoprint: true,
          captureStreams: true,
          captureConditions: true,
          captureGraphics: {
            width,
            height,
            bg: palette.bg,
          },
        });

        const stdout = result.output
          .filter((o) => o.type === 'stdout')
          .map((o) => String(o.data))
          .join('\n');
        const stderr = result.output
          .filter((o) => o.type === 'stderr')
          .map((o) => String(o.data))
          .join('\n');

        const plots = (result.images ?? []).map((img) => bitmapToDataUrl(img));

        let dataframe: REmbedEvalResult['dataframe'];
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
              dataframe = JSON.parse(dfJson) as REmbedEvalResult['dataframe'];
            }
          } catch {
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
                const ast = JSON.parse(lastExprJson) as Expr;
                const executed = await this.runtime.executePlan({
                  ast,
                  start,
                  end,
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
            } catch {
              // Ignore if no expr
            }
          }
        }

        const combinedStdout =
          loadLogs.length > 0 ? `${loadLogs.join('\n')}${stdout ? `\n\n${stdout}` : ''}` : stdout;

        return {
          stdout: combinedStdout,
          stderr,
          plots,
          dataframe,
          worldFrames,
          plans,
          registers,
          baselines,
          detections,
          durationMs: Math.round(performance.now() - started),
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);

        const regMarkerIdx = msg.indexOf('__OBSERVATORY_REGISTER__:');
        if (this.includeObservatory && regMarkerIdx !== -1 && attempt < maxFetchLoops) {
          const payloadJson = msg.slice(regMarkerIdx + '__OBSERVATORY_REGISTER__:'.length).split('\n')[0]?.trim() ?? '';
          if (registeredKeys.has(payloadJson)) {
            return {
              stdout: loadLogs.join('\n'),
              stderr: '',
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
            const payload = JSON.parse(payloadJson) as RegisterMetricByUrlInput;
            const regRes = await this.runtime.registerMetricByUrl(payload);
            loadLogs.push(`[register_metric] ${regRes.dataset.id} | status=${regRes.status}`);
            await this.webR.evalRVoid(
              `local({ .observatory_env$registered_metrics[[${rQuote(payloadJson)}]] <- list(id = ${rQuote(regRes.dataset.id)}, url = ${rQuote(regRes.url)}, status = ${rQuote(regRes.status)}) })`,
            );
            continue;
          } catch (regErr) {
            const regMsg = regErr instanceof Error ? regErr.message : String(regErr);
            return {
              stdout: loadLogs.join('\n'),
              stderr: '',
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
              stdout: loadLogs.join('\n'),
              stderr: '',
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
          const ast = JSON.parse(astJson) as Expr;
          const executed = await this.runtime.executePlan({
            ast,
            start,
            end,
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

        return {
          stdout: loadLogs.join('\n'),
          stderr: '',
          error: msg,
          plots: [],
          worldFrames,
          plans,
          registers,
          baselines,
          detections,
          durationMs: Math.round(performance.now() - started),
        };
      } finally {
        await shelter.purge();
      }
    }

    return {
      stdout: loadLogs.join('\n'),
      stderr: '',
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

let sharedEngine: ObservatoryEmbedEngine | null = null;

/** Returns a process/frame-shared ObservatoryEmbedEngine so repeated runs reuse the loaded WebR WASM instance. */
export function getSharedWebREngine(options: EmbedEngineOptions = {}): ObservatoryEmbedEngine {
  if (!sharedEngine) {
    sharedEngine = new ObservatoryEmbedEngine(options);
  }
  return sharedEngine;
}

export function createWebREngine(options: EmbedEngineOptions = {}): ObservatoryEmbedEngine {
  return new ObservatoryEmbedEngine(options);
}
