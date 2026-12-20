# Observatory — Configuration & File Format Specification

This document specifies the durable YAML and R workspace file formats read and written by Observatory under `observatory/` (and portable investigation exports).

---

## 1. Format Identity

| Artifact        | Directory                 | Extension | MIME Type          | Encoding | Schema Version |
| :-------------- | :------------------------ | :-------- | :----------------- | :------- | :------------- |
| Runtime Config  | `observatory/config/`     | `.yaml`   | `application/yaml` | UTF-8    | `1.0.0`        |
| Tag Ontology    | `observatory/tags/`       | `.yaml`   | `application/yaml` | UTF-8    | `1.0.0`        |
| Dashboard Spec  | `observatory/dashboards/` | `.yaml`   | `application/yaml` | UTF-8    | `1.0.0`        |
| Analysis Script | `observatory/analysis/`   | `.R`      | `text/x-r`         | UTF-8    | `0.1.0`        |
| Monitor Script  | `observatory/monitor/`    | `.R`      | `text/x-r`         | UTF-8    | `0.1.0`        |

All YAML documents are parsed with YAML 1.2 (`yaml` v2) without custom tags or executable constructors. All workspace files are addressed internally by stable virtual URIs of the form `observatory:///<relative-path>` (e.g., `observatory:///dashboards/macro-observatory.yaml`).

---

## 2. Runtime Configuration (`observatory/config/observatory.yaml`)

Configures the default runtime mode, Grafana/gcx bridge parameters, and monitor scheduler.

### Schema

```ts
interface ObservatoryConfigYaml {
  mode: 'demo' | 'gcx'; // Default: 'demo'
  defaultDatasource: string; // Default: 'prom-prod'
  grafanaContext?: string; // Optional gcx context name (default: 'default')
  gcxBinaryPath?: string; // Optional path to gcx executable (default: 'gcx')
  schedulerEnabled?: boolean; // Enable monitor scheduler loop (default: true)
}
```

### Semantics & Validation

- `mode`: `"demo"` uses the offline synthetic telemetry generator and public catalog without requiring Grafana credentials. `"gcx"` delegates telemetry queries to the whitelisted `gcx` subprocess adapter in `@observatory/app-node`.
- `gcxBinaryPath`: Passed strictly as an executable path to `child_process.spawn` with argument arrays — never interpolated into a shell command.
- Unknown top-level keys are ignored on read for forward compatibility.

### Example

```yaml
mode: demo
defaultDatasource: prom-prod
grafanaContext: default
gcxBinaryPath: gcx
schedulerEnabled: true
```

---

## 3. Tag Ontology (`observatory/tags/*.yaml`)

Defines the semantic tag hierarchy, typed inter-tag relations, units, and metric bindings used by the query planner and TagGraph inspector.

### Schema

```ts
interface TagOntologyYaml {
  tags: Array<{
    id: string; // Required. Must begin with "#" (e.g. "#inflation")
    name: string; // Required. Human-readable display label
    description: string; // Required. Concise epistemic description
    parents: string[]; // Parent tag IDs forming a DAG (may be empty)
    roles: string[]; // Semantic roles (e.g. "domain", "macro-indicator")
    unit?: Unit; // Canonical unit (seconds, percent, usd, index, probability, ...)
    metricType?: 'counter' | 'gauge' | 'histogram' | 'summary' | 'unknown';
    metrics?: string[]; // Bound catalog metric or dataset IDs
    relations: Array<{
      kind: 'implies' | 'measures' | 'signals' | 'correlates-with' | 'part-of';
      target: string; // Target tag ID (must begin with "#")
    }>;
  }>;
}
```

### Semantics & Validation

- **Tag IDs**: Lowercase kebab-case prefixed with `#` (e.g., `#prediction-market`). Lookups are case-insensitive.
- **Acyclicity**: `parents` edges MUST form a DAG; cyclic parent chains are rejected or broken during transitive closure expansion.
- **Canonical Units**: Supported values are `seconds`, `milliseconds`, `ratio`, `percent`, `bytes`, `requests_per_second`, `count`, `cores`, `usd`, `probability`, `index`, `bps`, `tonnes`, `mwh`, `barrels`, `articles`, `tone`, and `unknown`.

### Example

```yaml
tags:
  - id: '#economy'
    name: Economy
    description: Macroeconomic indicators, labor markets, inflation, and monetary policy.
    parents: ['#measurement']
    roles: ['domain']
    metrics: ['us_cpi_all_items', 'us_unemployment_rate']
    relations:
      - kind: correlates-with
        target: '#energy'

  - id: '#inflation'
    name: Inflation
    description: Consumer and producer price indices and inflation expectations.
    parents: ['#economy']
    roles: ['macro-indicator']
    unit: index
    metrics: ['us_cpi_all_items', 'gdelt_inflation_attention']
    relations:
      - kind: signals
        target: '#rates'
```

---

## 4. Dashboard Specification (`observatory/dashboards/*.yaml`)

Defines a synchronized multi-panel dashboard backed by lazy `Expr` ASTs and optional source `.R` links.

### Schema

```ts
interface DashboardYaml {
  id: string; // Required. Unique slug (e.g. "macro-observatory")
  title: string; // Required. Dashboard title
  description?: string; // Optional summary shown in dashboard header
  tags: string[]; // Semantic tags (e.g. ["#economy", "#us"])
  defaultRange: string; // Relative or ISO start window (e.g. "now-5y", "now-6h", "all")
  panels: Array<{
    id: string; // Required. Unique panel ID within the dashboard
    title: string; // Required. Panel header title
    expressionId: string; // Logical symbol or dataset identifier
    sourceFile?: string; // Optional workspace-relative .R file (e.g. "analysis/us-economic-pulse.R")
    colSpan?: 1 | 2; // Grid column span (default: 1)
    expr: Expr; // Required. Root expression AST (see Section 5)
    visualization: {
      type:
        | 'timeseries'
        | 'distribution'
        | 'histogram'
        | 'scatter'
        | 'heatmap'
        | 'event_timeline'
        | 'correlation_matrix';
      showBaseline?: boolean; // Overlay seasonal baseline band (default: false)
      showAnomalies?: boolean; // Highlight detected anomalies (default: false)
      showEvents?: boolean; // Overlay discrete event markers (default: false)
      unit?: Unit; // Display unit
      yLabel?: string; // Y-axis label
      facetBy?: string; // Optional label key for small multiples
    };
  }>;
}
```

### Complete Annotated Example

```yaml
id: macro-observatory
title: US Macroeconomic & Energy Pulse
description: Live macroeconomic, yield curve, energy benchmark, and media attention series.
tags:
  - '#economy'
  - '#inflation'
  - '#rates'
  - '#energy'
  - '#us'
defaultRange: now-5y
panels:
  - id: panel-yield-curve
    title: US Treasury Yield Curve (Fed Funds, 2Y, 10Y)
    expressionId: us_treasury_yield_curve
    sourceFile: analysis/us-economic-pulse.R
    colSpan: 2
    expr:
      kind: MetricExpr
      selector: us_treasury_yield_curve
    visualization:
      type: timeseries
      showBaseline: false
      showAnomalies: false
      showEvents: false
      unit: percent
      yLabel: Yield (%)

  - id: panel-us-cpi
    title: US Consumer Price Index (CPI-U)
    expressionId: us_cpi_all_items
    sourceFile: analysis/us-economic-pulse.R
    colSpan: 1
    expr:
      kind: MetricExpr
      selector: us_cpi_all_items
    visualization:
      type: timeseries
      showBaseline: true
      showAnomalies: true
      showEvents: false
      unit: index
      yLabel: CPI-U Index
```

---

## 5. Expression AST (`Expr`) & Register/Monitor Schemas

Dashboard panels, monitors, and serialized registers share the canonical `Expr` discriminated union (`kind`):

| `kind`                   | Key Fields                                           | Purpose                                                          |
| :----------------------- | :--------------------------------------------------- | :--------------------------------------------------------------- |
| `MetricExpr`             | `selector`, `datasource?`, `start?`, `end?`, `step?` | Metric name, dataset ID, or `#tag` selector                      |
| `TraceExpr`              | `selector`, `datasource?`, `start?`, `end?`, `step?` | TraceQL span-metric selector                                     |
| `EventsExpr`             | `selector`, `start?`, `end?`                         | Discrete event stream (`#scale-up`, `*`)                         |
| `FilterExpr`             | `input`, `predicates: [{ field, op, value }]`        | Label or value filtering (`=`, `!=`, `=~`, `>`, `>=`, `<`, `<=`) |
| `GroupExpr`              | `input`, `by: string[]`                              | Grouping dimensions                                              |
| `WindowExpr`             | `input`, `duration`                                  | Rolling window duration (e.g., `"5m"`, `"1h"`)                   |
| `RateExpr` / `DeltaExpr` | `input`, `window`                                    | Per-second rate or window delta for counters                     |
| `AggregateExpr`          | `input`, `fn`, `params?`                             | `mean`, `sum`, `sd`, `min`, `max`, `quantile`, `count`, `slope`  |
| `AroundExpr`             | `input`, `anchor`, `before`, `after`                 | Event-relative alignment window                                  |
| `RegisterExpr`           | `input`, `windows: string[]`                         | Materialize `StatisticalRegister` summaries                      |
| `BaselineExpr`           | `input`, `seasonal?`                                 | Seasonal baseline (`none \| hourly \| daily \| weekly`)          |
| `DetectorExpr`           | `input`, `detector: DetectorSpec`                    | Attach a composable anomaly detector                             |

### Monitor & Alert Policy Schema (JSON / SQLite / Export)

```json
{
  "id": "mon_checkout_latency",
  "name": "Checkout Latency Drift",
  "cadenceSeconds": 60,
  "lookback": "now-1h",
  "enabled": true,
  "tags": ["#latency", "#checkout"],
  "expressionAst": {
    "kind": "MetricExpr",
    "selector": "http_request_duration_seconds"
  },
  "detector": {
    "kind": "baseline_deviation",
    "sigma": 3.0,
    "persistenceMinutes": 2
  },
  "alertPolicy": {
    "minSeverity": 0.6,
    "debounceMinutes": 15,
    "route": "inbox"
  }
}
```

---

## 6. Versioning, Compatibility & Security

- **Schema Version**: `SEMANTIC_SCHEMA_VERSION` (`1.0.0`) is embedded in every `Provenance` record and query cache key. Additive optional fields are backwards-compatible; breaking field changes increment the major version.
- **Safe Parsing**: YAML files are parsed strictly as plain data (no custom JS tags, no `eval`, no external `$ref` or network fetches during parse).
- **Workspace Path Containment**: Workspace loaders normalize relative paths and reject `..` traversal outside `observatory/`.
- **Size & Nesting Limits**: Expression AST pipelines are bounded in depth during planning, and uploaded CSV/JSON datasets are validated and normalized before entering the register runtime.
