import { renderDataFrameTable, renderWorldFrameChart } from './charts.js';
import {
  getSharedWebREngine,
  type EmbedTheme,
  type ObservatoryEmbedEngine,
  type REmbedEvalResult,
} from './engine.js';

export type EmbedRunMode = 'auto' | 'manual';

export interface MountREmbedOptions {
  /** R source code to execute. */
  code: string;
  /** Optional title shown in the component header. */
  title?: string | undefined;
  /** 'auto' runs on mount; 'manual' waits for the reader to press Run. Default 'auto'. */
  mode?: EmbedRunMode | undefined;
  /** Light or dark color scheme. Default 'light'. */
  theme?: EmbedTheme | undefined;
  /** Whether the code panel is expanded initially. Default false for auto, true for manual. */
  showCode?: boolean | undefined;
  /** Whether the user can edit the R code and re-run it. Default true. */
  editable?: boolean | undefined;
  /** Default Observatory time_window start (e.g. 'now-5y', 'now-6h'). */
  start?: string | undefined;
  /** Default Observatory time_window end (default 'now'). */
  end?: string | undefined;
  /** Base R plot width in px (default 720). */
  plotWidth?: number | undefined;
  /** Base R plot height in px (default 380). */
  plotHeight?: number | undefined;
  /** Allow external network data fetches from Observatory sources (default false). */
  allowNetwork?: boolean | undefined;
  /** Custom webR base URL (optional). */
  webrBaseUrl?: string | undefined;
  /** Optional pre-created engine instance. */
  engine?: ObservatoryEmbedEngine | undefined;
  /** Callback fired after each execution completes. */
  onResult?: ((result: REmbedEvalResult) => void) | undefined;
  /** Callback fired when status changes. */
  onStatus?: ((status: string) => void) | undefined;
}

export interface MountedREmbed {
  /** Executes the current R code immediately. */
  run(): Promise<REmbedEvalResult>;
  /** Replaces the R code and optionally runs it. */
  setCode(code: string, runNow?: boolean): void;
  /** Gets the current R code. */
  getCode(): string;
  /** Updates the light/dark theme. */
  setTheme(theme: EmbedTheme): void;
  /** Returns the latest evaluation result, if any. */
  getResult(): REmbedEvalResult | null;
  /** Cleans up DOM and listeners. */
  destroy(): void;
}

export const EMBED_STYLES = `
.rts-embed {
  --rts-bg: #fffdf8;
  --rts-surface: #f5f0e6;
  --rts-border: #e0d7c7;
  --rts-border-strong: #cbbfa9;
  --rts-text: #25222c;
  --rts-muted: #706979;
  --rts-accent: #0f6b5f;
  --rts-on-accent: #ffffff;
  --rts-warn: #b0802a;
  --rts-bad: #b4441c;
  --rts-bad-soft: #f7e0d5;
  --rts-code-bg: #fbf8f2;
  font: 13.5px/1.45 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  color: var(--rts-text);
  background: var(--rts-bg);
  border: 1px solid var(--rts-border);
  border-radius: 10px;
  overflow: hidden;
  box-sizing: border-box;
}
.rts-embed[data-theme='dark'] {
  --rts-bg: #16151d;
  --rts-surface: #1f1d28;
  --rts-border: #2f2c38;
  --rts-border-strong: #443f4f;
  --rts-text: #e6e0d3;
  --rts-muted: #9c94a5;
  --rts-accent: #57c0ac;
  --rts-on-accent: #10201d;
  --rts-warn: #d9a84e;
  --rts-bad: #ef7c55;
  --rts-bad-soft: #3b211a;
  --rts-code-bg: #121118;
}
.rts-embed * { box-sizing: border-box; }
.rts-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 11px;
  background: var(--rts-surface);
  border-bottom: 1px solid var(--rts-border);
  flex-wrap: wrap;
}
.rts-header-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.rts-badge {
  font: 700 10.5px/1 ui-monospace, Menlo, Consolas, monospace;
  letter-spacing: 0.04em;
  padding: 3px 6px;
  border-radius: 5px;
  background: var(--rts-accent);
  color: var(--rts-on-accent);
}
.rts-title {
  font-weight: 600;
  font-size: 13px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.rts-status {
  font-size: 11.5px;
  color: var(--rts-muted);
}
.rts-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}
.rts-btn {
  font: 500 12px/1.2 inherit;
  padding: 4px 10px;
  border-radius: 6px;
  border: 1px solid var(--rts-border-strong);
  background: var(--rts-bg);
  color: var(--rts-text);
  cursor: pointer;
}
.rts-select {
  font: 500 12px/1.2 inherit;
  padding: 3px 6px;
  border-radius: 6px;
  border: 1px solid var(--rts-border-strong);
  background: var(--rts-bg);
  color: var(--rts-text);
  cursor: pointer;
}
.rts-btn:hover:not(:disabled) {
  border-color: var(--rts-accent);
  color: var(--rts-accent);
}
.rts-btn:disabled {
  opacity: 0.55;
  cursor: default;
}
.rts-btn-primary {
  background: var(--rts-accent);
  border-color: var(--rts-accent);
  color: var(--rts-on-accent);
}
.rts-btn-primary:hover:not(:disabled) {
  opacity: 0.9;
  color: var(--rts-on-accent);
}
.rts-code-panel {
  border-bottom: 1px solid var(--rts-border);
  background: var(--rts-code-bg);
}
.rts-code-panel[hidden] { display: none; }
.rts-textarea {
  display: block;
  width: 100%;
  min-height: 92px;
  max-height: 360px;
  padding: 10px 12px;
  border: 0;
  background: transparent;
  color: var(--rts-text);
  font: 12.5px/1.5 ui-monospace, Menlo, Consolas, monospace;
  resize: vertical;
  outline: none;
  tab-size: 2;
}
.rts-code-pre {
  margin: 0;
  padding: 10px 12px;
  overflow-x: auto;
  font: 12.5px/1.5 ui-monospace, Menlo, Consolas, monospace;
}
.rts-output {
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.rts-empty {
  color: var(--rts-muted);
  font-size: 12.5px;
  padding: 4px 0;
}
.rts-error {
  margin: 0;
  padding: 8px 10px;
  border-radius: 7px;
  background: var(--rts-bad-soft);
  color: var(--rts-bad);
  font: 12px/1.45 ui-monospace, Menlo, Consolas, monospace;
  white-space: pre-wrap;
  word-break: break-word;
}
.rts-plots {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.rts-plot-img {
  display: block;
  max-width: 100%;
  height: auto;
  border-radius: 6px;
  border: 1px solid var(--rts-border);
}
.rts-chart-wrap {
  border: 1px solid var(--rts-border);
  border-radius: 7px;
  padding: 6px 8px;
  background: var(--rts-bg);
}
.rts-chart-svg {
  display: block;
  width: 100%;
  height: auto;
}
.rts-chart-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  padding: 4px 4px 2px;
  font-size: 11.5px;
  color: var(--rts-muted);
}
.rts-legend-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.rts-legend-swatch {
  width: 9px;
  height: 9px;
  border-radius: 2px;
  display: inline-block;
}
.rts-legend-anomaly {
  color: var(--rts-bad);
  font-weight: 600;
}
.rts-table-wrap {
  overflow-x: auto;
  border: 1px solid var(--rts-border);
  border-radius: 7px;
}
.rts-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}
.rts-table th, .rts-table td {
  padding: 5px 8px;
  border-bottom: 1px solid var(--rts-border);
  text-align: left;
  white-space: nowrap;
}
.rts-table thead th {
  background: var(--rts-surface);
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  color: var(--rts-muted);
}
.rts-table td.rts-num {
  font-family: ui-monospace, Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums;
}
.rts-table td.rts-na {
  color: var(--rts-muted);
  font-style: italic;
}
.rts-table-note {
  padding: 4px 8px;
  font-size: 11px;
  color: var(--rts-muted);
  background: var(--rts-surface);
}
.rts-console {
  margin: 0;
  padding: 8px 10px;
  border-radius: 7px;
  background: var(--rts-code-bg);
  border: 1px solid var(--rts-border);
  font: 12px/1.45 ui-monospace, Menlo, Consolas, monospace;
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 320px;
  overflow: auto;
}
.rts-stderr {
  border-color: var(--rts-warn);
}
`;

function ensureStyles(root: HTMLElement | ShadowRoot): void {
  if (root instanceof ShadowRoot) {
    if (!root.querySelector('style[data-rts-embed]')) {
      const style = document.createElement('style');
      style.setAttribute('data-rts-embed', '');
      style.textContent = EMBED_STYLES;
      root.prepend(style);
    }
    return;
  }
  const doc = root.ownerDocument;
  if (!doc) return;
  if (!doc.head.querySelector('style[data-rts-embed]')) {
    const style = doc.createElement('style');
    style.setAttribute('data-rts-embed', '');
    style.textContent = EMBED_STYLES;
    doc.head.appendChild(style);
  }
}

/**
 * Mounts an interactive, sandbox-safe R / Observatory component into `container`.
 */
export function mountREmbed(container: HTMLElement | ShadowRoot, options: MountREmbedOptions): MountedREmbed {
  ensureStyles(container);

  const initialCode = options.code;
  let currentCode = initialCode;
  let currentStart = options.start ?? 'now-5y';
  let theme: EmbedTheme = options.theme ?? 'light';
  const mode: EmbedRunMode = options.mode ?? 'auto';
  const editable = options.editable !== false;
  let codeVisible = options.showCode ?? mode === 'manual';
  let lastResult: REmbedEvalResult | null = null;
  let destroyed = false;

  const engine =
    options.engine ??
    getSharedWebREngine({
      allowNetwork: options.allowNetwork,
      webrBaseUrl: options.webrBaseUrl,
      defaultStart: options.start,
      defaultEnd: options.end,
    });

  const root = document.createElement('div');
  root.className = 'rts-embed';
  root.dataset.theme = theme;

  // Header
  const header = document.createElement('div');
  header.className = 'rts-header';

  const headerLeft = document.createElement('div');
  headerLeft.className = 'rts-header-left';

  const badge = document.createElement('span');
  badge.className = 'rts-badge';
  badge.textContent = 'R';

  const titleEl = document.createElement('span');
  titleEl.className = 'rts-title';
  titleEl.textContent = options.title ?? 'R Component';

  const statusEl = document.createElement('span');
  statusEl.className = 'rts-status';
  statusEl.setAttribute('aria-live', 'polite');

  headerLeft.append(badge, titleEl, statusEl);

  const actions = document.createElement('div');
  actions.className = 'rts-actions';

  const windowSelect = document.createElement('select');
  windowSelect.className = 'rts-select';
  windowSelect.title = 'Observatory time_window';
  windowSelect.setAttribute('aria-label', 'Time window');
  const windowPresets = ['now-5y', 'now-1y', 'now-90d', 'now-30d', 'now-7d', 'now-24h', 'now-6h', 'now-1h'];
  if (!windowPresets.includes(currentStart)) {
    windowPresets.unshift(currentStart);
  }
  for (const w of windowPresets) {
    const opt = document.createElement('option');
    opt.value = w;
    opt.textContent = w.replace(/^now-/, '');
    if (w === currentStart) opt.selected = true;
    windowSelect.appendChild(opt);
  }
  windowSelect.addEventListener('change', () => {
    currentStart = windowSelect.value;
    void execute();
  });

  const toggleCodeBtn = document.createElement('button');
  toggleCodeBtn.type = 'button';
  toggleCodeBtn.className = 'rts-btn';
  toggleCodeBtn.textContent = codeVisible ? 'Hide code' : 'Code';

  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'rts-btn';
  resetBtn.textContent = 'Reset';
  resetBtn.hidden = true;

  const runBtn = document.createElement('button');
  runBtn.type = 'button';
  runBtn.className = 'rts-btn rts-btn-primary';
  runBtn.textContent = 'Run';

  actions.append(windowSelect, toggleCodeBtn, resetBtn, runBtn);
  header.append(headerLeft, actions);

  // Code panel
  const codePanel = document.createElement('div');
  codePanel.className = 'rts-code-panel';
  codePanel.hidden = !codeVisible;

  let textarea: HTMLTextAreaElement | null = null;
  let preCode: HTMLPreElement | null = null;

  if (editable) {
    textarea = document.createElement('textarea');
    textarea.className = 'rts-textarea';
    textarea.spellcheck = false;
    textarea.setAttribute('aria-label', 'R source code');
    textarea.value = currentCode;
    const lineCount = Math.max(3, Math.min(18, currentCode.split('\n').length + 1));
    textarea.rows = lineCount;
    textarea.addEventListener('input', () => {
      currentCode = textarea?.value ?? '';
      resetBtn.hidden = currentCode === initialCode;
    });
    textarea.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        void execute();
      }
    });
    codePanel.appendChild(textarea);
  } else {
    preCode = document.createElement('pre');
    preCode.className = 'rts-code-pre';
    preCode.textContent = currentCode;
    codePanel.appendChild(preCode);
  }

  // Output area
  const output = document.createElement('div');
  output.className = 'rts-output';

  const setStatusText = (text: string): void => {
    statusEl.textContent = text;
    options.onStatus?.(text);
  };

  const renderResult = (res: REmbedEvalResult): void => {
    output.replaceChildren();

    if (res.error) {
      const errEl = document.createElement('pre');
      errEl.className = 'rts-error';
      errEl.textContent = res.error;
      output.appendChild(errEl);
    }

    if (res.plots.length > 0) {
      const plotsWrap = document.createElement('div');
      plotsWrap.className = 'rts-plots';
      for (const [idx, dataUrl] of res.plots.entries()) {
        const img = document.createElement('img');
        img.className = 'rts-plot-img';
        img.src = dataUrl;
        img.alt = `${options.title ?? 'R'} plot ${idx + 1}`;
        plotsWrap.appendChild(img);
      }
      output.appendChild(plotsWrap);
    }

    // Only auto-render a fallback SVG time-series chart when the script did not
    // draw explicit R plots, and show the latest collected WorldFrame (matching
    // RTS WorkspaceView instead of duplicating every intermediate collect()).
    if (res.plots.length === 0 && res.worldFrames.length > 0) {
      const lastWf = res.worldFrames[res.worldFrames.length - 1];
      if (lastWf) {
        const chart = renderWorldFrameChart(lastWf, {
          baselines: res.baselines,
          detections: res.detections,
          dark: theme === 'dark',
        });
        if (chart) output.appendChild(chart);
      }
    }

    if (res.dataframe && res.dataframe.columns.length > 0 && res.dataframe.rows.length > 0) {
      output.appendChild(renderDataFrameTable(res.dataframe.columns, res.dataframe.rows));
    }

    if (res.stdout.trim() !== '') {
      const pre = document.createElement('pre');
      pre.className = 'rts-console';
      pre.textContent = res.stdout;
      output.appendChild(pre);
    }

    if (res.stderr.trim() !== '') {
      const pre = document.createElement('pre');
      pre.className = 'rts-console rts-stderr';
      pre.textContent = res.stderr;
      output.appendChild(pre);
    }

    if (output.childNodes.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'rts-empty';
      empty.textContent = 'Completed with no printed output.';
      output.appendChild(empty);
    }
  };

  const execute = async (): Promise<REmbedEvalResult> => {
    runBtn.disabled = true;
    const engStatus = engine.getStatus().status;
    setStatusText(engStatus === 'ready' ? 'Running…' : 'Loading WebR…');
    try {
      const res = await engine.evaluate(currentCode, {
        start: currentStart,
        end: options.end,
        theme,
        plotWidth: options.plotWidth,
        plotHeight: options.plotHeight,
      });
      if (destroyed) return res;
      lastResult = res;
      renderResult(res);
      setStatusText(res.error ? `Error (${res.durationMs}ms)` : `Ran in ${res.durationMs}ms`);
      options.onResult?.(res);
      return res;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const fallback: REmbedEvalResult = {
        stdout: '',
        stderr: '',
        error: msg,
        plots: [],
        worldFrames: [],
        plans: [],
        registers: [],
        baselines: [],
        detections: [],
        durationMs: 0,
      };
      if (!destroyed) {
        lastResult = fallback;
        renderResult(fallback);
        setStatusText('Error');
        options.onResult?.(fallback);
      }
      return fallback;
    } finally {
      if (!destroyed) runBtn.disabled = false;
    }
  };

  toggleCodeBtn.addEventListener('click', () => {
    codeVisible = !codeVisible;
    codePanel.hidden = !codeVisible;
    toggleCodeBtn.textContent = codeVisible ? 'Hide code' : 'Code';
  });

  resetBtn.addEventListener('click', () => {
    currentCode = initialCode;
    if (textarea) textarea.value = initialCode;
    resetBtn.hidden = true;
  });

  runBtn.addEventListener('click', () => {
    void execute();
  });

  root.append(header, codePanel, output);
  container.appendChild(root);

  if (mode === 'auto') {
    const loadingNote = document.createElement('div');
    loadingNote.className = 'rts-empty';
    loadingNote.textContent = 'Initializing R (WebR)…';
    output.appendChild(loadingNote);
    void execute();
  } else {
    const manualNote = document.createElement('div');
    manualNote.className = 'rts-empty';
    manualNote.textContent = 'Press Run to execute this R component in WebR.';
    output.appendChild(manualNote);
    setStatusText('Ready');
  }

  return {
    run: execute,
    setCode(nextCode: string, runNow = false): void {
      currentCode = nextCode;
      if (textarea) textarea.value = nextCode;
      if (preCode) preCode.textContent = nextCode;
      resetBtn.hidden = currentCode === initialCode;
      if (runNow) void execute();
    },
    getCode(): string {
      return currentCode;
    },
    setTheme(nextTheme: EmbedTheme): void {
      theme = nextTheme;
      root.dataset.theme = theme;
      if (lastResult) renderResult(lastResult);
    },
    getResult(): REmbedEvalResult | null {
      return lastResult;
    },
    destroy(): void {
      destroyed = true;
      root.remove();
    },
  };
}
