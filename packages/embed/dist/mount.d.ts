import { type EmbedTheme, type ObservatoryEmbedEngine, type REmbedEvalResult } from './engine.js';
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
export declare const EMBED_STYLES = "\n.rts-embed {\n  --rts-bg: #fffdf8;\n  --rts-surface: #f5f0e6;\n  --rts-border: #e0d7c7;\n  --rts-border-strong: #cbbfa9;\n  --rts-text: #25222c;\n  --rts-muted: #706979;\n  --rts-accent: #0f6b5f;\n  --rts-on-accent: #ffffff;\n  --rts-warn: #b0802a;\n  --rts-bad: #b4441c;\n  --rts-bad-soft: #f7e0d5;\n  --rts-code-bg: #fbf8f2;\n  font: 13.5px/1.45 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;\n  color: var(--rts-text);\n  background: var(--rts-bg);\n  border: 1px solid var(--rts-border);\n  border-radius: 10px;\n  overflow: hidden;\n  box-sizing: border-box;\n}\n.rts-embed[data-theme='dark'] {\n  --rts-bg: #16151d;\n  --rts-surface: #1f1d28;\n  --rts-border: #2f2c38;\n  --rts-border-strong: #443f4f;\n  --rts-text: #e6e0d3;\n  --rts-muted: #9c94a5;\n  --rts-accent: #57c0ac;\n  --rts-on-accent: #10201d;\n  --rts-warn: #d9a84e;\n  --rts-bad: #ef7c55;\n  --rts-bad-soft: #3b211a;\n  --rts-code-bg: #121118;\n}\n.rts-embed * { box-sizing: border-box; }\n.rts-header {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 8px;\n  padding: 7px 11px;\n  background: var(--rts-surface);\n  border-bottom: 1px solid var(--rts-border);\n  flex-wrap: wrap;\n}\n.rts-header-left {\n  display: flex;\n  align-items: center;\n  gap: 8px;\n  min-width: 0;\n}\n.rts-badge {\n  font: 700 10.5px/1 ui-monospace, Menlo, Consolas, monospace;\n  letter-spacing: 0.04em;\n  padding: 3px 6px;\n  border-radius: 5px;\n  background: var(--rts-accent);\n  color: var(--rts-on-accent);\n}\n.rts-title {\n  font-weight: 600;\n  font-size: 13px;\n  white-space: nowrap;\n  overflow: hidden;\n  text-overflow: ellipsis;\n}\n.rts-status {\n  font-size: 11.5px;\n  color: var(--rts-muted);\n}\n.rts-actions {\n  display: flex;\n  align-items: center;\n  gap: 6px;\n}\n.rts-btn {\n  font: 500 12px/1.2 inherit;\n  padding: 4px 10px;\n  border-radius: 6px;\n  border: 1px solid var(--rts-border-strong);\n  background: var(--rts-bg);\n  color: var(--rts-text);\n  cursor: pointer;\n}\n.rts-select {\n  font: 500 12px/1.2 inherit;\n  padding: 3px 6px;\n  border-radius: 6px;\n  border: 1px solid var(--rts-border-strong);\n  background: var(--rts-bg);\n  color: var(--rts-text);\n  cursor: pointer;\n}\n.rts-btn:hover:not(:disabled) {\n  border-color: var(--rts-accent);\n  color: var(--rts-accent);\n}\n.rts-btn:disabled {\n  opacity: 0.55;\n  cursor: default;\n}\n.rts-btn-primary {\n  background: var(--rts-accent);\n  border-color: var(--rts-accent);\n  color: var(--rts-on-accent);\n}\n.rts-btn-primary:hover:not(:disabled) {\n  opacity: 0.9;\n  color: var(--rts-on-accent);\n}\n.rts-code-panel {\n  border-bottom: 1px solid var(--rts-border);\n  background: var(--rts-code-bg);\n}\n.rts-code-panel[hidden] { display: none; }\n.rts-textarea {\n  display: block;\n  width: 100%;\n  min-height: 92px;\n  max-height: 360px;\n  padding: 10px 12px;\n  border: 0;\n  background: transparent;\n  color: var(--rts-text);\n  font: 12.5px/1.5 ui-monospace, Menlo, Consolas, monospace;\n  resize: vertical;\n  outline: none;\n  tab-size: 2;\n}\n.rts-code-pre {\n  margin: 0;\n  padding: 10px 12px;\n  overflow-x: auto;\n  font: 12.5px/1.5 ui-monospace, Menlo, Consolas, monospace;\n}\n.rts-output {\n  padding: 10px 12px;\n  display: flex;\n  flex-direction: column;\n  gap: 10px;\n}\n.rts-empty {\n  color: var(--rts-muted);\n  font-size: 12.5px;\n  padding: 4px 0;\n}\n.rts-error {\n  margin: 0;\n  padding: 8px 10px;\n  border-radius: 7px;\n  background: var(--rts-bad-soft);\n  color: var(--rts-bad);\n  font: 12px/1.45 ui-monospace, Menlo, Consolas, monospace;\n  white-space: pre-wrap;\n  word-break: break-word;\n}\n.rts-plots {\n  display: flex;\n  flex-direction: column;\n  gap: 8px;\n}\n.rts-plot-img {\n  display: block;\n  max-width: 100%;\n  height: auto;\n  border-radius: 6px;\n  border: 1px solid var(--rts-border);\n}\n.rts-chart-wrap {\n  border: 1px solid var(--rts-border);\n  border-radius: 7px;\n  padding: 6px 8px;\n  background: var(--rts-bg);\n}\n.rts-chart-svg {\n  display: block;\n  width: 100%;\n  height: auto;\n}\n.rts-chart-legend {\n  display: flex;\n  flex-wrap: wrap;\n  gap: 10px;\n  padding: 4px 4px 2px;\n  font-size: 11.5px;\n  color: var(--rts-muted);\n}\n.rts-legend-item {\n  display: inline-flex;\n  align-items: center;\n  gap: 5px;\n}\n.rts-legend-swatch {\n  width: 9px;\n  height: 9px;\n  border-radius: 2px;\n  display: inline-block;\n}\n.rts-legend-anomaly {\n  color: var(--rts-bad);\n  font-weight: 600;\n}\n.rts-table-wrap {\n  overflow-x: auto;\n  border: 1px solid var(--rts-border);\n  border-radius: 7px;\n}\n.rts-table {\n  width: 100%;\n  border-collapse: collapse;\n  font-size: 12px;\n}\n.rts-table th, .rts-table td {\n  padding: 5px 8px;\n  border-bottom: 1px solid var(--rts-border);\n  text-align: left;\n  white-space: nowrap;\n}\n.rts-table thead th {\n  background: var(--rts-surface);\n  font-size: 11px;\n  text-transform: uppercase;\n  letter-spacing: 0.03em;\n  color: var(--rts-muted);\n}\n.rts-table td.rts-num {\n  font-family: ui-monospace, Menlo, Consolas, monospace;\n  font-variant-numeric: tabular-nums;\n}\n.rts-table td.rts-na {\n  color: var(--rts-muted);\n  font-style: italic;\n}\n.rts-table-note {\n  padding: 4px 8px;\n  font-size: 11px;\n  color: var(--rts-muted);\n  background: var(--rts-surface);\n}\n.rts-console {\n  margin: 0;\n  padding: 8px 10px;\n  border-radius: 7px;\n  background: var(--rts-code-bg);\n  border: 1px solid var(--rts-border);\n  font: 12px/1.45 ui-monospace, Menlo, Consolas, monospace;\n  white-space: pre-wrap;\n  word-break: break-word;\n  max-height: 320px;\n  overflow: auto;\n}\n.rts-stderr {\n  border-color: var(--rts-warn);\n}\n";
/**
 * Mounts an interactive, sandbox-safe R / Observatory component into `container`.
 */
export declare function mountREmbed(container: HTMLElement | ShadowRoot, options: MountREmbedOptions): MountedREmbed;
//# sourceMappingURL=mount.d.ts.map