# World 1: US Economic Pulse — Expectations vs Reality
# Joins DBnomics/BLS/Fed measurements with live prediction market confidence.

cpi <- measurements("us_cpi_all_items") |> collect()
unemp <- measurements("us_unemployment_rate") |> collect()
fed <- measurements("us_fed_funds_rate") |> collect()

summary(cpi)
summary(unemp)

# Compare Kalshi & Polymarket US recession probabilities
poly_rec <- forecasts("polymarket_us_recession") |> collect()
kalshi_rec <- forecasts("kalshi_us_recession") |> collect()

confidence_spread(kalshi_rec, poly_rec)
plot(cpi, main = "US CPI-U Index (BLS via DBnomics)")
