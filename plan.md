# Observatory Static PWA Refactor & AWS Deployment Plan (`rts.cognotik.com`)

> **Objective:** Refactor Observatory for deployment to AWS as a useful, self-contained, statically-hosted PWA on `rts.cognotik.com` using the Terraform skeleton in `terraform/`. Users must be able to open the site in their browser with zero installation to explore, join, and statistically analyze live public datasets and curated worlds as described in `notes.md`.

---

## 1. Architectural Shift

### From Local Grafana/Node Tool → Browser-Native Public Statistical Observatory

- **Old model:** `app-web` (thin React UI) → HTTP `/api/*` → `app-node` (Node 22 HTTP server + `node:sqlite` + local filesystem + `gcx` subprocess).
- **New model:** **100% static browser PWA** served from S3 + CloudFront (`rts.cognotik.com`).
  - **Observatory owns the ontology, semantic catalog, and statistical analysis — not a mirror of the world's data.**
  - **Sources own observations:** Public APIs and remote Parquet tables (DBnomics, Our World in Data, GDELT, Kalshi, Polymarket) are queried directly on demand from the browser (with optional cached snapshots for non-CORS or rate-limited feeds).
  - **Local `app-node` / `gcx` becomes an optional companion bridge**, not a requirement.

### Four-Layer Target Architecture

```text
┌──────────────────────────────────────────────────────────────────────────┐
│ 4. Workspace / Visualization / Monitors / Composed Worlds (app-web PWA) │
│    Explore, Monaco R IDE, DAG, Dashboards, Event Forensics, Alert Inbox │
├──────────────────────────────────────────────────────────────────────────┤
│ 3. Browser Analytical & Persistence Runtime                              │
│    webR (WASM) + DuckDB-WASM (Arrow/Parquet) + OPFS/IndexedDB Store      │
│    Capability-Driven Query Planner + Register/Baseline/Monitor Engines   │
├──────────────────────────────────────────────────────────────────────────┤
│ 2. Observation Protocol & Compiled Semantic Catalog                      │
│    ObservationSource interface + #tag resolver (observatory-catalog)     │
│    WorldFrame (Measurement | Event | Forecast | Revision) + Provenance   │
├──────────────────────────────────────────────────────────────────────────┤
│ 1. Source Adapters (pluggable, capability-declared)                      │
│    DBnomics | OWID Parquet | GDELT | Kalshi | Polymarket | Synthetic     │
│    User Upload (CSV/JSON/Parquet/.odpkg) | Optional Local gcx/Grafana    │
└──────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Codebase Audit: What Already Works vs. What Must Change

A scan of `packages/` shows that the core TypeScript engine is already very close to browser-native:

| Package / File                                    | Current Node Dependencies                                       | Refactor Needed for Browser                                                                                                                                                            |
| ------------------------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@observatory/shared`                             | None                                                            | Extend types for `ObservationSource`, `SourceCapabilities`, `ForecastObservation`, `CatalogEntry`, `.odpkg` manifest, and `RuntimeMode`.                                               |
| `@observatory/query-planner`                      | `node:crypto` only                                              | Replace `node:crypto` with Web Crypto / pure-TS hash; make planner capability-driven (`SourceCapabilities`) instead of PromQL-only.                                                    |
| `@observatory/register-runtime`                   | `node:crypto` only                                              | Replace `node:crypto` with `globalThis.crypto.randomUUID()`; add forecast/calibration stats (Brier score, log score, calibration curve, confidence spread, revision error).            |
| `@observatory/monitor-runtime`                    | `node:crypto` only                                              | Replace `node:crypto`; adapt scheduler to foreground timer + opportunistic browser execution (no Node daemon assumption).                                                              |
| `@observatory/workspace` (`tags.ts`, `dag.ts`)    | None                                                            | Pure TS — bundle directly into `app-web`.                                                                                                                                              |
| `@observatory/workspace` (`store.ts`, `files.ts`) | `node:sqlite`, `node:fs`, `node:path`                           | Extract `IObservatoryStore` and `IWorkspaceFiles` interfaces; implement browser OPFS/IndexedDB + SQLite-WASM adapters while keeping Node implementations for optional local CLI/tests. |
| `@observatory/gcx-adapter` (`demo-source.ts`)     | `node:crypto` only                                              | Move/wrap as browser-safe `SyntheticObservationSource` in new `@observatory/sources` package.                                                                                          |
| `@observatory/gcx-adapter` (`gcx-source.ts`)      | `node:child_process`, `node:crypto`                             | Keep strictly optional behind Node companion bridge (`app-node`).                                                                                                                      |
| `packages/app-web/src/lib/api.ts`                 | Hardcoded `fetch('/api/...')`                                   | Replace with `ObservatoryRuntime` interface: `BrowserRuntime` (default in static PWA) and `HttpBridgeRuntime` (optional local companion).                                              |
| `packages/app-web/src/lib/webr-bridge.ts`         | Fetches `/api/r-package`; forces `PostMessage`                  | Bundle `r/R/*.R` as static asset; auto-select `SharedArrayBuffer` when `crossOriginIsolated` is true, falling back to `PostMessage`.                                                   |
| `terraform/`                                      | Placeholder `index.html`, no COOP/COEP, directory-style rewrite | Add COOP/COEP (`credentialless`), SPA fallback, cache policies per asset class, MIME types, and remove placeholder S3 objects.                                                         |

---

## 3. Phased Implementation Plan

### Phase 1: Decouple Core Runtime from Node & Introduce `ObservationSource`

**Goal:** Make all core analytical packages isomorphic (browser + Node) and introduce the capability-driven source abstraction without breaking existing tests.

1. **Browser-safe ID & Hash utilities (`packages/shared/src/crypto.ts`)**
   - Add `randomId()` using `globalThis.crypto.randomUUID()` and a synchronous deterministic hash (e.g., FNV-1a / SHA-256 hex) for cache keys and provenance IDs.
   - Replace `import crypto from 'node:crypto'` in:
     - `packages/query-planner/src/index.ts`
     - `packages/register-runtime/src/index.ts`
     - `packages/monitor-runtime/src/index.ts`
     - `packages/gcx-adapter/src/demo-source.ts`

2. **Define Observation Protocol (`packages/shared/src/protocol.ts`)**
   - Define:
     ```ts
     export interface SourceCapabilities {
       supportsPushdownRate: boolean;
       supportsPushdownFilter: boolean;
       supportsTimeRange: boolean;
       supportsEvents: boolean;
       supportsForecasts: boolean;
       supportsRevisions: boolean;
       supportsParquetRange: boolean;
       requiresProxy?: boolean;
     }

     export interface ObservationSource {
       readonly id: string;
       readonly kind:
         | 'dbnomics'
         | 'owid'
         | 'gdelt'
         | 'kalshi'
         | 'polymarket'
         | 'synthetic'
         | 'upload'
         | 'grafana'
         | 'gcx';
       capabilities(): SourceCapabilities;
       catalog(signal?: AbortSignal): Promise<CatalogDataset[]>;
       query(request: ObservationQuery, signal?: AbortSignal): Promise<SeriesFrame>;
       events?(request: EventQuery, signal?: AbortSignal): Promise<Event[]>;
       forecasts?(request: ForecastQuery, signal?: AbortSignal): Promise<ForecastObservation[]>;
     }
     ```
   - Generalize `Unit` (add `'usd'`, `'probability'`, `'index'`, `'bps'`, `'tonnes'`, `'mwh'`, `'barrels'`, `'articles'`, `'tone'`), `EntityScope` (add `country`, `region`, `sector`, `market`, `provider`), `SourceRef['kind']`, and `SemanticType` (add `'forecast'`, `'calibration'`, `'revision'`).
   - Add `ForecastObservation` (midpoint, `bid`, `ask`, `spread`, `volume`, `openInterest`, `closeTime`, `resolutionTime`, `outcome`, `rulesText`, `sourceUrl`) and `RevisionObservation` (`observedPeriod`, `vintageDate`, `previousValue`, `revisedValue`).

3. **Capability-Driven Query Planner (`packages/query-planner/src/index.ts`)**
   - Refactor `planExpression()` to accept `SourceCapabilities` and resolved `CatalogDataset[]` from the semantic tag resolver.
   - Only emit PromQL pushdown when the target source advertises PromQL/rate pushdown; otherwise plan local execution steps (filter, rate/delta, alignment, statistics in DuckDB-WASM / `webR`).
   - Add **Semantic Honesty Diagnostics** for public datasets:
     - GDELT: warn when media coverage volume is treated as event frequency, or tone as public sentiment.
     - Prediction markets: warn when spread is wide (`> 0.10`), liquidity/volume is thin, or price is stale.
     - Mixed frequencies: warn when joining annual/monthly/daily series without explicit resampling.
     - Revisions: note when comparing latest revised series against real-time forecasts.

4. **Storage & Workspace Interfaces (`packages/workspace/`)**
   - Extract `IObservatoryStore` (from `store.ts`) and `IWorkspaceFiles` (from `files.ts`) into `packages/workspace/src/interfaces.ts` with zero Node imports.
   - Keep `NodeObservatoryStore` and `NodeWorkspaceFiles` exported from a Node entrypoint (`@observatory/workspace/node`) so `app-node` and `npm test` keep passing.
   - Export `TagGraph`, `buildDependencyGraph`, and interfaces from the browser-safe default entrypoint (`@observatory/workspace`).

---

### Phase 2: Browser Runtime, Persistence & DuckDB-WASM Integration

**Goal:** Run the entire Observatory application in the browser (`vite preview`) with zero backend server.

1. **Browser Persistence (`packages/app-web/src/lib/browser-store.ts` & `browser-workspace.ts`)**
   - Implement `BrowserObservatoryStore` implementing `IObservatoryStore`:
     - Store registers, monitors, monitor runs, detections, alert inbox, provenance log, config, and query cache in **IndexedDB** (fast, works in all browsers including incognito/Safari) with optional OPFS-backed cache for large Arrow/Parquet blobs.
     - Support cache policies: `network-first`, `cache-if-useful`, `pin-if-requested` (for offline investigations).
   - Implement `BrowserWorkspaceFiles` implementing `IWorkspaceFiles`:
     - Seed with built-in starter R scripts, dashboards, and tag ontologies for each composed world.
     - Persist user edits to IndexedDB/OPFS; add Export/Import as `.odpkg` (ZIP containing `manifest.json`, `catalog.json`, `workspace/*.R`, `narrative.md`, and optional cached data) and File System Access API export where supported.

2. **In-Browser `ObservatoryRuntime` (`packages/app-web/src/lib/runtime.ts`)**
   - Refactor `packages/app-web/src/lib/api.ts` so every view calls `runtime.*` instead of hardcoded `/api/*` fetches.
   - Implement `BrowserRuntime` wiring together:
     - `SourceRegistry` (all enabled `ObservationSource` adapters)
     - `CatalogIndex` (loaded from static `/catalog/observatory-catalog.json`)
     - `TagGraph` (built from bundled ontology YAML + catalog tags)
     - `planExpression()` + `seriesFramesToWorldFrame()`
     - `@observatory/register-runtime` (registers, baselines, detectors, correlation, event-relative)
     - `@observatory/monitor-runtime` (foreground evaluation + browser Notification API when permitted)
     - `BrowserObservatoryStore` + `BrowserWorkspaceFiles`
   - Keep an optional `HttpBridgeRuntime` selectable in `SettingsView` for users who want to attach a local `app-node` + `gcx` companion or custom Grafana gateway.

3. **DuckDB-WASM Engine (`packages/app-web/src/lib/duckdb-bridge.ts`)**
   - Add `@duckdb/duckdb-wasm` (lazy-loaded on first Parquet/SQL/CSV query so initial page load stays fast).
   - Use DuckDB-WASM for:
     - Querying remote HTTP Parquet files (OWID catalog tables, remote user URLs) via HTTP range requests without downloading entire tables.
     - Querying uploaded local Parquet/CSV/NDJSON files.
     - Executing joins, resampling, and filtering before handing compact columnar frames to `webR`.

4. **Static `webR` Packaging & Dual Channel Mode (`packages/app-web/src/lib/webr-bridge.ts`)**
   - Bundle `r/R/*.R` at build time (via Vite `?raw` imports or build script emitting `public/r/observatory.R`) — eliminating `/api/r-package`.
   - Auto-detect `globalThis.crossOriginIsolated`:
     - When `true` (on `rts.cognotik.com` with COOP/COEP headers): initialize `WebR({ channelType: ChannelType.SharedArrayBuffer })` for full performance and interruption support.
     - When `false` (fallback / embedded): use `ChannelType.PostMessage`.
   - Upgrade `buildFrameInjectionR()` to handle general entity columns (`country`, `region`, `provider`, `market`, `probability`, `spread`, etc.) rather than assuming `service`/`env`/`region`.

---

### Phase 3: Public Dataset Adapters, Compiled Catalog & R Statistical Operators

**Goal:** Make _"The Internet is the database"_ real with zero-credential public sources and a compiled semantic catalog.

1. **New Package: `@observatory/sources` (`packages/sources/`)**
   Implement clean, CORS-aware `ObservationSource` adapters with provenance tracking and retry/abort handling:
   - **`DbnomicsSource`** (`https://api.db.nomics.world/v22/...`):
     - Unified access to World Bank, IMF, OECD, Eurostat, BLS, and central bank economic series.
     - Preserves provider codes, frequency, units, and observation dates.
   - **`OwidSource`** (Our World in Data Catalog / Grapher CSV & Parquet):
     - Queries OWID Parquet tables via DuckDB-WASM HTTP range requests (or Grapher JSON/CSV endpoints) for global development, demographics, energy, climate, and health indicators.
   - **`GdeltSource`** (GDELT 2.0 DOC API):
     - Keyless queries for media coverage volume timelines (`mode=timelinevolraw`), tone timelines (`mode=timelinetone`), and top article events.
     - Automatically attaches semantic honesty diagnostics (coverage ≠ frequency, tone ≠ sentiment).
   - **`PolymarketSource`** (Gamma API + CLOB/Data API):
     - Public unauthenticated market metadata, price histories, bid/ask, volume, liquidity, resolution rules, and resolved outcomes.
   - **`KalshiSource`** (Public Trade API market data endpoints):
     - Public series, events, markets, order-book midpoint/spread, volume, open interest, and settlement results.
   - **`SnapshotFallbackSource`** (Static `/snapshots/*.json` & `.parquet` on `rts.cognotik.com`):
     - **CORS & Rate-Limit Safety Net:** During Phase 3 implementation, test every upstream API directly from a browser origin (`rts.cognotik.com` / `localhost`). Any endpoint that lacks `Access-Control-Allow-Origin` headers or aggressively rate-limits browser IPs (e.g., certain Kalshi, FRED/ALFRED, or GDELT endpoints) is automatically served via **periodically refreshed static snapshots** in S3 (`/snapshots/<provider>/<id>.json` or `.parquet`), keeping the site 100% static with zero backend servers.
   - **`SyntheticWorldsSource`**:
     - Upgraded from `DemoGrafanaSource` to ship curated, offline-ready causal-structure worlds (Autoscaling Feedback Collapse, Coordinated Omission, Deploy Regression with Delayed Manifestation, Simpson's Paradox in Service Health, Canary Cohort Failure, Alert Calibration History).
   - **`UserUploadSource`**:
     - Drag-and-drop CSV, JSON, NDJSON, Parquet, or `.odpkg` files directly in the browser, with automatic schema/time-column inference and tag assignment.

2. **Compiled Semantic Catalog (`scripts/build-catalog.ts` → `public/catalog/observatory-catalog.json`)**
   - Build a reproducible script that compiles curated metadata (not bulk data) from DBnomics, OWID, GDELT themes, Polymarket/Kalshi active & resolved markets, and synthetic worlds into a compact static manifest (`~100–300 KB` gzipped):
     - Fields: `id`, `provider`, `dataset`, `series`, `title`, `description`, `tags[]`, `dimensions[]`, `unit`, `frequency`, `geography`, `timeSemantics`, `sourceUrl`, `adapter`, `updatedAt`, `snapshotUrl?`.
   - Ship a rich semantic tag ontology (`observatory/tags/world-ontology.yaml`) connecting `#inflation`, `#unemployment`, `#gdp`, `#energy`, `#oil`, `#recession`, `#confidence`, `#prediction-market`, `#geopolitics`, `#conflict`, `#media-attention`, `#forecast`, `#revision`, and `#telemetry`.
   - Enable semantic selector resolution in R: `metrics("#inflation & #us")` or `forecasts("#recession")` resolves via the compiled catalog to the appropriate adapter(s).

3. **Expand R Statistical Library (`r/R/`)**
   - Add `r/R/world_sources.R` and `r/R/forecasts.R`:
     - Constructors: `measurements(selector, ...)`, `forecasts(selector, ...)`, `revisions(selector, ...)` (alongside existing `metrics()`, `events()`, `traces()`).
     - Operators:
       - `calibrate(x, bins = 10)` — reliability diagram / calibration bias over resolved forecasts.
       - `brier_score(x)` & `log_score(x)` — proper scoring rules returning `tagged_statistic`.
       - `forecast_error(actual, forecast)` & `revision_error(initial, revised)`.
       - `confidence_spread(a, b)` & `disagreement(x)` — cross-market / market-vs-official divergence.
       - `liquidity_adjusted_probability(x)` — spread/volume-weighted confidence estimate.
   - Update `packages/app-web/src/components/MonacoREditor.tsx` autocomplete & hover tooltips to include all new R functions, catalog datasets, and world `#tags`.

---

### Phase 4: Composed Worlds, First-Impression UX & PWA Shell

**Goal:** Make `rts.cognotik.com` immediately compelling on first load—not an empty editor or Grafana form.

1. **Landing Experience & World Switcher (`packages/app-web/src/App.tsx` & `views/ExploreView.tsx`)**
   - Open on a live analytical hook:
     > _"Where do markets, official forecasts, measurements, and media signals currently disagree?"_
   - Add a **World Selector** in the top bar / sidebar with 4 curated starting worlds (plus "Upload / `.odpkg`" and "Connect Live Source"):
     1. **US Economic Pulse** — Inflation, unemployment, yield curve, energy (DBnomics/FRED/BLS/EIA) joined with Kalshi/Polymarket economic contracts & release events.
     2. **Global Country Observatory** — World Bank & IMF indicators (DBnomics), OWID Parquet tables, and GDELT media attention/tone by country.
     3. **Confidence Observatory** — Kalshi & Polymarket active/resolved markets: Brier calibration, cross-platform disagreement, liquidity-adjusted probabilities, and event-relative probability shifts.
     4. **Operational Incident Lab (Offline)** — Curated synthetic telemetry worlds (Autoscaling Feedback Collapse, Coordinated Omission, Simpson's Paradox, Alert Calibration) that run 100% offline with zero network calls.
   - Pre-populate each world with 2–3 guided R investigation scripts in `WorkspaceView`, a multi-panel dashboard in `DashboardsView`, and pre-calibrated example monitors in `MonitorsView`.

2. **UI Refinements for Static Browser Reality**
   - **Top bar:** Show active World, `webR` status (with isolation indicator: `SAB` vs `PostMessage`), DuckDB-WASM status, and Online/Offline badge.
   - **ExploreView:** Add Catalog Search (filter by `#tag`, provider, frequency, geography) + one-click "Inspect in R" / "Correlate" / "Pin Offline".
   - **MonitorsView:** Explicitly label browser monitors as _Foreground / Opportunistic_ (with optional browser notifications) and include pre-seeded historical calibration runs so `summary(monitor)` is immediately meaningful.
   - **SettingsView:** Replace Grafana-first setup with:
     - Data Sources & Cache Management (view cached/pinned datasets, clear OPFS/IndexedDB, export/import `.odpkg`).
     - Optional External Connectors (Direct CORS Prometheus/Grafana URL, Custom Gateway URL, or Local `app-node` Companion URL).

3. **PWA Configuration (`packages/app-web/`)**
   - Add `vite-plugin-pwa` (Workbox) + `public/manifest.webmanifest` + app icons (`192x192`, `512x512`, maskable SVG/PNG).
   - Service Worker caching strategy:
     - **Precache:** App shell (`index.html`, JS/CSS bundles, R package `observatory.R`, bundled synthetic worlds, icons).
     - **StaleWhileRevalidate:** `/catalog/observatory-catalog.json`, `/snapshots/*`, Google Fonts.
     - **CacheFirst (bounded):** `webR` & DuckDB WASM binaries/assets (so repeat visits start almost instantaneously and work offline).
     - **NetworkFirst:** Live public API calls (`api.db.nomics.world`, `gamma-api.polymarket.com`, etc.) with automatic fallback to cached responses when offline.

---

### Phase 5: Terraform Infrastructure, Security Headers & Deployment Pipeline

**Goal:** Harden the `terraform/` skeleton for a modern WASM/PWA static site on `rts.cognotik.com` and automate builds, deploys, and periodic catalog/snapshot refreshes.

1. **Terraform Updates (`terraform/`)**
   - **`terraform/cloudfront.tf`:**
     - **Cross-Origin Isolation + CORS Headers:** Update the viewer-response CloudFront Function (or add an `aws_cloudfront_response_headers_policy`) to set:
       - `Cross-Origin-Opener-Policy: same-origin`
       - `Cross-Origin-Embedder-Policy: credentialless` _(enables `SharedArrayBuffer` for `webR` and OPFS without breaking cross-origin fetches to public APIs or fonts)_
       - `Cross-Origin-Resource-Policy: cross-origin`
       - `Access-Control-Allow-Origin: *`
       - Standard security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`).
     - **SPA Routing (`rewrite_index`):** Update the viewer-request function so extensionless routes (that are not `/catalog/*`, `/snapshots/*`, `/assets/*`) rewrite cleanly to `/index.html`, and map 403/404 `custom_error_response` for SPA routes appropriately (while keeping real 404s for missing `/assets/*` or `/snapshots/*`).
     - **Ordered Cache Behaviors:**
       - `/assets/*`: `CachingOptimized` (1 year TTL, immutable hashed Vite assets, including `.wasm` bundles).
       - `/catalog/*` and `/snapshots/*`: short TTL (e.g., 5–15 min) + `Range` header support for Parquet range requests.
       - `/sw.js`, `/manifest.webmanifest`, `/index.html`: `CachingDisabled` or `default_ttl = 0` so PWA updates take effect promptly.
   - **`terraform/s3.tf`:**
     - Remove hardcoded `aws_s3_object.index` and `aws_s3_object.error` (otherwise subsequent `terraform apply` runs will clobber the deployed PWA `index.html`).
     - Add an `aws_s3_bucket_cors_configuration` allowing `GET`/`HEAD` with `Range` headers from `https://rts.cognotik.com` and `http://localhost:5173`.
   - **`terraform/outputs.tf`:** Keep existing outputs (`s3_bucket_name`, `cloudfront_distribution_id`, `website_url`) for the deploy script.

2. **Build, Deploy & Data Refresh Scripts (`scripts/` & `.github/workflows/`)**
   - `npm run build:catalog` (`scripts/build-catalog.ts`): Generates `packages/app-web/public/catalog/observatory-catalog.json` and any CORS-fallback snapshots into `packages/app-web/public/snapshots/`.
   - `npm run build:web`: Builds isomorphic workspace packages + `app-web` production PWA bundle (`packages/app-web/dist/`).
   - `npm run deploy` (`scripts/deploy.mjs`):
     1. Reads `s3_bucket_name` and `cloudfront_distribution_id` from `terraform output -json` (or env vars).
     2. Syncs `dist/assets/` with `Cache-Control: public, max-age=31536000, immutable` and explicit MIME types (`.wasm` → `application/wasm`, `.parquet` → `application/octet-stream`).
     3. Syncs `dist/catalog/` and `dist/snapshots/` with `Cache-Control: public, max-age=300`.
     4. Syncs `dist/index.html`, `dist/sw.js`, `dist/manifest.webmanifest` with `Cache-Control: no-cache, no-store, must-revalidate`.
     5. Creates a CloudFront invalidation for `/index.html`, `/sw.js`, `/manifest.webmanifest`, `/catalog/*`, `/snapshots/*`.
   - **Scheduled Refresh (`.github/workflows/refresh-catalog.yml`, optional):** Daily/6-hourly GitHub Actions job (using OIDC role to AWS) that runs `build:catalog` and syncs only `/catalog/` and `/snapshots/` to S3 + invalidates those paths — keeping data fresh with zero running servers.

---

## 4. Verification & Acceptance Criteria

1. **Unit & Integration Tests (`npm test`)**
   - Existing `packages/app-node/test/observatory.test.ts` continues to pass (backward compatibility for optional local mode).
   - New tests for:
     - Capability-driven query planner (PromQL pushdown vs. local execution + semantic honesty diagnostics for GDELT & low-liquidity markets).
     - New R statistical functions (`brier_score`, `calibrate`, `forecast_error`, `confidence_spread`) and register/baseline computations.
     - Catalog `#tag` resolution and source adapter normalization (mocked HTTP fixtures for DBnomics, OWID, GDELT, Kalshi, Polymarket).
     - `.odpkg` export/import round-trip.

2. **Browser / PWA Verification (`vite preview` + Live `rts.cognotik.com`)**
   - **Zero-install cold load:** Opening `https://rts.cognotik.com` in an incognito browser loads the landing world with real charts, Monaco R editor, and `webR: ready (SAB)` without any local server or credentials.
   - **Cross-origin isolation check:** `window.crossOriginIsolated === true` in DevTools while live fetches to DBnomics, OWID, Polymarket, and Google Fonts all succeed without CORS/COEP errors.
   - **R Execution & Plotting:** Running `measurements("#inflation & #us") |> collect()`, `correlate(...)`, `brier_score(...)`, and `plot(...)` executes in browser `webR` and renders both `DataframeGrid` and `webr::canvas()` PNG plots.
   - **Offline PWA check:** Toggle DevTools Network → Offline; reload `rts.cognotik.com`; app shell, Workspace, cached datasets, and Operational Incident Lab synthetic worlds continue to function.
   - **Infrastructure check:** `terraform validate` and `terraform plan` succeed cleanly in `terraform/`.

---

## 5. Key Risks & Mitigations

| Risk                                                                                                             | Mitigation                                                                                                                                                                                                                          |
| ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Upstream API CORS restrictions or rate limits** (e.g., Kalshi, FRED/ALFRED, or GDELT blocking browser origins) | Test each endpoint directly from browser during Phase 3; route any non-CORS or rate-limited feed through static `/snapshots/` refreshed by a scheduled GitHub Action into S3 — no runtime proxy server required.                    |
| **COEP breaking cross-origin fetches** (`require-corp` blocks third-party APIs lacking CORP headers)             | Use `Cross-Origin-Embedder-Policy: credentialless` (supported in Chrome/Edge/Firefox) and keep automatic `PostMessage` fallback for Safari/browsers where `crossOriginIsolated` is false.                                           |
| **Initial bundle size (`webR` + DuckDB-WASM + Monaco)**                                                          | Lazy-load DuckDB-WASM on first Parquet/upload query; load `webR` asynchronously in background while UI & charts render immediately from TS/JSON; cache WASM binaries aggressively via Service Worker + CloudFront immutable assets. |
| **Large R frame injection via stringified code** (`buildFrameInjectionR` in `webr-bridge.ts`)                    | Cap or downsample preview frames pushed into R, and migrate larger frames to `webR` binary/typed-array or virtual filesystem (`webR.FS.writeFile`) transfer rather than giant R source strings.                                     |
| **Terraform state clobbering deployed site**                                                                     | Remove `aws_s3_object.index` and `aws_s3_object.error` from `terraform/s3.tf` before first app deploy so Terraform manages infrastructure while `scripts/deploy.mjs` manages site assets.                                           |
