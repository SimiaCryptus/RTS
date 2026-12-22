import type { WebR } from 'webr';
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
import { api } from './api';
import { BUNDLED_R_PACKAGE } from './runtime';
import { getResolvedTokenHex, resolveTheme } from './theme';

export type WebRStatus = 'idle' | 'loading' | 'ready' | 'error';
export type WebRChannelMode = 'sab' | 'postmessage';

export interface REvalResult {
  stdout: string;
  stderr: string;
  error?: string;
  plots: string[]; // PNG data URLs captured from webr::canvas()
  dataframe?: {
    columns: string[];
    rows: WorldFrameRow[];
    tags: string[];
    semanticType: string;
  };
  worldFrames: WorldFrame[];
  plans: QueryPlan[];
  registers: StatisticalRegister[];
  baselines: BaselineResult[];
  detections: DetectionEvent[];
  durationMs: number;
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
        ? `MISS -> stored (key=${ev.cacheKey ?? 'n/a'}, ttl=${ev.cacheTtlSeconds ?? 300}s)`
        : 'BYPASS';
  return `[data-load] ${ev.datasetId} (${ev.adapter}) | op=${ev.operation} | cache=${cacheDesc} | series=${ev.seriesCount} samples=${ev.sampleCount} | ${ev.durationMs}ms | url=${ev.url}`;
}

function rQuote(s: string): string {
  return JSON.stringify(s);
}

/**
 * Generates pure-R injection code to materialize a WorldFrame into `.observatory_env$cache[[astKey]]`
 * as a first-class S3 `c("world_frame", "data.frame")` object without requiring jsonlite.
 */
function buildFrameInjectionR(astKey: string, wf: WorldFrame): string {
  const cols = wf.schema.map((c) => c.name);
  const colDefs = cols.map((colName) => {
    const schema = wf.schema.find((c) => c.name === colName);
    const vals = wf.rows.map((r) => r[colName]);
    if (schema?.type === 'number' || schema?.type === 'timestamp') {
      const nums = vals.map((v) => (v === null || v === undefined || Number.isNaN(Number(v)) ? 'NA_real_' : String(Number(v))));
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

class ObservatoryWebRBridge {
  private webR: WebR | null = null;
  private status: WebRStatus = 'idle';
  private channelMode: WebRChannelMode =
    typeof globalThis.crossOriginIsolated === 'boolean' && globalThis.crossOriginIsolated ? 'sab' : 'postmessage';
  private initPromise: Promise<void> | null = null;
  private listeners = new Set<(status: WebRStatus, msg?: string, channel?: WebRChannelMode) => void>();
  private lastError?: string;
  private defaultStart = 'now-5y';
  private defaultEnd = 'now';

  getStatus(): { status: WebRStatus; error?: string; channelMode: WebRChannelMode } {
    return { status: this.status, error: this.lastError, channelMode: this.channelMode };
  }

  subscribe(fn: (status: WebRStatus, msg?: string, channel?: WebRChannelMode) => void): () => void {
    this.listeners.add(fn);
    fn(this.status, this.lastError, this.channelMode);
    return () => this.listeners.delete(fn);
  }

  private setStatus(s: WebRStatus, err?: string): void {
    this.status = s;
    this.lastError = err;
    for (const fn of this.listeners) fn(s, err, this.channelMode);
  }

  async init(): Promise<void> {
    if (this.status === 'ready') return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      try {
        this.setStatus('loading');
        const isolated = typeof globalThis.crossOriginIsolated === 'boolean' && globalThis.crossOriginIsolated;
        this.channelMode = isolated ? 'sab' : 'postmessage';
        const { ChannelType, WebR: WebRCtor } = await import('webr');
        const webR = new WebRCtor({
          channelType: isolated ? ChannelType.SharedArrayBuffer : ChannelType.PostMessage,
        });
        await webR.init();
        await webR.evalRVoid(BUNDLED_R_PACKAGE);
        await webR.evalRVoid(
          `time_window <- ${rQuote(this.defaultStart)}; time_window_end <- ${rQuote(this.defaultEnd)}; .observatory_env$default_start <- ${rQuote(this.defaultStart)}; .observatory_env$default_end <- ${rQuote(this.defaultEnd)}`,
        );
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

  async setDefaultTimeRange(start: string, end = 'now'): Promise<void> {
    this.defaultStart = start;
    this.defaultEnd = end;
    if (!this.webR || this.status !== 'ready') return;
    await this.webR.evalRVoid(
      `time_window <- ${rQuote(start)}; time_window_end <- ${rQuote(end)}; .observatory_env$default_start <- ${rQuote(start)}; .observatory_env$default_end <- ${rQuote(end)}; .observatory_env$cache <- list()`,
    );
  }

  async evaluate(code: string, opts: { start?: string; end?: string } = {}): Promise<REvalResult> {
    const started = performance.now();
    await this.init();
    if (!this.webR) throw new Error('webR failed to initialize');

    const start = opts.start ?? this.defaultStart;
    const end = opts.end ?? this.defaultEnd;
    this.defaultStart = start;
    this.defaultEnd = end;
    await this.webR.evalRVoid(
      `time_window <- ${rQuote(start)}; time_window_end <- ${rQuote(end)}; .observatory_env$default_start <- ${rQuote(start)}; .observatory_env$default_end <- ${rQuote(end)}; .observatory_env$cache <- list(); .observatory_env$registered_metrics <- list(); .observatory_env$last_frame <- NULL; .observatory_env$last_expr <- NULL`,
    );

    const worldFrames: WorldFrame[] = [];
    const plans: QueryPlan[] = [];
    const registers: StatisticalRegister[] = [];
    const baselines: BaselineResult[] = [];
    const detections: DetectionEvent[] = [];
    const loadLogs: string[] = [];

    const maxFetchLoops = 64;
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
            width: 760,
            height: 400,
            bg: getResolvedTokenHex('--color-surface-1', resolveTheme().swatches.surface),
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

        // Extract latest WorldFrame from R for the Dataframe Grid
        let dataframe: REvalResult['dataframe'];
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
            dataframe = JSON.parse(dfJson) as REvalResult['dataframe'];
          }
        } catch {
          // Non-fatal if no world_frame was produced
        }

        // If user created a lazy observatory_expr without calling collect(), auto-fetch plan preview!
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
              const executed = await api.executePlan({
                ast,
                start: opts.start,
                end: opts.end,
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
        if (regMarkerIdx !== -1 && attempt < maxFetchLoops) {
          const payloadJson = msg.slice(regMarkerIdx + '__OBSERVATORY_REGISTER__:'.length).split('\n')[0].trim();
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
            if (!api.registerMetricByUrl) {
              throw new Error('registerMetricByUrl() is not available in the active runtime');
            }
            const regRes = await api.registerMetricByUrl(payload);
            const tag = regRes.status === 'unchanged' ? 'unchanged (no-op)' : `registered (${regRes.dataset.adapter})`;
            loadLogs.push(`[register_metric] ${regRes.dataset.id} | status=${tag} | url=${regRes.url}`);
            await this.webR.evalRVoid(
              `local({ .observatory_env$registered_metrics[[${rQuote(payloadJson)}]] <- list(id = ${rQuote(regRes.dataset.id)}, url = ${rQuote(regRes.url)}, status = ${rQuote(regRes.status)}) })`,
            );
            continue;
          } catch (regErr) {
            const regMsg = regErr instanceof Error ? regErr.message : String(regErr);
            loadLogs.push(`[register_metric] ERROR: ${regMsg}`);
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
        if (markerIdx !== -1 && attempt < maxFetchLoops) {
          const astJson = msg.slice(markerIdx + '__OBSERVATORY_FETCH__:'.length).split('\n')[0].trim();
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
          const executed = await api.executePlan({
            ast,
            start: opts.start,
            end: opts.end,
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

          // Inject WorldFrame into webR cache and retry seamlessly
          const injectR = buildFrameInjectionR(astJson, executed.worldFrame);
          await this.webR.evalRVoid(injectR);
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
      stdout: '',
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

export const webrBridge = new ObservatoryWebRBridge();
