# US Inflation, Monetary Policy & Treasury Yield Curve
# Compares headline vs core CPI, Federal Funds rate, Treasury yields (Fed Funds, 2Y, 10Y),
# and live prediction market expectations for FOMC cuts and CPI > 3%.
# Uses the global `time_window` variable controlled by the top-bar Window selector.

# Register metrics by URL (no-op if already registered identically; errors on conflict)
register_metric("us_cpi_all_items", "https://api.db.nomics.world/v22/series/BLS/cu/CUSR0000SA0?observations=1&format=json")
register_metric("us_cpi_core", "https://api.db.nomics.world/v22/series/BLS/cu/CUSR0000SA0L1E?observations=1&format=json")
register_metric("us_fed_funds_rate", "https://api.db.nomics.world/v22/series/FED/H15/H15.RIFSPFF_N.M?observations=1&format=json")
register_metric("us_treasury_yield_curve", "https://api.db.nomics.world/v22/series/FED/H15/H15.RIFLGFCY10_N.M?observations=1&format=json")
register_metric("polymarket_fed_rate_cut", "https://gamma-api.polymarket.com/markets?limit=25&active=true")
register_metric("kalshi_cpi_above_3", "https://api.elections.kalshi.com/trade-api/v2/markets?limit=20&status=open")

cpi <- measurements("us_cpi_all_items", start = time_window) |> collect()
core_cpi <- measurements("us_cpi_core", start = time_window) |> collect()
fed <- measurements("us_fed_funds_rate", start = time_window) |> collect()
yield_curve <- measurements("us_treasury_yield_curve", start = time_window) |> collect()

# Statistical registers & summary tables
register(cpi)
register(core_cpi)
yield_curve |> by(series_id) |> mean()

# Cross-series correlation between headline CPI, Core CPI, and Fed Funds
correlate(cpi, target = core_cpi)
correlate(cpi, target = fed)

# Detect unusual moves in headline CPI relative to its robust baseline
cpi_anomalies <- anomaly(cpi, detector = zscore(2.0) | trend(min_slope = 0))
print(cpi_anomalies)

# Live market expectations for inflation and monetary policy
fed_cut_odds <- forecasts("polymarket_fed_rate_cut", start = time_window) |> collect()
cpi_above_3_odds <- forecasts("kalshi_cpi_above_3", start = time_window) |> collect()
summary(fed_cut_odds)
summary(cpi_above_3_odds)

# Plot US Treasury Yield Curve (Fed Funds, 2Y, 10Y)
plot(yield_curve, main = "US Treasury Yield Curve (Fed Funds, 2Y, 10Y)")
