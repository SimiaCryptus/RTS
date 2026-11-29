# Climate, Energy Transition & Development (Our World in Data)
# Examines structural long-horizon trends in CO2 emissions per capita,
# renewable energy share, electricity generation, GDP per capita, and life expectancy.
# Uses the global `time_window` variable controlled by the top-bar Window selector.

# Register metrics by URL (no-op if already registered identically; errors on conflict)
register_metric("owid_co2_per_capita", "https://ourworldindata.org/grapher/co-emissions-per-capita.csv")
register_metric("owid_renewable_energy_share", "https://ourworldindata.org/grapher/renewable-share-energy.csv")
register_metric("owid_electricity_per_capita", "https://ourworldindata.org/grapher/per-capita-electricity-generation.csv")
register_metric("owid_gdp_per_capita", "https://ourworldindata.org/grapher/gdp-per-capita-worldbank.csv")
register_metric("owid_life_expectancy", "https://ourworldindata.org/grapher/life-expectancy.csv")

co2 <- measurements("owid_co2_per_capita", start = time_window) |> collect()
renewables <- measurements("owid_renewable_energy_share", start = time_window) |> collect()
electricity <- measurements("owid_electricity_per_capita", start = time_window) |> collect()
gdp_pc <- measurements("owid_gdp_per_capita", start = time_window) |> collect()
life_exp <- measurements("owid_life_expectancy", start = time_window) |> collect()

# Regional averages across OWID panels
co2 |> by(series_id) |> mean()
renewables |> by(series_id) |> mean()
electricity |> by(series_id) |> mean()
life_exp |> by(series_id) |> mean()

# Distributional spread of prosperity and decarbonization
distribution(co2)
distribution(renewables)
distribution(gdp_pc)

# Cross-region divergence in renewable adoption
disagreement(renewables)

# Plot Renewable Energy Share across regions
plot(renewables, main = "OWID Renewable Energy Share (%) Across Regions")
