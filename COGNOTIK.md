# Observatory

**A statistical workbench in your web browser for exploring time series, testing claims against data, and running calibrated monitors — with no account, server, or install required.**

Observatory brings together public economic indicators, global development series, media attention signals, prediction-market odds, and operational telemetry inside a single browser-native R (`webR`) workspace. Every calculation runs locally on your machine, tracks where each number came from, and warns you when a comparison is statistically shaky.

---

## The idea in one paragraph

Most dashboards show you a chart and leave the thinking to you. Observatory treats a chart as the start of an investigation. It asks: _Is this number comparable to that one? Was it revised after the fact? Is the market more confident than the experts? Did anything change after that event, and does the change look like chance?_ Provenance travels with every value, and built-in semantic diagnostics flag common analytical traps before they mislead you.

---

## Conceptual background

Observatory began as a statistical runtime over operational telemetry (traffic, latency, error rates, and deployments), adding baselines, change-point detection, correlation, and event-relative forensics (`P(Δmetric(τ) | event)`).

Along the way it became clear that operational telemetry is just one kind of evidence about the world. The same statistical tools apply to inflation, unemployment, energy supply, conflict reporting, and the probabilities traders assign to future events:

> Grafana-based Observatory observed systems. Today's Observatory observes **claims about the world** — with operational incident forensics still built in as one world among several.

### Core principles

1. **The Internet is the database.** Observatory keeps a compact catalog of what exists and fetches observations on demand from public publishers (economic aggregators, global indicator catalogs, news/event feeds, prediction markets), while also supporting built-in offline practice worlds and your own uploaded CSV/JSON files.
2. **Everything is described by tags.** Instead of hunting for table names, you query by shared semantic tags like `#inflation`, `#energy`, `#recession`, or `#scale-up`. The tag ontology lines up disparate datasets on the same timeline.
3. **Four kinds of evidence.** Observatory distinguishes **Measurements** (observed values), **Events** (dated occurrences), **Forecasts** (projections and market odds), and **Revisions** (point-in-time updates to earlier figures) so comparisons stay honest.
4. **Statistical honesty is built in.** Semantic diagnostics warn when you average a cumulative counter without taking a `rate()`, conflate media coverage volume with real-world event counts, rely on an illiquid prediction market with wide spreads, or mix incompatible sampling frequencies.
5. **Provenance travels with every number.** Each result records its source, retrieval time, expression hash, and parameters so investigations remain reproducible and inspectable.
6. **Detection is not notification.** Monitors watch for patterns continuously while the page is open, while Alert Policies control whether anything reaches your Alert Inbox. Detections can be marked as true or false positives to track monitor precision over time.
7. **Forecasts get a report card.** Keeping forecasts alongside outcomes enables calibration scoring and disagreement tracking across markets and institutions.

---

## Exploring the interface

Observatory opens directly onto live interactive worlds rather than an empty editor:

- **Top bar**: Shows runtime status (`Browser Runtime` or local `Bridge`), WebR engine readiness, DuckDB-WASM status, online/offline connectivity, the global `time_window` selector, a ThemeCAD theme picker, the Alert Inbox badge, and the About & Diagnostics dialog.
- **Explore**: Browse and filter the dataset catalog by tag, provider, update cadence, or geography. Inspect summary statistics, run instant cross-correlations, or send a dataset directly to the R Workspace or Monitors.
- **Workspace**: A full Monaco code editor for R with `#tag` and metric autocomplete, hover documentation, inline plot rendering (`plot()`, `hist()`, `acf()`), dataframe inspection, and a live Expression Dependency DAG.
- **Dashboards**: Linked multi-panel charts with synchronized cross-chart hover and click-drag interval brushing — highlight any time window to analyze it, find correlated series, or promote it into a monitor.
- **Monitors & Alert Inbox**: Define threshold, baseline-deviation, robust z-score, trend, change-point, or composite detectors; review detection evidence; and score True/False Positives to calibrate precision.
- **Events**: Align metric behavior before and after discrete events (`#scale-up`, `#deploy`, policy announcements) to measure median impact and peak delta.
- **Settings**: Manage cached datasets, import/export shareable investigation bundles, configure custom data sources, or connect an optional local bridge.

You do not need to write R code to begin — Explore, Dashboards, and guided investigations work immediately out of the box, and the R editor is one click away when you want to go deeper.

---

## Who will find it useful

- **Curious generalists & students** learning to test quantitative claims about the economy, energy, climate, or news coverage.
- **Journalists & researchers** comparing official indicators, revisions, media attention, and prediction-market odds on a single timeline.
- **Forecasters** evaluating calibration and disagreement across markets and institutional projections.
- **Analysts & educators** needing a zero-install, reproducible R statistical environment with real datasets and built-in causal traps (such as Simpson's paradox and omitted-variable latency stories).
- **Engineers & reliability teams** practicing or running event-relative incident forensics and calibrated anomaly detection.

---

## Privacy & offline capabilities

- **100% local execution**: All R code, statistical registers, baselines, and detectors execute locally in your browser via WebR (WebAssembly). Your scripts, uploaded files, and alert feedback never leave your device.
- **Offline-ready PWA**: Install Observatory as a Progressive Web App. Once cached, the app shell, WebR runtime, built-in Incident Lab scenarios, and saved snapshots work without an internet connection. Live public API fetches are optional and degrade gracefully when offline.

---

## Links

- **Launch Observatory**: [https://rts.cognotik.com/](https://rts.cognotik.com/)
- **Interactive Demo Series**: [Watch the narrated walkthroughs](https://tools.cognotik.com/tools/RTS/demo/series/)
- **Cognotik Tools Portal**: [https://tools.cognotik.com](https://tools.cognotik.com)
- **Source Code & Documentation**: [github.com/SimiaCryptus/RTS](https://github.com/SimiaCryptus/RTS)
