# Observatory CLI Reference

The `observatory` CLI (`@observatory/cli`, bundled to `packages/cli/dist/observatory.cjs`) is a single-file, zero-dependency Node.js (`>= 22.0.0`) runner for Observatory R scripts, dashboards, metric/dataset selectors, and workspace catalogs.

## Building & Running

```bash
# Build workspace packages and bundle the CLI
npm run build:cli

# Run via Node.js
node packages/cli/dist/observatory.cjs --help
```

## Synopsis

```text
observatory <command> [target] [options]
```

## Subcommands

| Command     | Arguments               | Description                                                                                                                                                      |
| :---------- | :---------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `run`       | `<file.R \| ->`         | Execute an Observatory R script file, `-` for `stdin`, or inline code with `-e <code>`.                                                                          |
| `eval`      | `<code>`                | Evaluate inline Observatory R code directly.                                                                                                                     |
| `dashboard` | `[id \| file.yaml] ...` | Execute one or more dashboards by ID or YAML path, or pass `--all` to run every dashboard in the workspace.                                                      |
| `query`     | `<selector>`            | Execute a metric or dataset selector and output computed registers, baselines, detections, and summaries.                                                        |
| `list`      | `[kind]`                | List workspace files. `kind` is one of `all` (default), `dashboards` (`dashboard`), `analysis` (`scripts`), `monitor` (`monitors`), `tags` (`tag`), or `config`. |
| `catalog`   | `[search]`              | List or search available datasets and demo metrics by ID, title, adapter, description, or tag.                                                                   |
| `help`      | —                       | Show CLI usage help.                                                                                                                                             |

## Options

| Flag                    | Default                                      | Description                                                                 |
| :---------------------- | :------------------------------------------- | :-------------------------------------------------------------------------- |
| `-e, --eval <code>`     | —                                            | Inline R code to execute (used with `run`).                                 |
| `-w, --workspace <dir>` | auto-detected                                | Path to the Observatory workspace directory.                                |
| `--start <range>`       | `now-6h` (`query`) / `now-5y` (`run`/`eval`) | Time window start (e.g., `now-6h`, `now-90d`, `now-5y`).                    |
| `--end <range>`         | `now`                                        | Time window end.                                                            |
| `--step <duration>`     | —                                            | Query step interval (e.g., `30s`, `5m`).                                    |
| `--offline`             | `false`                                      | Disable external network fetches (uses synthetic and local demo data only). |
| `--all`                 | `false`                                      | Run all workspace dashboards (used with `dashboard`).                       |
| `--json`                | `false`                                      | Shorthand for `--format json`.                                              |
| `-f, --format <fmt>`    | `text`                                       | Output format: `text`, `json`, `markdown`, or `html`.                       |
| `-o, --output <file>`   | `stdout`                                     | Write formatted output or report to a file instead of `stdout`.             |
| `--plot-dir <dir>`      | —                                            | Directory in which to save R plots generated during `run` / `eval`.         |
| `--plot-format <fmt>`   | `png`                                        | Plot image format: `png` or `svg`.                                          |
| `--plot-width <px>`     | `800`                                        | Plot width in pixels.                                                       |
| `--plot-height <px>`    | `440`                                        | Plot height in pixels.                                                      |
| `--include-series`      | `false`                                      | Include raw series samples and full dataframe rows in JSON output.          |
| `--webr-dir <dir>`      | auto-detected / cache                        | Path to a local webR `dist` directory.                                      |
| `--timeout <ms>`        | —                                            | Execution timeout in milliseconds for R scripts.                            |
| `-v, --verbose`         | `false`                                      | Include data-load logs, diagnostics, and timing summary.                    |
| `-q, --quiet`           | `false`                                      | Suppress progress messages on `stderr`.                                     |
| `-h, --help`            | —                                            | Print help text and exit `0`.                                               |
| `--version`             | —                                            | Print `observatory-cli <version>` and exit `0`.                             |

## Streams & Exit Codes

- **`stdout`**: Receives only the formatted command result (unless `-o, --output <file>` is given).
- **`stderr`**: Receives progress logs (suppressed by `-q, --quiet`) and error messages prefixed with `[observatory]`.

| Exit Code | Meaning                                                                                     |
| :-------: | :------------------------------------------------------------------------------------------ |
|    `0`    | Success (all scripts, queries, or dashboard panels succeeded).                              |
|    `1`    | Runtime or domain failure (R evaluation error, failed dashboard panel, or I/O error).       |
|    `2`    | CLI usage error (unknown command/flag, missing required argument, or invalid option value). |

## Examples

```bash
# Run an analysis script offline and emit JSON
observatory run observatory/analysis/incident-lab.R --offline --json

# Pipe an R script via stdin
cat analysis.R | observatory run - --offline --json

# Run an analysis script and save PNG plots + a Markdown report
observatory run observatory/analysis/incident-lab.R --offline --plot-dir ./out --format markdown -o report.md

# Evaluate inline R code
observatory eval 'mean(1:10)' --offline --json

# Execute a single dashboard as a self-contained HTML report
observatory dashboard incident-lab-forensics --offline --format html -o dashboard.html

# Execute all workspace dashboards
observatory dashboard --all --offline --json

# Query a metric/dataset selector
observatory query syn_simpsons_latency --offline --json

# List workspace dashboards and search the dataset catalog
observatory list dashboards --json
observatory catalog latency --json
```
