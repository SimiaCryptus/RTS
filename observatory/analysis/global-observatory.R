# World 2: Global Country Observatory
# Compares World Bank, Our World in Data, and GDELT media attention/tone.

gdp_us <- measurements("wb_us_gdp_growth") |> collect()
co2 <- measurements("owid_co2_per_capita") |> collect()
attention <- measurements("gdelt_inflation_attention") |> collect()

# Note: GDELT coverage volume measures media publication activity,
# not true event frequency.
summary(gdp_us)
summary(attention)
plot(attention, main = "GDELT Global Media Coverage Volume (Inflation / Recession)")
