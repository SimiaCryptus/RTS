# Observatory — Model & Execution Design

This document specifies the domain model, statistical algorithms, query-planning semantics, monitoring calibration rules, and WebR execution model of **Observatory**. It is intentionally independent of UI layout and host framework details.

---

## 1. Epistemic Domain Model

Observatory treats all observational data as provenance-bearing evidence classified into four primitives:

1. **Measurement** (`#measurement`): An empirical observation over a time domain (e.g., CPI-U index, unemployment rate, service request latency).
2. **Event** (`#event`): A discrete, timestamped occurrence with optional duration, participants, epistemic status (`observed | derived | detected | expected | disconfirmed`), and probability (e.g., `#scale-up`, `#deploy`, policy decision).
3. **Forecast** (`#forecast`): A forward-looking institutional projection or market-implied probability (`#confidence`, `#prediction-market`).
4. **Revision** (`#revision`): A point-in-time vintage update recording how a previously published measurement changed after initial release.

### Core Entities & Invariants

```mermaid
erDiagram
    TAG ||--o{ TAG : "parents / relations"
    TAG ||--o{ METRIC_SERIES : "classifies"
    METRIC_SERIES ||--o{ TIME_POINT : "contains"
    METRIC_SERIES ||--|| PROVENANCE : "carries"
    WORLD_FRAME ||--o{ METRIC_SERIES : "materializes"
    WORLD_FRAME ||--|| PROVENANCE : "carries"
    STATISTICAL_REGISTER }o--|| METRIC_SERIES : "summarizes"
    MONITOR_DEFINITION ||--o{ MONITOR_RUN : "executes"
    MONITOR_RUN ||--o{ DETECTION_EVENT : "produces"
    DETECTION_EVENT ||--o{ ALERT_INBOX_ITEM : "routed by AlertPolicy"
```

- **Provenance Invariant**: Every `MetricSeries`, `WorldFrame`, `StatisticalRegister`, `BaselineResult`, and `DetectionEvent` MUST carry an immutable `Provenance` record (`id`, `source[]`, `expressionId`, `expressionVersion`, `evaluatedAt`, `runtimeVersion`, `parameters`). Derived objects inherit and extend provenance rather than discarding it.
- **Unit & Metric-Type Preservation**: Every series carries its `metricType` (`counter | gauge | histogram | summary | unknown`) and `unit` (`seconds`, `percent`, `usd`, `probability`, `articles`, etc.) through planning and materialization so semantic diagnostics can detect invalid operations.
- **Tag Ontology DAG**: Semantic tags form a directed acyclic graph via `parents` (inheritance) and typed `relations` (`implies`, `measures`, `signals`, `correlates-with`, `part-of`). Querying a parent tag (e.g., `#economy`) transitively matches all descendant tags (`#inflation`, `#unemployment`, `#rates`, `#gdp`).

---

## 2. Capability-Driven Query Planner

Analysis scripts construct lazy expression ASTs (`Expr`) rooted at a source node (`MetricExpr`, `TraceExpr`, or `EventsExpr`) followed by pipeline operators (`FilterExpr`, `GroupExpr`, `WindowExpr`, `RateExpr`, `DeltaExpr`, `AggregateExpr`, `AroundExpr`, `RegisterExpr`, `BaselineExpr`, `DetectorExpr`, `MonitorExpr`).

```mermaid
flowchart LR
    AST["Lazy R Expr AST"] --> UNWRAP["Unwrap Source + Pipeline Steps"]
    UNWRAP --> TAG["Tag Ontology Resolution\n(supports #a & #b intersections)"]
    TAG --> DIAG["Semantic Diagnostics Pass\n(counter/rate, media proxy, liquidity)"]
    DIAG --> SPLIT{"Source Capabilities\nCheck"}
    SPLIT -->|"Supported pushdown\n(filter, rate, delta, group)"| PUSH["Pushed Queries\n(PromQL / TraceQL / Adapter)"]
    SPLIT -->|"Local-only ops\n(register, baseline, detector, R stats)"| LOCAL["Local Execution Steps\n(Register Runtime + WebR)"]
    PUSH --> CACHE["Deterministic Cache Key\n(SHA-256 of AST + schema version)"]
    LOCAL --> CACHE
```

### Resolution & Pushdown Semantics

1. **Tag Intersection Expansion**: A selector beginning with `#` may combine multiple tags with `&` (e.g., `#inflation & #us`). Each term is expanded to its reflexive-transitive descendant closure $D(t)$ in the TagGraph. A catalog metric or dataset matches iff its tag set $T_m$ satisfies $\forall t_i,\; T_m \cap D(t_i) \neq \emptyset$.
2. **Capability-Gated Pushdown**: Operators are pushed down to the backend query engine (PromQL / TraceQL) only when the target source declares support for that capability (label filtering, `rate()`, `delta()`, `sum/avg by (...)`). When querying static snapshots, CSV uploads, or public REST/Parquet sources without server-side query engines, all transform steps remain in `localSteps`.
3. **Deterministic Cache Keys**: Each `QueryPlan` computes a content-addressed `cacheKey` from the canonicalized AST, resolved metric list, time domain, and `SEMANTIC_SCHEMA_VERSION`.

### Semantic Statistical Diagnostics

Before execution, the planner emits structured `SemanticDiagnostic` warnings (`info | warning | error`) when an expression violates statistical soundness:

- **Counter without rate**: Applying `mean()` or level-based aggregation directly to a `counter` metric without an intervening `rate()` or `delta()`.
- **Media proxy conflation**: Treating raw news coverage volume (`#media-attention`) as true real-world event frequency, or article polarity (`#tone`) as calibrated public sentiment.
- **Market liquidity / spread**: Highlighting prediction-market probabilities (`#prediction-market`) that require liquidity and bid-ask spread context before being interpreted as calibrated probabilities.
- **Frequency mismatch**: Flagging joins across incompatible sampling frequencies without explicit resampling or alignment.

---

## 3. Register Runtime & Statistical Algorithms

The register runtime computes compact, deterministic statistical summaries, seasonal baselines, anomaly detections, cross-correlations, and event-relative alignments directly over normalized `MetricSeries`.

### 3.1 Statistical Registers

Given a series $Y = \{(t_i, y_i)\}_{i=1}^{n}$ over a lookback window $W$:

- **Moments**: Sample mean $\bar{y}$, unbiased sample variance $s^2 = \frac{1}{n-1}\sum (y_i - \bar{y})^2$, standard deviation $s$, population skewness $\gamma_1 = m_3 / m_2^{3/2}$, excess kurtosis $\gamma_2 = m_4 / m_2^2 - 3$, and extrema $(\min, \max)$.
- **Quantile Sketch**: Linear-interpolated order statistics at $p \in \{0.05, 0.25, 0.50, 0.75, 0.90, 0.95, 0.99\}$ in $O(n \log n)$ time.
- **Dynamics**:
  - **Slope**: Ordinary Least Squares (OLS) linear trend over elapsed minutes $x_i = (t_i - t_0)/60000$.
  - **Acceleration**: Difference between second-half OLS slope and first-half OLS slope normalized by half-window duration.
  - **Volatility**: Sample standard deviation of first differences $\Delta y_i = y_i - y_{i-1}$.
  - **Autocorrelation (ACF)**: Sample autocorrelation at lags $k = 1, \dots, \min(6, \lfloor n/3 \rfloor)$:
    $$\rho_k = \frac{\sum_{i=1}^{n-k} (y_i - \bar{y})(y_{i+k} - \bar{y})}{\sum_{i=1}^{n} (y_i - \bar{y})^2}$$

### 3.2 Seasonal Baselines

Baselines estimate an expected trajectory $\hat{y}_i$ and prediction bands (90%, 95%, 99%) with configurable seasonality (`none | hourly | daily | weekly`). Residual scale $\hat{\sigma}$ is computed robustly from residuals $r_i = y_i - \hat{y}_i$, yielding per-point standardized residuals $z_i = r_i / \hat{\sigma}$ and symmetric confidence envelopes $\hat{y}_i \pm z_{\alpha/2}\hat{\sigma}$.

### 3.3 Composable Detectors

Detectors evaluate a series and emit `DetectionEvent` records with `severity ∈ [0, 1]`, `score`, and structured `EvidenceRef[]`:

| Detector Kind         | Criterion                                                                                                          |
| :-------------------- | :----------------------------------------------------------------------------------------------------------------- |
| `threshold`           | Compares $y_i$ against a static bound (`>`, `>=`, `<`, `<=`) with optional `persistenceMinutes`.                   |
| `baseline_deviation`  | Flags points where $\|z_i\| > \sigma_{\text{thresh}}$ relative to the seasonal baseline.                           |
| `robust_zscore`       | Uses median and Median Absolute Deviation (MAD): $z_i^{\text{rob}} = 0.6745 \cdot (y_i - \tilde{y}) / \text{MAD}$. |
| `quantile_exceedance` | Flags values exceeding the empirical $q$-th quantile of the series.                                                |
| `trend`               | Triggers when rolling OLS slope exceeds `minSlope` over `windowPoints`.                                            |
| `change_point`        | Detects mean/level shifts exceeding `sensitivity` between adjacent windows.                                        |
| `variance_shift`      | Triggers when the ratio of trailing-to-baseline variance exceeds `ratioThreshold`.                                 |
| `missing_telemetry`   | Triggers when consecutive timestamp gaps exceed `maxGapSeconds`.                                                   |
| `and` / `or`          | Boolean composition over child `DetectorSpec[]` preserving combined evidence.                                      |

### 3.4 Lag Correlation & Event-Relative Forensics

- **Cross-Correlation**: Evaluates Pearson $r$ across discrete time lags $\tau$ (in minutes) to identify leading/lagging indicators (`bestLagMinutes`, approximate $p$-value, and support count).
- **Event-Relative Alignment**: For an event tag $E$ (e.g., `#scale-up`), aligns all metric observations into relative time $\tau = t - t_{\text{event}} \in [-\text{before}, +\text{after}]$, aggregating point-wise median, IQR (`q25`, `q75`), `q95`, mean, `preMedian`, `postMedian`, and `peakDeltaPct`.

---

## 4. Monitoring & Calibration Model

Observatory enforces a strict separation between **detection** and **notification**:

```mermaid
stateDiagram-v2
    [*] --> Scheduled
    Scheduled --> Evaluating : cadence elapsed
    Evaluating --> OK : 0 detections
    Evaluating --> Alerting : ≥1 detections
    Evaluating --> Error : query/runtime failure
    Alerting --> PolicyCheck : check minSeverity & debounceMinutes
    PolicyCheck --> Suppressed : below severity or within debounce
    PolicyCheck --> AlertInbox : emit AlertInboxItem
    AlertInbox --> Feedback : user marks TP / FP
    Feedback --> Calibration : update precision = TP / (TP + FP)
    OK --> Scheduled
    Suppressed --> Scheduled
    Error --> Scheduled
```

- **Calibration Loop**: Every `DetectionEvent` supports human feedback (`true_positive | false_positive | unreviewed`). `MonitorSummaryStats` reports `activationRate`, `meanSeverity`, and empirical precision $\text{TP} / (\text{TP} + \text{FP})$ so noisy monitors can be tuned before enabling external notifications.
- **Browser Runtime Semantics**: In standalone browser mode, the monitor scheduler ticks only while the application tab is open; in local bridge mode (`app-node`), the scheduler runs continuously in the Node process backed by SQLite.

---

## 5. WebR Execution Model

Observatory runs a genuine R interpreter inside WebAssembly (`webr`) with zero server dependency:

```mermaid
sequenceDiagram
    participant Host as TypeScript Host (App / Embed)
    participant Planner as Query Planner & Sources
    participant WebR as WebR Worker (WASM R)
    Host->>WebR: Init (SharedArrayBuffer if crossOriginIsolated, else PostMessage)
    Host->>WebR: Load bundled `observatory` R package (S3 world_frame)
    Host->>WebR: Evaluate user R script (lazy AST capture)
    WebR-->>Host: Uncached AST requests
    Host->>Planner: Plan & fetch frames (local/cache/public API/gcx)
    Planner-->>Host: WorldFrame[] + Diagnostics
    Host->>WebR: Inject materialized frames into `.observatory_env$cache`
    Host->>WebR: Re-evaluate / complete R script + capture webr::canvas() plots
    WebR-->>Host: stdout, stderr, PNG plots, dataframes, registers
```

1. **Channel Auto-Selection**: When the page is cross-origin isolated (`COOP: same-origin`, `COEP: credentialless`), WebR uses `SharedArrayBuffer` (`SAB`) for synchronous worker communication. Inside opaque-origin sandboxed iframes (`<iframe sandbox="allow-scripts">`), WebR automatically falls back to `ChannelType.PostMessage` (`PM`) with zero storage APIs.
2. **Two-Phase Materialization**: R expressions build lazy AST descriptors; the host resolves and materializes `WorldFrame` data directly into `.observatory_env$cache` as first-class `c("world_frame", "data.frame")` S3 objects without requiring `jsonlite` or external R packages.
3. **Plot Capture**: Native R graphics (`plot()`, `hist()`, `acf()`) render to `webr::canvas()`, whose `ImageBitmap` frames are converted to PNG data URLs for display or headless CLI export.

---

## 6. Trade-Offs & Non-Goals

- **Not a Time-Series Database**: Observatory caches snapshots and recent query frames locally, but delegates long-term storage to upstream publishers and Grafana.
- **Bounded In-Memory Windows**: Browser-side register and correlation math operates in $O(n \log n)$ over windowed series (typically hundreds to tens of thousands of points) rather than distributed petabyte scans.
- **Conservative Statistical Defaults**: Robust estimators (median/MAD, empirical quantiles) are preferred over Gaussian-only assumptions where heavy tails or outliers are common in economic and operational data.
