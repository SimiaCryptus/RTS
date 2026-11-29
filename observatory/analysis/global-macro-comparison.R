# Global Macro Comparison (World Bank Multi-Country Panel)
# Compares Real GDP Growth, Consumer Inflation, and Unemployment across
# major economies (USA, CHN, DEU, JPN, GBR) for divergence and co-movement.
# Uses the global `time_window` variable controlled by the top-bar Window selector.

gdp_multi <- measurements("wb_gdp_growth_multi", start = time_window) |> collect()
inf_multi <- measurements("wb_inflation_multi", start = time_window) |> collect()
unemp_multi <- measurements("wb_unemployment_multi", start = time_window) |> collect()

# Per-country averages across the selected window
gdp_multi |> by(series_id) |> mean()
inf_multi |> by(series_id) |> mean()
unemp_multi |> by(series_id) |> mean()

# Cross-country dispersion (max - min mean across economies)
disagreement(gdp_multi)
disagreement(inf_multi)
disagreement(unemp_multi)

# Pairwise GDP growth co-movement relative to the first economy
correlate(gdp_multi)

# Plot multi-country Real GDP Growth
plot(gdp_multi, main = "World Bank Real GDP Growth (Annual %): Major Economies")
