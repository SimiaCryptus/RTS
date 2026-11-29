# World 1: US Economic Pulse — Expectations vs Reality
# Joins DBnomics/BLS/Fed measurements with live prediction market confidence.
# Uses the global `time_window` variable controlled by the top-bar Window selector.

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
