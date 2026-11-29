Yes. The key move is **not “port `gcx` into the browser.”** It is to stop treating `gcx` as part of Observatory’s identity.

The current architecture already places the valuable semantics elsewhere: lazy R expressions, query planning, tagged/provenanced frames, diagnostics, event-relative analysis, monitors, and the dependency graph. `gcx` is just the first transport adapter. [\[RTS/README...ryptus/RTS\]](https://github.com/SimiaCryptus/RTS/blob/main/README.md)

## **The cleaner product boundary**

> **Observatory is a static analytical PWA over typed observational datasets. Grafana is one possible live data source.**

I would split the system into four layers:

Source adapter  
	↓  
Observation protocol  
	↓  
Local analytical runtime  
	↓  
Workspace / visualization / monitors

### **1\. Source adapters**

Adapters produce a normalized stream of:

* metric series  
* events  
* trace spans  
* logs or structured records  
* catalog/schema information  
* source and transformation provenance

Potential adapters:

* bundled dataset  
* uploaded CSV, JSON, NDJSON, Parquet, or SQLite  
* pasted data  
* URL-fetched static dataset  
* Prometheus-compatible HTTP endpoint  
* Grafana HTTP API  
* OpenTelemetry export  
* optional local `gcx` bridge

`gcx` consequently becomes:

@observatory/source-gcx

not:

@observatory/runtime

### **2\. Observation protocol**

This is the strategically important extraction. Define the interface around **data meaning**, not Grafana transport:

interface ObservationSource {  
  catalog(signal?: AbortSignal): Promise\<ObservationCatalog\>;  
  query(  
	request: ObservationQuery,  
	signal?: AbortSignal  
  ): AsyncIterable\<ObservationBatch\>;  
  events?(  
	request: EventQuery,  
	signal?: AbortSignal  
  ): AsyncIterable\<EventBatch\>;  
  capabilities(): SourceCapabilities;  
}

The planner compiles an R expression against `capabilities()`:

* push down `rate()` if supported  
* push down time and label filtering  
* execute statistics locally  
* preserve the exact source query in provenance  
* warn when the source cannot preserve required semantics

That makes the planner properly **capability-driven**, rather than emitting Grafana-shaped requests with other sources pretending to be Grafana.

## **What static serving changes**

Most of the existing runtime can move cleanly into the PWA:

| Current responsibility | Static-PWA replacement |
| ----- | ----- |
| `webR` | remains browser-side |
| Monaco workspace | remains browser-side |
| planner | remains browser-side |
| `node:sqlite` | SQLite WASM over OPFS |
| durable analysis files | OPFS plus import/export or File System Access |
| provenance and runs | local SQLite |
| plotting | browser-side `webr::canvas()` |
| demo generator | browser worker or packaged dataset |
| monitor scheduler | foreground execution plus opportunistic service-worker execution |
| notifications | local notification when browser policy permits |
| `gcx` subprocess | optional external adapter |

SQLite’s official WASM distribution supports persistent databases using the browser’s Origin-Private File System, although private/incognito contexts may reduce or eliminate persistence. [\[sqlite.org\]](https://sqlite.org/wasm/doc/trunk/persistence.md)

There is one deployment wrinkle: high-performance `webR` prefers cross-origin isolation through `COOP` and `COEP` headers. Without those headers, it can use a `PostMessage` channel, but interruption and nested R REPL behavior are unsupported there. So “static” should mean **static assets on a configurable host**, not necessarily “must work optimally on bare GitHub Pages.” [\[docs.r-wasm.org\]](https://docs.r-wasm.org/webr/v0.2.2/serving.html)

The build should probably expose two modes:

portable:  
  PostMessage webR  
  deploys almost anywhere  
isolated:  
  COOP/COEP  
  SharedArrayBuffer  
  preferred performance and execution control

## **The actual hard boundary: live authenticated data**

A browser can call a source directly only when:

* the endpoint permits the PWA origin through CORS  
* authentication can safely happen in the browser  
* the endpoint is reachable from the browser  
* the source exposes the required query API  
* the user accepts credentials living in browser-managed state

Grafana exposes HTTP APIs and supports basic authentication or service-account tokens for OSS, while Grafana Cloud uses service-account tokens. That does **not** make embedding a broad service-account token in a static app desirable. [\[grafana.com\]](https://grafana.com/docs/grafana/latest/developer-resources/api-reference/http-api/), [\[github.com\]](https://github.com/grafana/grafana/blob/main/docs/sources/developer-resources/api-reference/http-api/authentication.md)

So there should be three connection modes:

### **Direct browser connection**

Good for:

* localhost Grafana configured for the PWA origin  
* explicitly CORS-enabled Prometheus-compatible endpoints  
* public datasets  
* short-lived or narrowly scoped credentials  
* same-origin deployments

### **User-supplied gateway**

A tiny reverse proxy or edge function:

Observatory PWA → user gateway → Grafana/Prometheus/Loki/Tempo

Its responsibilities are only:

* hold credentials  
* enforce an endpoint/query allowlist  
* add CORS  
* optionally normalize transport  
* stream results

No analytical state, SQLite, workspace, scheduler, or R runtime belongs there.

### **Local companion**

For environments requiring CLI auth, private networks, filesystem access, or `gcx`:

Observatory PWA → localhost bridge → gcx / Grafana / files

This preserves the current integration without making it mandatory.

## **“Interesting data” is the real product problem**

A static PWA that opens to an empty editor plus a Grafana credential form is technically elegant and experientially dead.

The demo data should not merely look realistic. It should contain **discoverable causal structure** that rewards use of Observatory’s unusual operators.

I would ship several small, curated **observation worlds**.

### **1\. Autoscaling feedback failure**

Go beyond a straightforward surge:

* demand increases  
* queue depth rises  
* autoscaler reacts too late  
* deployment creates cold starts  
* replica count rises  
* downstream connection pool saturates  
* latency temporarily becomes worse  
* retries amplify load  
* recovery appears first in queue slope, then latency

This supports:

around("\#scale-up", window \= c(-300, 900))  
correlate(rate(requests), queue\_depth)  
change\_point(latency\_p99)

The point is that the obvious narrative, “CPU caused latency,” should be incomplete.

### **2\. Coordinated omission**

Give the system:

* apparently healthy sampled latency  
* declining request completion  
* increasing client timeout events  
* missing slow observations  
* queue age revealing the actual problem

That teaches that instrumentation itself may lie.

### **3\. Deploy regression with delayed manifestation**

* deployment event  
* slow memory leak  
* GC pause growth  
* cache churn  
* eventual restart  
* transient apparent recovery

This is ideal for event-relative alignment because a normal dashboard makes the delay hard to associate with the deployment.

### **4\. Simpson’s paradox in service health**

Aggregate latency improves while one important tenant or route deteriorates sharply. `by()` reveals the reversal.

### **5\. Canary that looks globally harmless**

* 5% traffic allocation  
* concentrated failures for one client version  
* low aggregate error increase  
* trace structure identifies the branch  
* rollback event restores the affected cohort

### **6\. Alert calibration history**

Ship repeated incidents with:

* true positives  
* false positives  
* missed events  
* changed thresholds  
* deployment annotations  
* analyst labels

Then `summary(monitor)` has meaningful history immediately. The detection-versus-notification distinction becomes something users experience, not a feature claim.

## **Make datasets first-class artifacts**

I would define an **Observatory Data Package**, perhaps `.odpkg`, containing:

manifest.json  
catalog.json  
metrics.arrow  
events.ndjson  
traces.arrow  
workspace/  
  investigation.R  
  monitors.R  
narrative.md  
expected-findings.json

The manifest should include:

{  
  "schemaVersion": 1,  
  "id": "autoscaling-feedback-collapse",  
  "title": "Autoscaling Feedback Collapse",  
  "timeRange": {  
	"start": "2026-01-01T00:00:00Z",  
	"end": "2026-01-01T03:00:00Z"  
  },  
  "tags": \["checkout", "scale-up", "deploy", "incident"\],  
  "signals": \["metrics", "events", "traces"\],  
  "provenance": {  
	"kind": "synthetic",  
	"generator": "observatory-scenarios"  
  }  
}

This gives you several things at once:

* instant offline startup  
* reproducible bug reports  
* tutorial and benchmark corpora  
* shareable investigations  
* deterministic planner tests  
* community-contributed incident puzzles  
* import/export without a server  
* a stable boundary between data acquisition and analysis

And critically, a package can contain either:

1. raw observations,  
2. a deterministic generator,  
3. a source descriptor plus cached observations,  
4. or some combination.

## **The stronger reframing**

I would actually weaken the README’s current commitment that “Grafana is authoritative observational storage.”

That statement unnecessarily makes the analytical runtime subordinate to Grafana. A better commitment is:

> **Source systems remain authoritative for live observations. Observatory maintains local analytical state, reproducible derived datasets, and provenance.**

Grafana can remain the flagship connector without defining the ontology.

The product then becomes:

> **A browser-native statistical workbench for interrogating operational worlds.**

Grafana supplies one world. An `.odpkg` supplies another. A CSV supplies a crude one. An OpenTelemetry capture supplies a rich one. `gcx` is merely one door.

## **Recommended extraction order**

1. **Define `ObservationSource` and `ObservationBatch`.**  
2. Wrap existing demo mode as `SyntheticObservationSource`.  
3. Wrap `gcx` as `GcxObservationSource`.  
4. Move planner decisions behind source capabilities.  
5. Replace `node:sqlite` with a storage interface.  
6. Implement OPFS-backed browser SQLite.  
7. Add `.odpkg` import/export.  
8. Build the PWA shell and offline cache.  
9. Add direct HTTP and optional gateway adapters.  
10. Treat background monitors as an explicitly degraded browser capability, not as guaranteed daemon scheduling.

That ordering avoids a rewrite. You first reveal the architectural seam, then progressively make the Node side optional.

The central design rule is:

> **Static Observatory owns analysis. Sources own observations. Bridges own secrets.**

That division frees it from `gcx` without weakening the serious parts of the project.

Right. This changes the center of gravity much more than I initially framed it.

You’re not building an offline incident-analysis toy that *can optionally connect to Grafana*. You’re building a **public statistical observatory of the world**, hosted as static assets on AWS, where operational telemetry is merely one possible dataset family.

The relevant question becomes:

> **Which continuously updated public datasets can be legally and reliably normalized into a static analytical website?**

## **The deployment model**

The browser application itself can remain completely static:

CloudFront  
	↓  
S3  
	├── index.html / JS / CSS / webR  
	├── catalog.json  
	├── datasets/*.parquet*  
	*├── datasets/*.arrow  
	├── snapshots/*.json*  
	*└── workspaces/*.R

Data updates do not need an application server. A scheduled pipeline can periodically:

1. fetch upstream public APIs and bulk files,  
2. normalize them,  
3. preserve source metadata and retrieval timestamps,  
4. write Arrow/Parquet artifacts,  
5. update the catalog manifest,  
6. upload the new immutable snapshot to S3,  
7. invalidate or version CloudFront objects.

That pipeline can be GitHub Actions, an AWS scheduled build, or Lambda with EventBridge. The **website remains statically served** even if a scheduled machine refreshes its data.

This is preferable to making every browser independently hammer FRED, GDELT, Kalshi, and fifty government APIs. It also solves CORS inconsistency, secrets, rate limits, schema drift, reproducibility, and upstream outages.

## **The datasets that are actually available**

### **Tier 1: economic structure**

This is the easiest and strongest initial corpus.

#### **World Bank**

The World Bank Indicators API exposes nearly 16,000 time-series indicators across more than 45 databases, and does not require API authentication. It includes development, debt, poverty, human-capital, demographic, environmental, and macroeconomic series. [\[datahelpde...ldbank.org\]](https://datahelpdesk.worldbank.org/knowledgebase/articles/889392-about-the-indicators-api-documentation)

This gives Observatory:

* GDP and GDP growth  
* inflation  
* population and demographics  
* debt  
* trade  
* poverty and inequality  
* education and health  
* energy and emissions  
* country and regional comparisons

It is ideal static-site material because the data is slow-moving and highly compressible.

#### **IMF**

The IMF provides SDMX 2.1 and 3.0 APIs for datasets available through its data platform. Its simpler DataMapper API exposes indicator, country, region, analytical-group, and time-series endpoints. [\[data.imf.org\]](https://data.imf.org/en/Resource-Pages/IMF-API) [\[imf.org\]](https://www.imf.org/external/datamapper/api/)

That is particularly useful for:

* economic forecasts  
* government debt  
* fiscal balances  
* current accounts  
* inflation projections  
* exchange-rate and monetary comparisons  
* analytical country groupings

The interesting operation is not displaying another GDP chart. It is comparing:

forecast\_error(actual\_gdp, prior\_imf\_forecast)  
revision\_bias(inflation\_forecast)  
correlate(debt\_service, currency\_pressure)  
by(region) \|\> trend()

The **history of changing forecasts** is often more revealing than the latest forecast.

#### **FRED and ALFRED**

FRED exposes series observations, releases, categories, tags, updates, and vintage dates. ALFRED provides the corresponding real-time historical vintages. [\[fred.stlouisfed.org\]](https://fred.stlouisfed.org/docs/api/fred/fred/v2/index.html)

ALFRED is especially important because it enables questions ordinary dashboards erase:

* What did policymakers know at the time?  
* How much was employment later revised?  
* Did the recession signal exist before revisions?  
* Was a forecast wrong, or was the input data subsequently rewritten?  
* How large is publication and revision latency?

This maps almost perfectly onto Observatory’s provenance model.

#### **Bureau of Labor Statistics**

The BLS API provides published historical time-series data across BLS programs in JSON or Excel formats and is open for public use. That covers labor, prices, compensation, productivity, employment flows, and related economic measurements. [\[bls.gov\]](https://www.bls.gov/bls/api_features.htm)

The useful Observatory treatment is cohort and state transition analysis:

correlate(job\_openings, quits, wage\_growth)  
change\_point(labor\_force\_participation)  
by(industry) \|\> trend(employment)  
around("\#cpi-release", c(-30, 30))

#### **Energy Information Administration**

The EIA offers public energy data through an API, with free access after registration; its bulk-download facility does not require an API key. API v2 supports hierarchical discovery, facets, selectable columns, date ranges, and dataset-specific metadata. [\[eia.gov\]](https://www.eia.gov/developer/) [\[eia.gov\]](https://www.eia.gov/opendata/documentation/APIv2.1.0.pdf)

Energy is the bridge between economics and geopolitics:

* electricity demand  
* generation mix  
* oil and gas inventories  
* international energy production  
* prices  
* refinery utilization  
* regional grid behavior  
* forecasts

This is potentially one of the most structurally interesting dataset families because it connects physical constraints to market and political narratives.

---

## **Tier 2: confidence and prediction markets**

This is probably the most compelling front door.

### **Kalshi**

Kalshi documents unauthenticated public endpoints for series, events, markets, and order books, including direct JavaScript examples against its production API. Its production Trade API covers markets beyond elections, including economics, climate, technology, and entertainment. [\[docs.kalshi.com\]](https://docs.kalshi.com/getting_started/quick_start_market_data) [\[docs.kalshi.com\]](https://docs.kalshi.com/getting_started/api_environments)

You can ingest:

* bid and ask  
* last price  
* volume  
* open interest  
* market status  
* market rules  
* settlement result  
* order-book depth  
* event and series taxonomy

### **Polymarket**

Polymarket provides REST and WebSocket APIs. Public market metadata, prices, and order books are available without credentials; authenticated operations are required for private account activity and order placement. Its Data API v2 also exposes public market-state, trade, activity, holder, and open-interest data without authentication. [\[docs.polymarket.com\]](https://docs.polymarket.com/getting-started/api) [\[docs.polymarket.com\]](https://docs.polymarket.com/api-reference/data-api/overview)

For Observatory, these are **confidence sensors**, not trading widgets.

The canonical object should be:

interface ForecastObservation {  
  questionId: string;  
  source: string;  
  observedAt: Temporal.Instant;  
  probability?: number;  
  bid?: number;  
  ask?: number;  
  volume?: number;  
  openInterest?: number;  
  closeTime?: Temporal.Instant;  
  resolutionTime?: Temporal.Instant;  
  outcome?: boolean \| number \| string;  
  rulesText: string;  
  sourceUrl: string;  
}

The distinction matters because a market price is not simply “the probability.” You want to retain:

* midpoint  
* spread  
* liquidity  
* price staleness  
* volume  
* open interest  
* time to resolution  
* settlement rules  
* market-source identity

Then Observatory can support:

calibration(markets, horizon \= "30d")  
brier\_score(resolved\_markets)  
confidence\_spread(kalshi, polymarket)  
liquidity\_adjusted\_probability()  
change\_point(probability)  
around("\#news-event", c(-24, 72))

### **Metaculus**

Metaculus is less suitable as an anonymous, purely browser-side source. Current API material indicates token authentication, and access to community forecasts depends on the account’s access tier. [\[skmtc.dev\]](https://skmtc.dev/metaculus/apis/metaculus-api), [\[alphascope.app\]](https://www.alphascope.app/blog/metaculus-api)

So I would classify it as:

* valuable,  
* analytically distinct from markets,  
* but not part of the zero-credential launch corpus.

It could later feed the static snapshot pipeline under an authorized integration.

## **Tier 3: geopolitical event data**

### **Public GDELT**

The public GDELT Project provides keyless APIs and bulk data feeds. Its DOC API supports article searches, coverage-volume timelines, tone timelines, and other aggregations; its coded events and knowledge-graph files are published every 15 minutes. [\[gdeltcloud.com\]](https://gdeltcloud.com/gdelt-api)

This gives you:

* attention volume  
* geographic references  
* actors and organizations  
* themes  
* article tone  
* CAMEO-coded events  
* source-country distributions  
* narrative acceleration

That makes GDELT a good source for **observed media and event signals**, but not automatically ground truth. Coverage volume measures publication activity. Tone measures encoded language. Neither should silently become “geopolitical severity.”

The semantic diagnostics become valuable here:

Warning: media coverage volume is being used as an event-frequency measure.  
Warning: tone is a property of observed reporting, not necessarily public  
sentiment or actor intent.  
Warning: missing coverage is not evidence that no event occurred.

That is exactly the kind of nontrivial statistical honesty that could distinguish Observatory from dashboards.

### **ACLED**

ACLED provides event-data downloads, curated files, an export tool, and an API. Its API supports filtering by date, geography, actor, event type, civilian targeting, source, fatalities, and other fields. [\[acleddata.com\]](https://acleddata.com/conflict-data/download-data) [\[acleddata.com\]](https://acleddata.com/api-documentation/acled-endpoint)

However, API access requires a myACLED account and authenticated access. Therefore it belongs in the **scheduled authorized-ingestion tier**, subject to its licensing and redistribution terms, rather than as an anonymous browser data source. [\[acleddata.com\]](https://acleddata.com/api-documentation/getting-started)

## **The product is the joins**

None of these sources individually creates a new product. The interesting thing is the common temporal-semantic layer:

Government measurements  
	\+  
Government/institutional forecasts  
	\+  
Market-implied confidence  
	\+  
Media attention and tone  
	\+  
Coded geopolitical events  
	\+  
Energy and physical-system measurements

That permits questions like:

### **Expectations versus reality**

market\_probability("\#us-recession") \|\>  
  correlate(yield\_curve, unemployment, job\_openings)

### **Attention versus material impact**

by(country) \|\>  
  correlate(media\_attention, conflict\_events, oil\_price, trade\_volume)

### **Forecast revision behavior**

around("\#imf-release", c(-365, 365)) \|\>  
  compare(actual, forecast, prior\_forecast)

### **Market disagreement**

join\_forecasts("same-resolution-question") \|\>  
  confidence\_spread() \|\>  
  where(spread \> 0.15)

### **Geopolitical transmission**

around("\#shipping-disruption", c(-30, 90)) \|\>  
  correlate(  
	media\_volume,  
	prediction\_market\_probability,  
	oil\_price,  
	freight\_cost,  
	inflation\_expectations  
  )

### **Calibration by domain**

resolved\_markets() \|\>  
  by(source, topic, horizon, liquidity\_bucket) \|\>  
  summarize(  
	brier \= brier\_score(),  
	bias \= calibration\_bias()  
  )

That gets you beyond either “economic dashboard” or “prediction-market aggregator.”

## **A better data ontology**

The original Observatory ontology of metrics, traces, and events is too operations-specific. I would generalize it into four primitives:

type Observation \=  
  \| Measurement  
  \| Event  
  \| Forecast  
  \| Revision;

### **Measurement**

{  
  variable: "unemployment\_rate",  
  value: 4.2,  
  unit: "percent",  
  observedPeriod: "2026-10",  
  publishedAt: "...",  
  geography: "USA",  
  source: "BLS"  
}

### **Event**

{  
  kind: "central\_bank\_rate\_decision",  
  occurredAt: "...",  
  geography: "USA",  
  actors: \["Federal Reserve"\],  
  attributes: { changeBasisPoints: \-25 }  
}

### **Forecast**

{  
  target: "US\_GDP\_GROWTH\_2027",  
  value: 1.8,  
  unit: "percent",  
  forecastAt: "...",  
  targetPeriod: "2027",  
  source: "IMF"  
}

### **Revision**

{  
  targetObservation: "...",  
  previousValue: 142000,  
  revisedValue: 98000,  
  publishedAt: "...",  
  source: "BLS"  
}

This gives R expressions an actual world model:

measurements("\#inflation")  
events("\#rate-decision")  
forecasts("\#gdp")  
revisions("\#employment")

`around()` remains valid. `baseline()`, `change_point()`, `trend()`, `correlate()`, and `anomaly()` become more broadly useful. But prediction data adds new durable operators:

calibrate()  
resolve()  
brier\_score()  
log\_score()  
forecast\_error()  
revision\_error()  
confidence()  
disagreement()

## **What I would ship first**

Not hundreds of disconnected datasets. Ship three composed worlds.

### **1\. US economic pulse**

* FRED/ALFRED  
* BLS  
* EIA  
* Kalshi economic markets  
* Polymarket economic markets  
* economic release events

### **2\. Global country observatory**

* World Bank  
* IMF  
* energy indicators  
* public GDELT events and attention  
* country-level forecasts  
* standardized geography and currency semantics

### **3\. Confidence observatory**

* Kalshi  
* Polymarket  
* resolved-market history  
* calibration  
* disagreement  
* liquidity  
* event-relative probability movement  
* later, authorized Metaculus integration

The homepage should open on a live analytical question, not an empty IDE:

> **Where do markets, official forecasts, measurements, and media signals currently disagree?**

That is the hook.

## **Revised identity**

I would rename or at least rewrite the architectural commitment:

> **Observatory is a browser-native statistical runtime over public measurements, events, forecasts, revisions, and confidence markets. Sources remain authoritative for raw observations; Observatory maintains normalized snapshots, analytical provenance, and reproducible investigations.**

And the sharp version is:

> **Grafana Observatory observed systems. This Observatory observes claims about the world.**

`gcx` is no longer something the project needs to be “freed from.” It becomes a legacy source adapter in a much larger observational algebra.

Right. This changes the center of gravity much more than I initially framed it.

You’re not building an offline incident-analysis toy that *can optionally connect to Grafana*. You’re building a **public statistical observatory of the world**, hosted as static assets on AWS, where operational telemetry is merely one possible dataset family.

The relevant question becomes:

> **Which continuously updated public datasets can be legally and reliably normalized into a static analytical website?**

## **The deployment model**

The browser application itself can remain completely static:

CloudFront  
	↓  
S3  
	├── index.html / JS / CSS / webR  
	├── catalog.json  
	├── datasets/*.parquet*  
	*├── datasets/*.arrow  
	├── snapshots/*.json*  
	*└── workspaces/*.R

Data updates do not need an application server. A scheduled pipeline can periodically:

1. fetch upstream public APIs and bulk files,  
2. normalize them,  
3. preserve source metadata and retrieval timestamps,  
4. write Arrow/Parquet artifacts,  
5. update the catalog manifest,  
6. upload the new immutable snapshot to S3,  
7. invalidate or version CloudFront objects.

That pipeline can be GitHub Actions, an AWS scheduled build, or Lambda with EventBridge. The **website remains statically served** even if a scheduled machine refreshes its data.

This is preferable to making every browser independently hammer FRED, GDELT, Kalshi, and fifty government APIs. It also solves CORS inconsistency, secrets, rate limits, schema drift, reproducibility, and upstream outages.

## **The datasets that are actually available**

### **Tier 1: economic structure**

This is the easiest and strongest initial corpus.

#### **World Bank**

The World Bank Indicators API exposes nearly 16,000 time-series indicators across more than 45 databases, and does not require API authentication. It includes development, debt, poverty, human-capital, demographic, environmental, and macroeconomic series. [\[datahelpde...ldbank.org\]](https://datahelpdesk.worldbank.org/knowledgebase/articles/889392-about-the-indicators-api-documentation)

This gives Observatory:

* GDP and GDP growth  
* inflation  
* population and demographics  
* debt  
* trade  
* poverty and inequality  
* education and health  
* energy and emissions  
* country and regional comparisons

It is ideal static-site material because the data is slow-moving and highly compressible.

#### **IMF**

The IMF provides SDMX 2.1 and 3.0 APIs for datasets available through its data platform. Its simpler DataMapper API exposes indicator, country, region, analytical-group, and time-series endpoints. [\[data.imf.org\]](https://data.imf.org/en/Resource-Pages/IMF-API) [\[imf.org\]](https://www.imf.org/external/datamapper/api/)

That is particularly useful for:

* economic forecasts  
* government debt  
* fiscal balances  
* current accounts  
* inflation projections  
* exchange-rate and monetary comparisons  
* analytical country groupings

The interesting operation is not displaying another GDP chart. It is comparing:

forecast\_error(actual\_gdp, prior\_imf\_forecast)  
revision\_bias(inflation\_forecast)  
correlate(debt\_service, currency\_pressure)  
by(region) \|\> trend()

The **history of changing forecasts** is often more revealing than the latest forecast.

#### **FRED and ALFRED**

FRED exposes series observations, releases, categories, tags, updates, and vintage dates. ALFRED provides the corresponding real-time historical vintages. [\[fred.stlouisfed.org\]](https://fred.stlouisfed.org/docs/api/fred/fred/v2/index.html)

ALFRED is especially important because it enables questions ordinary dashboards erase:

* What did policymakers know at the time?  
* How much was employment later revised?  
* Did the recession signal exist before revisions?  
* Was a forecast wrong, or was the input data subsequently rewritten?  
* How large is publication and revision latency?

This maps almost perfectly onto Observatory’s provenance model.

#### **Bureau of Labor Statistics**

The BLS API provides published historical time-series data across BLS programs in JSON or Excel formats and is open for public use. That covers labor, prices, compensation, productivity, employment flows, and related economic measurements. [\[bls.gov\]](https://www.bls.gov/bls/api_features.htm)

The useful Observatory treatment is cohort and state transition analysis:

correlate(job\_openings, quits, wage\_growth)  
change\_point(labor\_force\_participation)  
by(industry) \|\> trend(employment)  
around("\#cpi-release", c(-30, 30))

#### **Energy Information Administration**

The EIA offers public energy data through an API, with free access after registration; its bulk-download facility does not require an API key. API v2 supports hierarchical discovery, facets, selectable columns, date ranges, and dataset-specific metadata. [\[eia.gov\]](https://www.eia.gov/developer/) [\[eia.gov\]](https://www.eia.gov/opendata/documentation/APIv2.1.0.pdf)

Energy is the bridge between economics and geopolitics:

* electricity demand  
* generation mix  
* oil and gas inventories  
* international energy production  
* prices  
* refinery utilization  
* regional grid behavior  
* forecasts

This is potentially one of the most structurally interesting dataset families because it connects physical constraints to market and political narratives.

---

## **Tier 2: confidence and prediction markets**

This is probably the most compelling front door.

### **Kalshi**

Kalshi documents unauthenticated public endpoints for series, events, markets, and order books, including direct JavaScript examples against its production API. Its production Trade API covers markets beyond elections, including economics, climate, technology, and entertainment. [\[docs.kalshi.com\]](https://docs.kalshi.com/getting_started/quick_start_market_data) [\[docs.kalshi.com\]](https://docs.kalshi.com/getting_started/api_environments)

You can ingest:

* bid and ask  
* last price  
* volume  
* open interest  
* market status  
* market rules  
* settlement result  
* order-book depth  
* event and series taxonomy

### **Polymarket**

Polymarket provides REST and WebSocket APIs. Public market metadata, prices, and order books are available without credentials; authenticated operations are required for private account activity and order placement. Its Data API v2 also exposes public market-state, trade, activity, holder, and open-interest data without authentication. [\[docs.polymarket.com\]](https://docs.polymarket.com/getting-started/api) [\[docs.polymarket.com\]](https://docs.polymarket.com/api-reference/data-api/overview)

For Observatory, these are **confidence sensors**, not trading widgets.

The canonical object should be:

interface ForecastObservation {  
  questionId: string;  
  source: string;  
  observedAt: Temporal.Instant;  
  probability?: number;  
  bid?: number;  
  ask?: number;  
  volume?: number;  
  openInterest?: number;  
  closeTime?: Temporal.Instant;  
  resolutionTime?: Temporal.Instant;  
  outcome?: boolean \| number \| string;  
  rulesText: string;  
  sourceUrl: string;  
}

The distinction matters because a market price is not simply “the probability.” You want to retain:

* midpoint  
* spread  
* liquidity  
* price staleness  
* volume  
* open interest  
* time to resolution  
* settlement rules  
* market-source identity

Then Observatory can support:

calibration(markets, horizon \= "30d")  
brier\_score(resolved\_markets)  
confidence\_spread(kalshi, polymarket)  
liquidity\_adjusted\_probability()  
change\_point(probability)  
around("\#news-event", c(-24, 72))

### **Metaculus**

Metaculus is less suitable as an anonymous, purely browser-side source. Current API material indicates token authentication, and access to community forecasts depends on the account’s access tier. [\[skmtc.dev\]](https://skmtc.dev/metaculus/apis/metaculus-api), [\[alphascope.app\]](https://www.alphascope.app/blog/metaculus-api)

So I would classify it as:

* valuable,  
* analytically distinct from markets,  
* but not part of the zero-credential launch corpus.

It could later feed the static snapshot pipeline under an authorized integration.

## **Tier 3: geopolitical event data**

### **Public GDELT**

The public GDELT Project provides keyless APIs and bulk data feeds. Its DOC API supports article searches, coverage-volume timelines, tone timelines, and other aggregations; its coded events and knowledge-graph files are published every 15 minutes. [\[gdeltcloud.com\]](https://gdeltcloud.com/gdelt-api)

This gives you:

* attention volume  
* geographic references  
* actors and organizations  
* themes  
* article tone  
* CAMEO-coded events  
* source-country distributions  
* narrative acceleration

That makes GDELT a good source for **observed media and event signals**, but not automatically ground truth. Coverage volume measures publication activity. Tone measures encoded language. Neither should silently become “geopolitical severity.”

The semantic diagnostics become valuable here:

Warning: media coverage volume is being used as an event-frequency measure.  
Warning: tone is a property of observed reporting, not necessarily public  
sentiment or actor intent.  
Warning: missing coverage is not evidence that no event occurred.

That is exactly the kind of nontrivial statistical honesty that could distinguish Observatory from dashboards.

### **ACLED**

ACLED provides event-data downloads, curated files, an export tool, and an API. Its API supports filtering by date, geography, actor, event type, civilian targeting, source, fatalities, and other fields. [\[acleddata.com\]](https://acleddata.com/conflict-data/download-data) [\[acleddata.com\]](https://acleddata.com/api-documentation/acled-endpoint)

However, API access requires a myACLED account and authenticated access. Therefore it belongs in the **scheduled authorized-ingestion tier**, subject to its licensing and redistribution terms, rather than as an anonymous browser data source. [\[acleddata.com\]](https://acleddata.com/api-documentation/getting-started)

## **The product is the joins**

None of these sources individually creates a new product. The interesting thing is the common temporal-semantic layer:

Government measurements  
	\+  
Government/institutional forecasts  
	\+  
Market-implied confidence  
	\+  
Media attention and tone  
	\+  
Coded geopolitical events  
	\+  
Energy and physical-system measurements

That permits questions like:

### **Expectations versus reality**

market\_probability("\#us-recession") \|\>  
  correlate(yield\_curve, unemployment, job\_openings)

### **Attention versus material impact**

by(country) \|\>  
  correlate(media\_attention, conflict\_events, oil\_price, trade\_volume)

### **Forecast revision behavior**

around("\#imf-release", c(-365, 365)) \|\>  
  compare(actual, forecast, prior\_forecast)

### **Market disagreement**

join\_forecasts("same-resolution-question") \|\>  
  confidence\_spread() \|\>  
  where(spread \> 0.15)

### **Geopolitical transmission**

around("\#shipping-disruption", c(-30, 90)) \|\>  
  correlate(  
	media\_volume,  
	prediction\_market\_probability,  
	oil\_price,  
	freight\_cost,  
	inflation\_expectations  
  )

### **Calibration by domain**

resolved\_markets() \|\>  
  by(source, topic, horizon, liquidity\_bucket) \|\>  
  summarize(  
	brier \= brier\_score(),  
	bias \= calibration\_bias()  
  )

That gets you beyond either “economic dashboard” or “prediction-market aggregator.”

## **A better data ontology**

The original Observatory ontology of metrics, traces, and events is too operations-specific. I would generalize it into four primitives:

type Observation \=  
  \| Measurement  
  \| Event  
  \| Forecast  
  \| Revision;

### **Measurement**

{  
  variable: "unemployment\_rate",  
  value: 4.2,  
  unit: "percent",  
  observedPeriod: "2026-10",  
  publishedAt: "...",  
  geography: "USA",  
  source: "BLS"  
}

### **Event**

{  
  kind: "central\_bank\_rate\_decision",  
  occurredAt: "...",  
  geography: "USA",  
  actors: \["Federal Reserve"\],  
  attributes: { changeBasisPoints: \-25 }  
}

### **Forecast**

{  
  target: "US\_GDP\_GROWTH\_2027",  
  value: 1.8,  
  unit: "percent",  
  forecastAt: "...",  
  targetPeriod: "2027",  
  source: "IMF"  
}

### **Revision**

{  
  targetObservation: "...",  
  previousValue: 142000,  
  revisedValue: 98000,  
  publishedAt: "...",  
  source: "BLS"  
}

This gives R expressions an actual world model:

measurements("\#inflation")  
events("\#rate-decision")  
forecasts("\#gdp")  
revisions("\#employment")

`around()` remains valid. `baseline()`, `change_point()`, `trend()`, `correlate()`, and `anomaly()` become more broadly useful. But prediction data adds new durable operators:

calibrate()  
resolve()  
brier\_score()  
log\_score()  
forecast\_error()  
revision\_error()  
confidence()  
disagreement()

## **What I would ship first**

Not hundreds of disconnected datasets. Ship three composed worlds.

### **1\. US economic pulse**

* FRED/ALFRED  
* BLS  
* EIA  
* Kalshi economic markets  
* Polymarket economic markets  
* economic release events

### **2\. Global country observatory**

* World Bank  
* IMF  
* energy indicators  
* public GDELT events and attention  
* country-level forecasts  
* standardized geography and currency semantics

### **3\. Confidence observatory**

* Kalshi  
* Polymarket  
* resolved-market history  
* calibration  
* disagreement  
* liquidity  
* event-relative probability movement  
* later, authorized Metaculus integration

The homepage should open on a live analytical question, not an empty IDE:

> **Where do markets, official forecasts, measurements, and media signals currently disagree?**

That is the hook.

## **Revised identity**

I would rename or at least rewrite the architectural commitment:

> **Observatory is a browser-native statistical runtime over public measurements, events, forecasts, revisions, and confidence markets. Sources remain authoritative for raw observations; Observatory maintains normalized snapshots, analytical provenance, and reproducible investigations.**

And the sharp version is:

> **Grafana Observatory observed systems. This Observatory observes claims about the world.**

`gcx` is no longer something the project needs to be “freed from.” It becomes a legacy source adapter in a much larger observational algebra.

Yeah. I think **mirroring should be an optimization, not the architecture**.

There is already quite a lot of what we want, and two existing projects are especially close to the missing “world data layer.”

### **DBnomics is basically the economic backend we shouldn't build**

DBnomics explicitly exists as a unified access point for public economic data. It aggregates millions of series from national/international institutions, preserves provider series/codes and revisions, exposes a unified Web API, and continuously updates from upstream providers. [\[db.nomics.world\]](https://db.nomics.world/), [\[docs.db.nomics.world\]](https://docs.db.nomics.world/)

So rather than:

World Bank ─┐  
IMF    	─┤  
OECD   	─┼─\> our ETL ─\> our S3 data lake  
Eurostat   ─┤  
...

I'd initially make Observatory understand:

DBnomics  
OWID  
GDELT  
prediction-market APIs  
specialized sources  
   	↓  
ObservationSource  
   	↓  
webR

That's dramatically less project.

### **OWID is even more interesting technically**

Our World in Data now exposes its public catalog, and its catalog tables are actually published as **Parquet**. Their documentation specifically says the catalog is available in Feather and Parquet and can be queried with tools such as DuckDB. [\[docs.owid.io\]](https://docs.owid.io/projects/etl/api/catalog-api/)

That's extremely compatible with where you're going.

You can have:

metrics("\#population")  
  \|\> where(country \== "Ukraine")  
  \|\> since("1990")

resolve to an OWID catalog table without Observatory owning the dataset at all.

And OWID isn't just macroeconomics. Its catalog is covering these “world model” sorts of datasets assembled from UN, World Bank, WHO, researchers, etc. Their newer download/API work is explicitly intended to make those collated datasets reusable. [\[ourworldindata.org\]](https://ourworldindata.org/easier-to-reuse-our-data)

## **And this makes DuckDB-WASM awfully tempting**

I'd reconsider whether SQLite is even the right analytical substrate.

DuckDB can directly query remote HTTP Parquet, and for Parquet specifically it can use HTTP range requests to retrieve only required pieces rather than downloading an entire file. DuckDB-WASM runs queries in-browser and returns Arrow results. [\[duckdb.org\]](https://duckdb.org/docs/2.0/core_extensions/httpfs/https) [\[duckdb.org\]](https://duckdb.org/docs/2.0/clients/wasm/query)

Thus:

         	┌─ DBnomics JSON  
         	├─ GDELT JSON  
R expression ├─ OWID Parquet  
         	├─ Kalshi JSON  
         	└─ Polymarket JSON  
                	↓  
           	browser  
        	DuckDB / Arrow  
                	↓  
             	webR

Now the static AWS site really is static.

CloudFront is mostly serving:

JS  
WASM  
R packages  
workspace  
catalog metadata

**The Internet is the database.**

That's much more interesting to me than operating our own duplicate database.

---

## **There's also a surprising GDELT development**

The current GDELT ecosystem is considerably closer to your intended product than “raw geopolitical event feed.”

GDELT Cloud's current catalog includes events/news, SEC filings, infrastructure/maritime, economics/country-risk, government/public records and other datasets. Its published coverage page explicitly describes linked FRED/ALFRED observations, World Bank and official indicators, physical facilities, sanctions/public records, and other connected datasets. [\[gdeltcloud.com\]](https://gdeltcloud.com/data), [\[gdeltcloud.com\]](https://gdeltcloud.com/data/api)

So there are arguably **three useful federation layers already**:

**DBnomics** → economic time series

**Our World in Data** → curated world/statistical datasets

**GDELT** → events, geopolitical/news/entity/public-record space

Then confidence markets are the unusual fourth axis Observatory brings in.

---

# **I think the abstraction becomes even simpler**

Don't invent `Measurement | Forecast | Revision | Event` as storage types yet.

I'd make **remote datasets first-class resources**:

Dataset  
 ├─ identity  
 ├─ schema  
 ├─ tags  
 ├─ provenance  
 ├─ temporal semantics  
 ├─ geography semantics  
 └─ access strategy

For example:

\#us  
\#economy  
\#inflation  
\#monthly  
provider: DBnomics  
series: ...  
unit: percent  
time: observation-period

versus

\#ukraine  
\#conflict  
\#event  
provider: GDELT  
dataset: events  
time: event-time

versus

\#recession  
\#forecast  
\#confidence  
provider: Kalshi  
time: market-observation-time  
resolution-time: ...

The **tags become the federation mechanism.**

Then this gets really close to your original vision:

metrics(\#inflation & \#us)

isn't asking:

> “What table contains US inflation?”

It's asking the Observatory catalog:

> “Resolve this semantic selector into compatible observations.”

That resolver might return DBnomics today and FRED tomorrow.

---

## **Local caching then falls naturally out of usage**

This is the key inversion I think you were pointing at.

Don't build:

> ingest → mirror world → expose data → analyze

Build:

> discover → fetch → analyze → **optionally retain**

So:

           	remote source  
                	│  
                	▼  
          	source adapter  
                	│  
                	▼  
          	Arrow/frame  
           	╱     	╲  
          	▼       	▼  
        	webR  	local cache  
                     	│  
                  	optional

Cache policy could simply be:

network-first  
cache-if-useful  
pin-if-requested

Plus the PWA can naturally retain already-used material for offline/repeat investigations.

And later, **CloudFront/S3 can cache popular immutable data** without Observatory semantically owning it.

That's substantially cleaner.

---

## **The thing we *do* need to compile**

Not the **data**.

The **catalog**.

That's small enough to ship with the static application:

observatory-catalog.parquet

containing approximately:

provider  
dataset  
series  
title  
description  
tags\[\]  
dimensions\[\]  
unit  
frequency  
geography  
time\_semantics  
source\_url  
adapter  
updated

You compile metadata from DBnomics \+ OWID \+ GDELT \+ market catalogs periodically.

Then Observatory starts instantly with a searchable semantic map of what exists, while actual observations remain upstream.

That distinction feels important:

> **Compile knowledge of the world's datasets, not a copy of the world's datasets.**

And DBnomics is strong evidence for why. It already performs daily provider ingestion, normalization, and revision archiving. Reimplementing all of that inside Observatory mostly creates another data-maintenance project. [\[docs.db.nomics.world\]](https://docs.db.nomics.world/)

So I'd make the architecture:

         	COMPILED CATALOG  
                	│  
          	\#tag resolver  
                	│  
    	┌───────────┼───────────┐  
    	▼       	▼       	▼  
	DBnomics   	OWID   	GDELT  	...  
    	│       	│       	│  
    	└───────────┼───────────┘  
                	▼  
         	Arrow / DuckDB  
                	▼  
              	webR  
                	▼  
          	Observatory  
                	│  
                	▼  
         	optional cache

**Observatory owns the ontology and the analysis, not the observations.**

That, I think, is the much sharper separation.

