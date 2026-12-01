import fs from 'node:fs';
import path from 'node:path';
import { runDashboard } from './dashboard.js';
import { formatDashboardResults, formatRScriptResult } from './formatters.js';
import { NodeObservatoryREngine } from './r-engine.js';
import { createCliRuntime } from './runtime.js';
import { ReadOnlyWorkspace, resolveWorkspaceDir } from './workspace.js';
const CLI_VERSION = '0.1.0';
const HELP_TEXT = `Observatory CLI v${CLI_VERSION} — single-file Node.js runner for Observatory R scripts & dashboards

Usage:
  observatory <command> [target] [options]

Commands:
  run <file.R | ->         Run an Observatory R script file (or "-" for stdin, or -e <code>)
  eval <code>              Evaluate inline Observatory R code
  dashboard [id|file]      Execute a dashboard by ID or YAML path (or --all)
  query <selector>         Execute a metric/dataset selector and output registers & summary
  list [kind]              List workspace files (dashboards | analysis | monitor | tags | all)
  catalog [search]         List or search datasets & demo metrics
  help                     Show this help message

Options:
  -e, --eval <code>        Inline R code to execute (with "run")
  -w, --workspace <dir>    Observatory workspace directory (auto-detected if omitted)
  --start <range>          Time window start (e.g. now-6h, now-90d, now-5y)
  --end <range>            Time window end (default: now)
  --step <duration>        Query step interval (e.g. 30s, 5m)
  --offline                Disable external network fetches (synthetic & demo data only)
  --all                    Run all workspace dashboards (with "dashboard")
  --json                   Shorthand for --format json
  -f, --format <fmt>       Output format: text | json | markdown | html (default: text)
  -o, --output <file>      Write output/report to file instead of stdout
  --plot-dir <dir>         Save R plots to directory (PNG or SVG)
  --plot-format <fmt>      Plot format: png | svg (default: png)
  --plot-width <px>        Plot width in pixels (default: 800)
  --plot-height <px>       Plot height in pixels (default: 440)
  --include-series         Include raw series samples / full dataframe rows in JSON output
  --webr-dir <dir>         Path to local webR dist directory (overrides auto-detection/cache)
  --timeout <ms>           Execution timeout in milliseconds (for R scripts)
  -v, --verbose            Include data-load logs, diagnostics, and timing summary
  -q, --quiet              Suppress progress messages on stderr
  -h, --help               Show help
  --version                Show version

Examples:
  observatory run observatory/analysis/incident-lab.R --offline --json
  observatory run observatory/analysis/incident-lab.R --offline --plot-dir ./out --format markdown -o report.md
  observatory eval 'mean(1:10)' --offline --json
  observatory dashboard incident-lab-forensics --offline --format html -o dashboard.html
  observatory dashboard --all --offline --json
  observatory query syn_simpsons_latency --offline --json
  observatory list dashboards --json
`;
class UsageError extends Error {
}
function parseCliArgs(argv) {
    const positionals = [];
    const opts = {
        offline: false,
        all: false,
        format: 'text',
        plotFormat: 'png',
        includeSeries: false,
        verbose: false,
        quiet: false,
        help: false,
        version: false,
    };
    const takeValue = (flag, i) => {
        const next = argv[i + 1];
        if (next === undefined)
            throw new UsageError(`Missing value for ${flag}`);
        return [next, i + 1];
    };
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '--') {
            positionals.push(...argv.slice(i + 1));
            break;
        }
        if (arg === '-h' || arg === '--help') {
            opts.help = true;
        }
        else if (arg === '--version') {
            opts.version = true;
        }
        else if (arg === '--offline') {
            opts.offline = true;
        }
        else if (arg === '--all') {
            opts.all = true;
        }
        else if (arg === '--json') {
            opts.format = 'json';
        }
        else if (arg === '--include-series') {
            opts.includeSeries = true;
        }
        else if (arg === '-v' || arg === '--verbose') {
            opts.verbose = true;
        }
        else if (arg === '-q' || arg === '--quiet') {
            opts.quiet = true;
        }
        else if (arg === '-e' || arg === '--eval') {
            [opts.evalCode, i] = takeValue(arg, i);
        }
        else if (arg === '-w' || arg === '--workspace') {
            [opts.workspace, i] = takeValue(arg, i);
        }
        else if (arg === '--start') {
            [opts.start, i] = takeValue(arg, i);
        }
        else if (arg === '--end') {
            [opts.end, i] = takeValue(arg, i);
        }
        else if (arg === '--step') {
            [opts.step, i] = takeValue(arg, i);
        }
        else if (arg === '-f' || arg === '--format') {
            let val;
            [val, i] = takeValue(arg, i);
            if (val !== 'text' && val !== 'json' && val !== 'markdown' && val !== 'html') {
                throw new UsageError(`Invalid --format "${val}". Expected: text | json | markdown | html`);
            }
            opts.format = val;
        }
        else if (arg === '-o' || arg === '--output') {
            [opts.output, i] = takeValue(arg, i);
        }
        else if (arg === '--plot-dir') {
            [opts.plotDir, i] = takeValue(arg, i);
        }
        else if (arg === '--plot-format') {
            let val;
            [val, i] = takeValue(arg, i);
            if (val !== 'png' && val !== 'svg') {
                throw new UsageError(`Invalid --plot-format "${val}". Expected: png | svg`);
            }
            opts.plotFormat = val;
        }
        else if (arg === '--plot-width') {
            let val;
            [val, i] = takeValue(arg, i);
            opts.plotWidth = Number(val);
        }
        else if (arg === '--plot-height') {
            let val;
            [val, i] = takeValue(arg, i);
            opts.plotHeight = Number(val);
        }
        else if (arg === '--webr-dir') {
            [opts.webrDir, i] = takeValue(arg, i);
        }
        else if (arg === '--timeout') {
            let val;
            [val, i] = takeValue(arg, i);
            opts.timeoutMs = Number(val);
        }
        else if (arg.startsWith('-') && arg !== '-') {
            throw new UsageError(`Unknown option: ${arg}`);
        }
        else {
            positionals.push(arg);
        }
    }
    const command = positionals.shift() ?? '';
    return { command, positionals, ...opts };
}
async function readStdin() {
    const chunks = [];
    for await (const chunk of process.stdin) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
    }
    return Buffer.concat(chunks).toString('utf8');
}
function writeOutput(text, outputPath) {
    const content = text.endsWith('\n') ? text : `${text}\n`;
    if (outputPath) {
        const full = path.resolve(outputPath);
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, content, 'utf8');
    }
    else {
        process.stdout.write(content);
    }
}
async function main() {
    const args = parseCliArgs(process.argv.slice(2));
    if (args.version) {
        writeOutput(`observatory-cli ${CLI_VERSION}`);
        return 0;
    }
    if (args.help || !args.command || args.command === 'help') {
        writeOutput(HELP_TEXT);
        return 0;
    }
    const wsDir = resolveWorkspaceDir(args.workspace);
    const workspace = new ReadOnlyWorkspace(wsDir);
    const tags = workspace.loadTags();
    const runtime = createCliRuntime({
        allowNetwork: !args.offline,
        tags,
    });
    if (args.command === 'list') {
        const kindArg = (args.positionals[0] || 'all').toLowerCase();
        const kindMap = {
            all: 'all',
            dashboard: 'dashboard',
            dashboards: 'dashboard',
            analysis: 'analysis',
            scripts: 'analysis',
            monitor: 'monitor',
            monitors: 'monitor',
            tag: 'tags',
            tags: 'tags',
            config: 'config',
        };
        const kind = kindMap[kindArg];
        if (!kind) {
            throw new UsageError(`Unknown list kind "${kindArg}". Expected: dashboards | analysis | monitor | tags | all`);
        }
        if (kind === 'dashboard') {
            const dashboards = workspace.loadDashboards();
            if (args.format === 'json') {
                writeOutput(JSON.stringify({
                    workspace: wsDir,
                    dashboards: dashboards.map((d) => ({
                        id: d.id,
                        title: d.title,
                        defaultRange: d.defaultRange,
                        panelCount: d.panels.length,
                        tags: d.tags,
                        sourceFile: d.sourceFile,
                    })),
                }, null, 2), args.output);
            }
            else {
                const lines = dashboards.map((d) => `${d.id.padEnd(32)} ${String(d.panels.length).padStart(2)} panels  ${d.title}`);
                writeOutput(lines.length > 0 ? lines.join('\n') : '(no dashboards found)', args.output);
            }
            return 0;
        }
        const files = workspace.listFiles(kind);
        if (args.format === 'json') {
            writeOutput(JSON.stringify({
                workspace: wsDir,
                files: files.map((f) => ({ path: f.path, kind: f.kind, updatedAt: f.updatedAt })),
            }, null, 2), args.output);
        }
        else {
            const lines = files.map((f) => `${f.kind.padEnd(10)} ${f.path}`);
            writeOutput(lines.length > 0 ? lines.join('\n') : '(no workspace files found)', args.output);
        }
        return 0;
    }
    if (args.command === 'catalog') {
        const query = (args.positionals[0] || '').toLowerCase();
        const { datasets, metrics } = await runtime.listCatalog();
        const filteredDatasets = query
            ? datasets.filter((d) => d.id.toLowerCase().includes(query) ||
                d.title.toLowerCase().includes(query) ||
                d.adapter.toLowerCase().includes(query) ||
                d.tags.some((t) => t.toLowerCase().includes(query)))
            : datasets;
        const filteredMetrics = query
            ? metrics.filter((m) => m.name.toLowerCase().includes(query) ||
                m.description.toLowerCase().includes(query) ||
                m.tags.some((t) => t.toLowerCase().includes(query)))
            : metrics;
        if (args.format === 'json') {
            writeOutput(JSON.stringify({
                datasetCount: filteredDatasets.length,
                metricCount: filteredMetrics.length,
                datasets: filteredDatasets.map((d) => ({
                    id: d.id,
                    title: d.title,
                    adapter: d.adapter,
                    provider: d.provider,
                    tags: d.tags,
                })),
                metrics: filteredMetrics.map((m) => ({
                    name: m.name,
                    metricType: m.metricType,
                    datasource: m.datasource,
                    tags: m.tags,
                })),
            }, null, 2), args.output);
        }
        else {
            const lines = [];
            for (const d of filteredDatasets) {
                lines.push(`[${d.adapter.padEnd(10)}] ${d.id.padEnd(34)} ${d.title}`);
            }
            for (const m of filteredMetrics) {
                lines.push(`[demo      ] ${m.name.padEnd(34)} ${m.description}`);
            }
            writeOutput(lines.length > 0 ? lines.join('\n') : '(no matching datasets or metrics)', args.output);
        }
        return 0;
    }
    if (args.command === 'query') {
        const selector = args.positionals[0];
        if (!selector)
            throw new UsageError('Usage: observatory query <selector> [options]');
        const ast = { kind: 'MetricExpr', selector };
        const started = performance.now();
        const res = await runtime.executePlan({
            ast,
            start: args.start ?? 'now-6h',
            end: args.end ?? 'now',
            step: args.step,
            includeBaseline: true,
            includeDetections: true,
        });
        const durationMs = Math.round(performance.now() - started);
        const series = res.worldFrame.series ?? [];
        const sampleCount = series.reduce((acc, s) => acc + s.samples.length, 0);
        const syntheticDashboard = {
            ok: true,
            id: `query:${selector}`,
            title: `Query: ${selector}`,
            tags: res.plan.resolvedTags,
            range: { start: args.start ?? 'now-6h', end: args.end ?? 'now', step: args.step },
            durationMs,
            panelCount: 1,
            okPanelCount: 1,
            failedPanelCount: 0,
            totalDetections: res.detections.length,
            panels: [
                {
                    id: selector,
                    title: selector,
                    expressionId: selector,
                    ok: true,
                    durationMs,
                    seriesCount: series.length,
                    sampleCount,
                    series,
                    registers: res.registers,
                    baselines: res.baselines,
                    detections: res.detections,
                    diagnostics: res.plan.diagnostics,
                    loadEvents: res.loadEvents,
                },
            ],
        };
        writeOutput(formatDashboardResults([syntheticDashboard], args.format, {
            verbose: args.verbose,
            includeSeries: args.includeSeries,
        }), args.output);
        return 0;
    }
    if (args.command === 'dashboard') {
        const targets = args.positionals;
        if (!args.all && targets.length === 0) {
            throw new UsageError('Usage: observatory dashboard <id|file.yaml> ... | --all [options]');
        }
        const dashboards = args.all
            ? workspace.loadDashboards()
            : targets.map((t) => workspace.loadDashboardByIdOrPath(t));
        if (dashboards.length === 0) {
            throw new Error('No dashboards found in workspace.');
        }
        const results = [];
        for (const d of dashboards) {
            results.push(await runDashboard(d, runtime, {
                start: args.start,
                end: args.end,
                step: args.step,
            }));
        }
        writeOutput(formatDashboardResults(results, args.format, {
            verbose: args.verbose,
            includeSeries: args.includeSeries,
        }), args.output);
        return results.every((r) => r.ok) ? 0 : 1;
    }
    if (args.command === 'run' || args.command === 'eval') {
        let code;
        let sourceLabel;
        let plotPrefix = 'plot';
        if (args.command === 'eval') {
            code = args.positionals.join(' ').trim();
            if (!code)
                throw new UsageError('Usage: observatory eval <r-code> [options]');
            sourceLabel = '<eval>';
        }
        else if (args.evalCode !== undefined) {
            code = args.evalCode;
            sourceLabel = '<eval>';
        }
        else {
            const target = args.positionals[0];
            if (!target)
                throw new UsageError('Usage: observatory run <file.R | -> [options]');
            if (target === '-') {
                code = await readStdin();
                sourceLabel = '<stdin>';
            }
            else {
                const scriptPath = workspace.resolveScriptPath(target);
                code = fs.readFileSync(scriptPath, 'utf8');
                sourceLabel = path.relative(process.cwd(), scriptPath) || scriptPath;
                plotPrefix = path.basename(scriptPath, path.extname(scriptPath)).replace(/[^a-zA-Z0-9_-]/g, '_');
            }
        }
        const engine = new NodeObservatoryREngine({
            runtime,
            webrDir: args.webrDir,
            allowNetwork: !args.offline,
            defaultStart: args.start ?? 'now-5y',
            defaultEnd: args.end ?? 'now',
            quiet: args.quiet,
        });
        try {
            const result = await engine.evaluate(code, {
                source: sourceLabel,
                start: args.start,
                end: args.end,
                step: args.step,
                plotDir: args.plotDir,
                plotPrefix,
                plotFormat: args.plotFormat,
                plotWidth: args.plotWidth,
                plotHeight: args.plotHeight,
                includePlotDataUrls: args.format === 'html',
                timeoutMs: args.timeoutMs,
            });
            writeOutput(formatRScriptResult(result, args.format, {
                verbose: args.verbose,
                includeSeries: args.includeSeries,
            }), args.output);
            return result.ok ? 0 : 1;
        }
        finally {
            engine.close();
        }
    }
    throw new UsageError(`Unknown command: "${args.command}". Run "observatory --help" for usage.`);
}
main()
    .then((exitCode) => {
    process.exit(exitCode);
})
    .catch((err) => {
    const msg = err instanceof Error ? err.message : String(err);
    process.stderr.write(`[observatory] ${msg}\n`);
    process.exit(err instanceof UsageError ? 2 : 1);
});
//# sourceMappingURL=index.js.map