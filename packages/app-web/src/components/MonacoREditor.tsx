import React, { useEffect, useRef } from 'react';
import * as monaco from 'monaco-editor';
import editorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
import type { MetricCatalogEntry, Tag } from '@observatory/shared';
import { api } from '../lib/api';
import { getResolvedTokenHex, subscribeTheme, resolveTheme, type ThemeDescriptor } from '../lib/theme';

function stripHash(hex: string): string {
  return hex.replace(/^#/, '');
}

function applyMonacoObservatoryTheme(theme: ThemeDescriptor): string {
  const isLight = theme.colorScheme === 'light';
  const bg = getResolvedTokenHex('--color-canvas', theme.swatches.canvas);
  const fg = getResolvedTokenHex('--color-text', theme.swatches.text);
  const muted = getResolvedTokenHex('--color-text-muted', isLight ? '#64748b' : '#737c89');
  const secondary = getResolvedTokenHex('--color-text-secondary', isLight ? '#475569' : '#8c96a3');
  const accent = getResolvedTokenHex('--color-accent', theme.swatches.accent);
  const emerald = getResolvedTokenHex('--color-emerald', isLight ? '#008052' : '#50d29b');
  const amber = getResolvedTokenHex('--color-amber', isLight ? '#a15f00' : '#f1bb4b');
  const surface1 = getResolvedTokenHex('--color-surface-1', theme.swatches.surface);
  const selection = getResolvedTokenHex(
    '--color-surface-3',
    isLight ? '#dbeafe' : '#1e3a5f',
  );

  const themeName = `observatory-${theme.id}`;
  monaco.editor.defineTheme(themeName, {
    base: isLight ? 'vs' : 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: stripHash(muted), fontStyle: 'italic' },
      { token: 'keyword', foreground: stripHash(accent) },
      { token: 'string', foreground: stripHash(emerald) },
      { token: 'number', foreground: stripHash(amber) },
      { token: 'identifier', foreground: stripHash(fg) },
    ],
    colors: {
      'editor.background': bg,
      'editor.foreground': fg,
      'editorLineNumber.foreground': muted,
      'editorLineNumber.activeForeground': secondary,
      'editor.lineHighlightBackground': surface1,
      'editor.selectionBackground': selection,
      'editorCursor.foreground': accent,
    },
  });
  monaco.editor.setTheme(themeName);
  return themeName;
}

// Configure Monaco web worker locally for Vite
(self as unknown as { MonacoEnvironment?: { getWorker: () => Worker } }).MonacoEnvironment = {
  getWorker() {
    return new editorWorker();
  },
};

const OBSERVATORY_R_FUNCTIONS = [
  { name: 'metrics', snippet: 'metrics("${1:#latency}")', doc: 'Create a lazy telemetry expression from a metric name or semantic #tag.' },
  { name: 'measurements', snippet: 'measurements("${1:#inflation & #us}", start = time_window)', doc: 'Query public economic, energy, or world measurements via semantic #tags or dataset IDs.' },
  { name: 'time_window', snippet: 'time_window', doc: 'Global R variable synced with the top-bar Window selector (e.g. "now-5y", "now-1y", "all").' },
  { name: 'time_window_end', snippet: 'time_window_end', doc: 'Global R variable for the end of the active time window (defaults to "now").' },
  { name: 'forecasts', snippet: 'forecasts("${1:#recession}")', doc: 'Query prediction market or institutional forecast series (Polymarket, Kalshi, IMF).' },
  { name: 'revisions', snippet: 'revisions("${1:#unemployment}")', doc: 'Query historical vintage revisions for an economic series.' },
  { name: 'traces', snippet: 'traces("${1:traces_spanmetrics_duration_milliseconds}")', doc: 'Query TraceQL span metrics via gcx.' },
  { name: 'events', snippet: 'events("${1:#scale-up}")', doc: 'Query normalized platform & detection events.' },
  { name: 'where', snippet: 'where(country == "${1:USA}")', doc: 'Filter series by dimension or evaluate local value predicates.' },
  { name: 'by', snippet: 'by(${1:service})', doc: 'Group telemetry series by label dimension.' },
  { name: 'rate', snippet: 'rate("${1:1m}")', doc: 'Push down per-second counter rate() to Grafana PromQL.' },
  { name: 'delta', snippet: 'delta("${1:5m}")', doc: 'Push down gauge delta() to Grafana PromQL.' },
  { name: 'since', snippet: 'since("${1:1h}")', doc: 'Set explicit relative lookback window (e.g. "30m", "1h", "6h").' },
  { name: 'around', snippet: 'around(${1:scales}, before = "${2:10m}", after = "${3:20m}")', doc: 'Align telemetry relative to events (τ = t − t_event).' },
  { name: 'register', snippet: 'register(c("${1:5m}", "${2:1h}"))', doc: 'Compile a StatisticalRegister capturing moments, quantiles, and dynamics.' },
  { name: 'baseline', snippet: 'baseline(seasonal = "${1:daily}")', doc: 'Fit a robust expected distribution and confidence bands.' },
  { name: 'anomaly', snippet: 'anomaly(detector = ${1:trend() & quantile_exceedance(0.95)})', doc: 'Run composable anomaly detector and emit an EventFrame.' },
  { name: 'correlate', snippet: 'correlate(${1:x})', doc: 'Compute cross-series correlation table.' },
  { name: 'monitor', snippet: 'monitor(${1:expr}, name = "${2:My Monitor}", cadence = "${3:60s}")', doc: 'Promote an analytical expression to a scheduled monitor.' },
  { name: 'alert', snippet: 'alert(severity = ${1:0.75}, debounce = "${2:10m}", route = "inbox")', doc: 'Attach a notification policy to a monitor.' },
  { name: 'collect', snippet: 'collect(${1:x})', doc: 'Materialize a lazy expression into a WorldFrame.' },
  { name: 'quantile', snippet: 'quantile(${1:x}, ${2:0.95})', doc: 'Compute TaggedStatistic quantile preserving provenance.' },
  { name: 'distribution', snippet: 'distribution(${1:x})', doc: 'Extract empirical quantile distribution WorldFrame.' },
  { name: 'slope', snippet: 'slope(${1:x})', doc: 'Compute OLS trend slope per minute as a TaggedStatistic.' },
  { name: 'trend', snippet: 'trend(${1:0})', doc: 'Positive-slope trend detector component.' },
  { name: 'quantile_exceedance', snippet: 'quantile_exceedance(${1:0.95})', doc: 'Upper-tail quantile exceedance detector component.' },
  { name: 'zscore', snippet: 'zscore(${1:2.5})', doc: 'Robust MAD z-score anomaly detector component.' },
  { name: 'change_point', snippet: 'change_point(${1:2.5})', doc: 'CUSUM mean-shift change-point detector component.' },
  { name: 'brier_score', snippet: 'brier_score(${1:probs}, ${2:outcomes})', doc: 'Compute proper Brier score over probabilistic forecasts.' },
  { name: 'log_score', snippet: 'log_score(${1:probs}, ${2:outcomes})', doc: 'Compute logarithmic proper scoring rule over forecasts.' },
  { name: 'calibrate', snippet: 'calibrate(${1:probs}, ${2:outcomes}, bins = ${3:5})', doc: 'Compute empirical calibration bins and bias table.' },
  { name: 'forecast_error', snippet: 'forecast_error(${1:actual}, ${2:forecast})', doc: 'Compute mean forecast error and RMSE.' },
  { name: 'revision_error', snippet: 'revision_error(${1:initial}, ${2:revised})', doc: 'Compute data revision drift between initial and revised vintages.' },
  { name: 'confidence_spread', snippet: 'confidence_spread(${1:kalshi}, ${2:polymarket})', doc: 'Compute mean and max probability spread between two confidence sources.' },
  { name: 'disagreement', snippet: 'disagreement(${1:x})', doc: 'Compute cross-source disagreement range across providers.' },
  { name: 'liquidity_adjusted_probability', snippet: 'liquidity_adjusted_probability(${1:probs}, liquidity = ${2:liq}, spread = ${3:sp})', doc: 'Compute liquidity- and spread-weighted consensus probability.' },
];

let providersRegistered = false;
let latestTags: Tag[] = [];
let latestMetrics: MetricCatalogEntry[] = [];

function ensureRProvidersRegistered() {
  if (providersRegistered) return;
  providersRegistered = true;

  monaco.languages.registerCompletionItemProvider('r', {
    triggerCharacters: ['#', '"', "'", '('],
    provideCompletionItems(model, position) {
      const word = model.getWordUntilPosition(position);
      const linePrefix = model.getLineContent(position.lineNumber).slice(0, position.column - 1);
      const range: monaco.IRange = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: word.startColumn,
        endColumn: word.endColumn,
      };

      const suggestions: monaco.languages.CompletionItem[] = [];

      // Inside metrics("#...") or events("#...") -> prioritize semantic tags + catalog metrics
      if (/#[-a-zA-Z0-9_]*$/.test(linePrefix)) {
        const hashIdx = linePrefix.lastIndexOf('#');
        const tagRange: monaco.IRange = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: hashIdx + 1,
          endColumn: position.column,
        };
        for (const t of latestTags) {
          suggestions.push({
            label: t.id,
            kind: monaco.languages.CompletionItemKind.Keyword,
            insertText: t.id,
            range: tagRange,
            detail: `Tag (${t.roles.join(', ') || 'semantic'})`,
            documentation: `${t.description}${t.parents.length ? `\n\nParents: ${t.parents.join(', ')}` : ''}${t.metrics?.length ? `\nMetrics: ${t.metrics.join(', ')}` : ''}`,
          });
        }
        return { suggestions };
      }

      if (/(metrics|measurements|forecasts|revisions|traces)\s*\(\s*["'][^"']*$/.test(linePrefix)) {
        for (const m of latestMetrics) {
          suggestions.push({
            label: m.name,
            kind: monaco.languages.CompletionItemKind.Field,
            insertText: m.name,
            range,
            detail: `${m.metricType} · ${m.unit}`,
            documentation: `${m.description}\nTags: ${m.tags.join(' ')}`,
          });
        }
        for (const t of latestTags) {
          suggestions.push({
            label: t.id,
            kind: monaco.languages.CompletionItemKind.Keyword,
            insertText: t.id,
            range,
            detail: `Semantic Tag`,
            documentation: t.description,
          });
        }
        return { suggestions };
      }

      for (const fn of OBSERVATORY_R_FUNCTIONS) {
        suggestions.push({
          label: fn.name,
          kind: monaco.languages.CompletionItemKind.Function,
          insertText: fn.snippet,
          insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          range,
          detail: 'observatory R',
          documentation: fn.doc,
        });
      }

      return { suggestions };
    },
  });

  // Rich TagGraph hover provider (Section 17)
  monaco.languages.registerHoverProvider('r', {
    async provideHover(model, position) {
      const line = model.getLineContent(position.lineNumber);
      const tagRe = /#[-a-zA-Z0-9_]+/g;
      let match: RegExpExecArray | null;
      while ((match = tagRe.exec(line)) !== null) {
        const startCol = match.index + 1;
        const endCol = startCol + match[0].length;
        if (position.column >= startCol && position.column <= endCol) {
          const tagId = match[0];
          try {
            const info = await api.inspectTag(tagId);
            const lines = [
              `### ${info.tag.id} — ${info.tag.name}`,
              info.tag.description,
              info.ancestors.length ? `**Parents:** ${info.ancestors.map((a) => `\`${a.id}\``).join(', ')}` : '',
              info.neighbors.length
                ? `**Embedding Neighbors:** ${info.neighbors.map((n) => `\`${n.tag.id}\` (${n.similarity})`).join(', ')}`
                : '',
              info.metrics.length
                ? `**Metrics:** ${info.metrics.map((m) => `\`${m.name}\``).join(', ')}`
                : '',
              `**Registers:** ${info.registers.length} · **Monitors:** ${info.monitors.length} · **Recent Events:** ${info.recentEvents.length}`,
            ].filter(Boolean);
            return {
              range: new monaco.Range(position.lineNumber, startCol, position.lineNumber, endCol),
              contents: [{ value: lines.join('\n\n') }],
            };
          } catch {
            return null;
          }
        }
      }
      return null;
    },
  });
}

interface MonacoREditorProps {
  uri: string;
  value: string;
  language?: string;
  tags: Tag[];
  metrics: MetricCatalogEntry[];
  jumpToLine?: number;
  onChange: (value: string) => void;
  onRunSelection: (code: string) => void;
  onSave: () => void;
}

export const MonacoREditor: React.FC<MonacoREditorProps> = ({
  uri,
  value,
  language = 'r',
  tags,
  metrics,
  jumpToLine,
  onChange,
  onRunSelection,
  onSave,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const callbacksRef = useRef({ onChange, onRunSelection, onSave });
  callbacksRef.current = { onChange, onRunSelection, onSave };

  useEffect(() => {
    latestTags = tags;
    latestMetrics = metrics;
  }, [tags, metrics]);

  useEffect(() => {
    ensureRProvidersRegistered();
    if (!containerRef.current) return;

    const initialThemeName = applyMonacoObservatoryTheme(resolveTheme());

    const parsedUri = monaco.Uri.parse(uri);
    let model = monaco.editor.getModel(parsedUri);
    if (!model) {
      model = monaco.editor.createModel(value, language, parsedUri);
    }

    const editor = monaco.editor.create(containerRef.current, {
      model,
      theme: initialThemeName,
      fontFamily: "'JetBrains Mono', monospace",
      fontSize: 13,
      lineHeight: 20,
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      automaticLayout: true,
      tabSize: 2,
      padding: { top: 10, bottom: 10 },
      renderWhitespace: 'none',
      quickSuggestions: { other: true, comments: false, strings: true },
    });
    editorRef.current = editor;

    const extractBlockAtCursor = (): string => {
      const sel = editor.getSelection();
      const mdl = editor.getModel();
      if (!mdl) return '';
      if (sel && !sel.isEmpty()) {
        return mdl.getValueInRange(sel);
      }
      // Grab contiguous non-empty statement block around cursor
      const pos = editor.getPosition();
      if (!pos) return mdl.getValue();
      const total = mdl.getLineCount();
      let start = pos.lineNumber;
      let end = pos.lineNumber;
      while (start > 1 && mdl.getLineContent(start - 1).trim() !== '') start--;
      while (end < total && mdl.getLineContent(end + 1).trim() !== '') end++;
      return mdl.getValueInRange(new monaco.Range(start, 1, end, mdl.getLineMaxColumn(end)));
    };

    // Ctrl+Enter -> Run current expression/selection
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
      const code = extractBlockAtCursor();
      if (code.trim()) callbacksRef.current.onRunSelection(code);
    });

    // Shift+Enter -> Run and advance cursor
    editor.addCommand(monaco.KeyMod.Shift | monaco.KeyCode.Enter, () => {
      const code = extractBlockAtCursor();
      if (code.trim()) callbacksRef.current.onRunSelection(code);
      const pos = editor.getPosition();
      const mdl = editor.getModel();
      if (pos && mdl) {
        let next = pos.lineNumber + 1;
        while (next <= mdl.getLineCount() && mdl.getLineContent(next).trim() === '') next++;
        editor.setPosition({ lineNumber: Math.min(next, mdl.getLineCount()), column: 1 });
      }
    });

    // Ctrl+S -> Save workspace file
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      callbacksRef.current.onSave();
    });

    const sub = editor.onDidChangeModelContent(() => {
      callbacksRef.current.onChange(editor.getValue());
    });

    const unsubTheme = subscribeTheme(() => {
      applyMonacoObservatoryTheme(resolveTheme());
    });

    return () => {
      unsubTheme();
      sub.dispose();
      editor.dispose();
      editorRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch Monaco model cleanly when switching workspace file URIs (Section 16)
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const parsedUri = monaco.Uri.parse(uri);
    let model = monaco.editor.getModel(parsedUri);
    if (!model) {
      model = monaco.editor.createModel(value, language, parsedUri);
    } else if (model.getValue() !== value) {
      model.setValue(value);
    }
    if (editor.getModel() !== model) {
      editor.setModel(model);
    }
  }, [uri, value, language]);

  useEffect(() => {
    if (jumpToLine && editorRef.current) {
      editorRef.current.revealLineInCenter(jumpToLine);
      editorRef.current.setPosition({ lineNumber: jumpToLine, column: 1 });
      editorRef.current.focus();
    }
  }, [jumpToLine]);

  return <div ref={containerRef} style={{ width: '100%', height: '100%' }} />;
};
