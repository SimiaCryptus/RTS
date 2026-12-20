# Observatory (RTS)

[![CI](https://github.com/SimiaCryptus/RTS/actions/workflows/ci.yml/badge.svg)](https://github.com/SimiaCryptus/RTS/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](./LICENSE)
[![Live App](https://img.shields.io/badge/Live-rts.cognotik.com-0f6b5f.svg)](https://rts.cognotik.com/)

A local-first statistical observability runtime powered by R (`webR`), DuckDB-WASM, Monaco Editor, and an optional Grafana (`gcx`) bridge. Observatory executes time-series queries, statistical registers, baselines, anomaly detectors, event-relative forensics, and calibrated monitors directly in the browser or via its standalone CLI and embeddable web component.

> **Architectural Commitment**: External sources (public data APIs, Parquet catalogs, and Grafana) are authoritative observational storage. Observatory is a local analytical runtime. R is the durable statistical language. TypeScript orchestrates planning, execution, UI, automation, and persistence.

## Documentation

- **[User Overview (`COGNOTIK.md`)](./COGNOTIK.md)** — Non-developer walkthrough rendered on [tools.cognotik.com](https://tools.cognotik.com/companion/observatory/)
- **[Model & Execution Design (`docs/model.md`)](./docs/model.md)** — Epistemic data model, query planner, register/detector math, monitoring calibration, and WebR execution semantics
- **[Configuration & File Formats (`docs/format.md`)](./docs/format.md)** — YAML schemas for dashboards, tag ontologies, runtime config, and register/monitor definitions
- **[Embedding Guide (`docs/embedding.md`)](./docs/embedding.md)** — `<observatory-r>` web component, `mountREmbed()` API, `/embed.html` iframe `postMessage` protocol, and CSP
- **[Standalone Embed Demo (`examples/embed.html`)](./examples/embed.html)** — Plain HTML/JS multi-instance embedding example

## Architecture Overview

| Package                         | Responsibility                                                                                                                                         |
| :------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@observatory/shared`           | Shared domain types (`WorldFrame`, `Expr` AST, `QueryPlan`, `StatisticalRegister`, `MonitorDefinition`, `Provenance`) and isomorphic crypto            |
| `@observatory/sources`          | Public data adapters (DBnomics, OWID Parquet, GDELT, Polymarket, Kalshi, Manifold, Yahoo Finance), synthetic Incident Lab worlds, and CSV/JSON uploads |
| `@observatory/gcx-adapter`      | Whitelisted `gcx` subprocess adapter (`child_process.spawn` argument arrays only) and offline Demo Mode telemetry generator                            |
| `@observatory/query-planner`    | Capability-driven lazy AST compiler (PromQL/TraceQL pushdown vs. local execution), `#tag` ontology resolution, and semantic diagnostics                |
| `@observatory/register-runtime` | Statistical registers (moments, quantiles, OLS slope/acceleration, ACF), seasonal baselines, detectors, lag correlations, and event-relative alignment |
| `@observatory/monitor-runtime`  | Scheduled monitor evaluation engine separating detection from alert policy routing, with True/False Positive precision tracking                        |
| `@observatory/workspace`        | Durable `observatory/` workspace loader, R expression dependency DAG builder, TagGraph index, and SQLite/browser store interfaces                      |
| `@observatory/embed`            | Zero-framework `<observatory-r>` custom element, `mountREmbed()` API, and `/embed.html` iframe `postMessage` bridge                                    |
| `@observatory/app-web`          | Browser-first React + Monaco + WebR + DuckDB-WASM PWA (`https://rts.cognotik.com/`)                                                                    |
| `@observatory/app-node`         | Optional local Node 22 runtime bridge with `node:sqlite` persistence and `gcx` integration                                                             |
| `@observatory/cli`              | Single-file CLI bundle for headless R execution, offline catalog search, and dashboard report rendering                                                |
| `r/`                            | Bundled `observatory` R package (`world_frame` / `tagged_statistic` S3 classes and pipeable analysis API)                                              |

## Quick Start

Requires **Node.js `>= 22.0.0`**.

```bash
npm install
npm run dev
```

- **Web UI (PWA)**: `http://127.0.0.1:5173`
- **Local Node Runtime API**: `http://127.0.0.1:4173`

## Build & Test

```bash
# Typecheck all TypeScript workspace packages
npm run typecheck

# Build all packages, catalog assets, and app-web PWA
npm run build

# Run unit and integration tests (app-node, embed, cli, app-web logger)
npm test
```

## Embedding & CLI Usage

### Custom Element (`<observatory-r>`)

```ts
import { defineObservatoryRElement } from '@observatory/embed';

defineObservatoryRElement();
```

```html
<observatory-r title="Normal Distribution" theme="dark" mode="auto">
  set.seed(42) x <- rnorm(400, mean = 10, sd = 2) hist(x, col = "#0f6b5f", border = "white", main =
  "Sampled Normal") summary(x)
</observatory-r>
```

See [`docs/embedding.md`](./docs/embedding.md) for `mountREmbed()`, `/embed.html` iframe integration, and CSP guidelines.

## License

Licensed under the [Apache License, Version 2.0](./LICENSE).
