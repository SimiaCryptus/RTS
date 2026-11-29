# World 2: Global Country Observatory
# Compares World Bank, Our World in Data, and GDELT media attention/tone.
# Uses the global `time_window` variable controlled by the top-bar Window selector.

# Register metrics by URL (no-op if already registered identically; errors on conflict)
register_metric("wb_us_gdp_growth", "https://api.db.nomics.world/v22/series/WB/WDI/A-NY.GDP.MKTP.KD.ZG-USA?observations=1&format=json")
register_metric("owid_co2_per_capita", "https://ourworldindata.org/grapher/co-emissions-per-capita.csv")
register_metric("gdelt_inflation_attention", "https://api.gdeltproject.org/api/v2/doc/doc?query=inflation%20OR%20recession&mode=timelinevolraw&format=json&timespan=3m")

gdp_us <- measurements("wb_us_gdp_growth", start = time_window) |> collect()
co2 <- measurements("owid_co2_per_capita", start = time_window) |> collect()
attention <- measurements("gdelt_inflation_attention", start = time_window) |> collect()

# Note: GDELT coverage volume measures media publication activity,
# not true event frequency.
summary(gdp_us)
summary(attention)
plot(attention, main = "GDELT Global Media Coverage Volume (Inflation / Recession)")
