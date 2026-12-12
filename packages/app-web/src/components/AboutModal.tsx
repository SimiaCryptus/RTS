import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Check, Copy, TerminalSquare, X } from 'lucide-react';
import {
  buildDiagnosticsReport,
  getLogHistory,
  getLogLevel,
  setLogLevel,
  type LogLevel,
} from '../logger';

const RUNTIME_LIBRARIES = [
  {
    name: 'webR',
    version: '0.4',
    url: 'https://docs.r-wasm.org/webr/latest/',
    role: 'In-browser R statistical runtime compiled to WebAssembly',
  },
  {
    name: 'DuckDB-WASM',
    version: '1.29',
    url: 'https://duckdb.org/docs/api/wasm/overview',
    role: 'In-browser columnar SQL & Parquet reader',
  },
  {
    name: 'Monaco Editor',
    version: '0.52',
    url: 'https://microsoft.github.io/monaco-editor/',
    role: 'Tag-aware R code editor with hover diagnostics',
  },
  {
    name: 'React',
    version: '19.0',
    url: 'https://react.dev/',
    role: 'Interactive workbench UI',
  },
  {
    name: 'ThemeCAD',
    version: 'OKLab',
    url: 'https://tools.cognotik.com/companion/point-cad/',
    role: 'WCAG-verified design token solver',
  },
] as const;

export interface AboutModalProps {
  open: boolean;
  onClose: () => void;
  context: {
    view: string;
    timeRange: string;
    runtimeMode: 'browser' | 'bridge';
    mode: 'demo' | 'gcx';
    webrStatus: string;
    webrChannel: string;
    duckdbStatus: string;
    theme: string;
    online: boolean;
  };
}

export const AboutModal: React.FC<AboutModalProps> = ({ open, onClose, context }) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [logLevel, setLevel] = useState<LogLevel>(() => getLogLevel());
  const [copied, setCopied] = useState(false);
  const [copyNote, setCopyNote] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      setLevel(getLogLevel());
      setCopied(false);
      setCopyNote(null);
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  if (!open) {
    return <dialog ref={dialogRef} className="about-dialog" aria-labelledby="about-observatory-title" />;
  }

  const logCount = getLogHistory().length;

  function handleLevelChange(next: LogLevel) {
    setLevel(next);
    setLogLevel(next);
  }

  function handleCopyDiagnostics() {
    const report = buildDiagnosticsReport(context);
    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(report)
        .then(() => {
          setCopied(true);
          setCopyNote('Sanitized diagnostics JSON copied to clipboard.');
          window.setTimeout(() => setCopied(false), 3000);
        })
        .catch(() => {
          console.info('[observatory:diagnostics]\n' + report);
          setCopyNote('Clipboard unavailable — diagnostics written to browser console.');
        });
    } else {
      console.info('[observatory:diagnostics]\n' + report);
      setCopyNote('Clipboard unavailable — diagnostics written to browser console.');
    }
  }

  function handleBackdropClick(e: React.MouseEvent<HTMLDialogElement>) {
    if (e.target === dialogRef.current) {
      onClose();
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="about-dialog"
      aria-labelledby="about-observatory-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={handleBackdropClick}
    >
      <div className="about-modal">
        <div className="about-header">
          <div className="brand">
            <div className="brand-mark">Ω</div>
            <div>
              <h2 id="about-observatory-title" className="about-title">
                Observatory (RTS) <span className="about-version mono">v0.1.0</span>
              </h2>
              <div className="about-license">Apache-2.0 License · SimiaCryptus</div>
            </div>
          </div>
          <button
            type="button"
            className="btn sm"
            onClick={onClose}
            aria-label="Close About dialog"
          >
            <X size={14} />
          </button>
        </div>

        <p className="about-summary">
          A local-first statistical workbench in your browser powered by WebR for exploring time series,
          testing claims against public data and telemetry, and running calibrated monitors.
        </p>

        <section className="about-section">
          <h3>Privacy &amp; Local-First Execution</h3>
          <p className="about-note">
            All R scripts, statistical registers, baselines, and uploaded datasets run 100% locally in
            your browser via WebR WebAssembly. No user files or scripts are uploaded; public data
            fetches are optional and Observatory works offline with cached snapshots and synthetic
            Incident Lab worlds.
          </p>
        </section>

        <section className="about-section">
          <h3>Links &amp; Resources</h3>
          <ul className="about-links-grid">
            <li>
              <a href="https://tools.cognotik.com" target="_blank" rel="noopener noreferrer">
                Cognotik Tools Portal <ArrowUpRight size={12} />
              </a>
            </li>
            <li>
              <a
                href="https://tools.cognotik.com/companion/observatory/"
                target="_blank"
                rel="noopener noreferrer"
              >
                Portal Companion Page <ArrowUpRight size={12} />
              </a>
            </li>
            <li>
              <a href="https://github.com/SimiaCryptus/RTS" target="_blank" rel="noopener noreferrer">
                Source Code (GitHub) <ArrowUpRight size={12} />
              </a>
            </li>
            <li>
              <a
                href="https://github.com/SimiaCryptus/RTS/issues"
                target="_blank"
                rel="noopener noreferrer"
              >
                Report an Issue <ArrowUpRight size={12} />
              </a>
            </li>
            <li>
              <a
                href="https://github.com/SimiaCryptus/RTS/tree/main/docs"
                target="_blank"
                rel="noopener noreferrer"
              >
                Documentation <ArrowUpRight size={12} />
              </a>
            </li>
            <li>
              <a
                href="https://tools.cognotik.com/tools/RTS/demo/series/"
                target="_blank"
                rel="noopener noreferrer"
              >
                Narrated Demo Series <ArrowUpRight size={12} />
              </a>
            </li>
          </ul>
        </section>

        <section className="about-section">
          <h3>Core Runtime Dependencies</h3>
          <ul className="about-lib-list">
            {RUNTIME_LIBRARIES.map((lib) => (
              <li key={lib.name}>
                <a href={lib.url} target="_blank" rel="noopener noreferrer">
                  <strong>{lib.name}</strong> <code className="mono">{lib.version}</code>
                </a>
                <span>{lib.role}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="about-section">
          <h3>
            <TerminalSquare size={13} /> Runtime &amp; Diagnostics
          </h3>
          <div className="about-diagnostics-row">
            <label className="about-diag-label">
              Log level
              <select
                aria-label="Console log level"
                value={logLevel}
                onChange={(e) => handleLevelChange(e.target.value as LogLevel)}
              >
                <option value="debug">debug (verbose)</option>
                <option value="info">info (default)</option>
                <option value="warn">warn</option>
                <option value="error">error</option>
                <option value="silent">silent</option>
              </select>
            </label>
            <button type="button" className="btn" onClick={handleCopyDiagnostics}>
              {copied ? <Check size={13} /> : <Copy size={13} />}
              {copied ? 'Copied Diagnostics' : `Copy Diagnostics (${logCount} logs)`}
            </button>
          </div>
          {copyNote && <p className="about-copy-note">{copyNote}</p>}
          <p className="about-hint">
            Tip: append <code className="mono">?log=debug</code> or <code className="mono">?debug</code> to the URL to start with verbose logging enabled.
          </p>
        </section>
      </div>
    </dialog>
  );
};
