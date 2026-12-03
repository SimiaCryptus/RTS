# Observatory (RTS)

**A statistical workbench in your web browser for asking whether the claims we make about the world hold up against the data.**

Observatory lets you pull together public numbers (economic indicators, news attention, prediction-market odds, official forecasts) and test them against each other. You do this without installing anything, signing up for anything, or sending your questions to a server. It is meant to live at `rts.cognotik.com` and run entirely inside the page you open.

---

## The idea in one paragraph

Most dashboards show you a chart and leave the thinking to you. Observatory treats a chart as the start of an investigation. It asks: _Is this number comparable to that one? Was it revised after the fact? Is the market more confident than the experts? Did anything change after that event, and does the change look like chance?_ It keeps track of where every number came from and warns you when a comparison is statistically shaky.

---

## Brief background

Observatory began as a tool for people who watch the health of computer systems. It took the monitoring data teams already collect (traffic, delays, errors, deployments) and added proper statistics: baselines, change detection, correlation, and "what happened before and after this event?" analysis.

Along the way the project noticed that the hard part was never the particular data. Operational telemetry is just one kind of evidence about the world. The same questions apply to inflation, unemployment, energy supply, conflict reporting, and the probabilities traders assign to future events. So the project has been refocused:

> Grafana-based Observatory observed systems. This Observatory observes **claims about the world**.

Server telemetry is still supported as one "world" among several, but it is no longer the center of the tool.

---

## The theory, in plain language

### 1. The Internet is the database

Observatory does not try to copy the world's data into one giant warehouse. Organizations that already publish good data keep owning it. Observatory keeps a compact **map of what exists** (a catalog) and fetches the actual numbers on demand, keeping a local copy only when that helps.

The sources it is designed around include:

- **Economic and development statistics**: national and international institutions, gathered through public aggregators.
- **Global indicators**: population, health, energy, and climate from open research catalogs.
- **News and event signals**: how much the world's media is covering something, and in what tone.
- **Prediction markets**: the going odds that traders put on future events.
- **Practice scenarios**: built-in, offline stories that need no network at all.
- **Your own files**: spreadsheets and data files you drag in.

### 2. Everything is described by tags

Instead of asking "which table holds US inflation?", you ask for `#inflation` and `#us`. Observatory's catalog decides which source can answer. Tags such as `#recession`, `#conflict`, `#forecast`, or `#scale-up` are the shared vocabulary that lets very different datasets be lined up against each other.

### 3. Four kinds of evidence

Observatory thinks about data in four basic shapes:

- **Measurements**: a value observed for a period (for example, the unemployment rate for October).
- **Events**: something that happened at a moment (a rate decision, a product launch, a deployment).
- **Forecasts**: a claim about the future (an institution's growth projection, or a market's odds).
- **Revisions**: a number that was later changed. What people knew _at the time_ often differs from what the record says now.

Keeping these separate is what allows honest comparisons, such as how good forecasts have been, or how much a headline number was rewritten later.

### 4. Statistical honesty is built in

The tool is deliberately opinionated about ways analysis goes wrong. It will warn you, for example, when:

- you average a number that only ever counts upward (such as a running total) without looking at its rate of change;
- you treat the _amount of news coverage_ as if it were the _number of events_, or treat article tone as public mood;
- a prediction market has a wide gap between buy and sell prices, or very little trading behind it, so its "probability" is flimsy;
- you join yearly, monthly, and daily data without saying how they should be matched up;
- you compare an up-to-date, revised figure against a forecast that was made with older information.

### 5. Provenance travels with every number

Each result remembers its source, when it was retrieved, and what was done to it. If you share an investigation, someone else can see exactly how you got there.

### 6. Detecting something is not the same as telling someone

Observatory separates **monitors** (watching for a pattern) from **alerts** (deciding whether anyone should be bothered). Monitors can be scored over time as true or false positives, so you can learn whether a watch is useful before it interrupts anyone.

### 7. Forecasts get a report card

Because forecasts and their eventual outcomes are both kept, Observatory can ask whether a 70% prediction actually came true about 70% of the time. That is **calibration**. It can also compare how different markets or institutions disagree about the same question.

---

## What you see when you open it

Observatory opens on a live question rather than an empty editor:

> _Where do markets, official forecasts, measurements, and media signals currently disagree?_

The main parts of the interface are:

- **World selector**: choose a starting point.
  - _US Economic Pulse_: inflation, jobs, interest rates, and energy alongside market odds on economic outcomes.
  - _Global Country Observatory_: development and economic indicators by country, with media attention and tone.
  - _Confidence Observatory_: prediction markets, their track records, and where they disagree.
  - _Operational Incident Lab_: built-in system-failure stories that work fully offline.
  - You can also bring your own data or connect a live source.
- **Status bar**: shows which world you are in, whether the statistics engine is ready, and whether you are online or offline.
- **Explore**: search the catalog by tag, provider, how often it updates, or place. One click inspects a dataset, correlates it with another, or saves it for offline use.
- **Workspace**: a code editor for the R language, the statistician's standard tool. It has tag-aware autocomplete, hover explanations, and a map showing how your analysis steps depend on one another. Each world comes with a few guided investigations to learn from.
- **Dashboards**: linked charts that move together. Hover over one and the others follow. Drag across a stretch of time to analyze that interval, find what moves with it, or turn it into a monitor.
- **Monitors and Alert Inbox**: watches you have set up, their track record, and anything they have flagged. Because the browser is not a server, monitors run while the page is open and are labelled that way.
- **Settings**: manage saved data, import or export an investigation as a single shareable package, and optionally connect your own live systems.

You do not need to write code to start. Explore, the dashboards, and the guided examples give you something to look at and interact with straight away. The editor is there when you want to go further.

---

## Why it is interesting

- **The joins are the product.** A GDP chart is common. A view that puts official forecasts, market odds, and media attention for the same question on one timeline is not.
- **It remembers what was known when.** Seeing the original and revised versions of a figure changes how you read history.
- **It asks "how good were the predictions?"** Calibration and disagreement are first-class ideas, not afterthoughts.
- **It tells you when you are fooling yourself.** The warnings aim to teach good habits while you work.
- **It needs no account and no install.** It runs in your browser, works offline after the first visit, and keeps your work on your own machine.
- **Investigations are shareable and reproducible.** A package contains the data references, the analysis, and the narrative.
- **The built-in practice worlds are designed to teach.** They are small stories with hidden causes, for instance a system whose obvious culprit is not the real one, or a group-level improvement that hides one group getting worse.

---

## Who might find it useful

- **Curious generalists and students** who want to learn to ask quantitative questions about the news, the economy, or global trends.
- **Journalists and researchers** checking whether a claim is backed by data, how a figure was revised, or whether a market and an expert panel really disagree.
- **Forecasters and forecasting enthusiasts** who want to measure their own calibration and compare it with markets and institutions.
- **Analysts in finance, policy, and economics** who need quick exploratory comparisons across very different sources, with the sources kept visible.
- **Educators** who want a zero-setup environment for teaching statistics, time series, and critical thinking with real data.
- **Engineers and reliability teams** who want to practice or run event-relative analysis on system behavior (the original use case), including offline incident exercises.
- **Anyone who distrusts a chart** and wants to see how it was made.

---

## What it is not

- It is **not a trading tool**. Market prices are treated as confidence signals to be studied, not as advice.
- It is **not a data warehouse**. It points to sources and keeps copies only when useful.
- It is **not a source of truth**. News coverage, market odds, and official numbers are each evidence of something specific, and the tool tries to be clear about what.
- It is **not an always-on watchdog**. In the browser, monitors only run while the page is open.

---

## A note on status

Observatory is under active development. The statistical engine, the R workspace, the dashboards, the monitors, and the practice scenarios exist today. The move to a fully browser-based public edition, with live public data sources, prediction-market analysis, saved investigations, and offline use, is the direction of the current work. Some described capabilities may not yet be available in every build.
