# World 1: US Economic Pulse — Expectations vs Reality
# Joins DBnomics/BLS/Fed measurements with live prediction market confidence.
# Uses the global `time_window` variable controlled by the top-bar Window selector.

# Register metrics by URL (no-op if already registered identically; errors on conflict)
register_metric("us_cpi_all_items", "https://api.db.nomics.world/v22/series/BLS/cu/CUSR0000SA0?observations=1&format=json")
register_metric("us_unemployment_rate", "https://api.db.nomics.world/v22/series/BLS/ln/LNS14000000?observations=1&format=json")
register_metric("us_fed_funds_rate", "https://api.db.nomics.world/v22/series/FED/H15/H15.RIFSPFF_N.M?observations=1&format=json")
register_metric("polymarket_us_recession", "https://gamma-api.polymarket.com/markets?limit=25&active=true")
register_metric("kalshi_us_recession", "https://api.elections.kalshi.com/trade-api/v2/markets?limit=20&status=open")

cpi <- measurements("us_cpi_all_items", start = time_window) |> collect()
unemp <- measurements("us_unemployment_rate", start = time_window) |> collect()
fed <- measurements("us_fed_funds_rate", start = time_window) |> collect()

summary(cpi)
summary(unemp)

# Compare Kalshi & Polymarket US recession probabilities
poly_rec <- forecasts("polymarket_us_recession", start = time_window) |> collect()
kalshi_rec <- forecasts("kalshi_us_recession", start = time_window) |> collect()

confidence_spread(kalshi_rec, poly_rec)
plot(cpi, main = "US CPI-U Index (BLS via DBnomics)")
