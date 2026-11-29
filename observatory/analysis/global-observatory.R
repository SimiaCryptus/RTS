# World 2: Global Country Observatory
# Compares World Bank, Our World in Data, and GDELT media attention/tone.
# Uses the global `time_window` variable controlled by the top-bar Window selector.

gdp_us <- measurements("wb_us_gdp_growth", start = time_window) |> collect()
co2 <- measurements("owid_co2_per_capita", start = time_window) |> collect()
attention <- measurements("gdelt_inflation_attention", start = time_window) |> collect()

# Note: GDELT coverage volume measures media publication activity,
# not true event frequency.
summary(gdp_us)
summary(attention)
plot(attention, main = "GDELT Global Media Coverage Volume (Inflation / Recession)")
