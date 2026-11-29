# Energy Markets, Crude Oil Spread & Gasoline Pass-Through
# Tracks WTI vs Brent crude benchmarks, Henry Hub natural gas, US retail gasoline,
# and GDELT energy media tone to inspect price transmission and volatility.
# Uses the global `time_window` variable controlled by the top-bar Window selector.

wti <- measurements("wti_crude_oil_price", start = time_window) |> collect()
brent <- measurements("brent_crude_oil_price", start = time_window) |> collect()
benchmarks <- measurements("crude_oil_benchmarks", start = time_window) |> collect()
natgas <- measurements("us_natural_gas_henry_hub", start = time_window) |> collect()
gasoline <- measurements("us_retail_gasoline", start = time_window) |> collect()
energy_tone <- measurements("gdelt_energy_tone", start = time_window) |> collect()

# Statistical registers across energy commodities
register(wti)
register(natgas)
register(gasoline)

# Compute WTI-Brent spread summary
n_pair <- min(nrow(wti), nrow(brent))
if (n_pair > 0) {
  brent_wti_spread <- brent$value[seq_len(n_pair)] - wti$value[seq_len(n_pair)]
  cat(sprintf(
    "Brent - WTI Spread (n=%d): mean = $%.2f/bbl, median = $%.2f/bbl, max = $%.2f/bbl\n",
    n_pair,
    mean(brent_wti_spread, na.rm = TRUE),
    median(brent_wti_spread, na.rm = TRUE),
    max(brent_wti_spread, na.rm = TRUE)
  ))
}

# Crude-to-retail gasoline pass-through correlation
correlate(wti, target = gasoline)
correlate(wti, target = natgas)

# Detect natural gas price spikes (notoriously heavy-tailed)
natgas_spikes <- anomaly(natgas, detector = quantile_exceedance(0.95) & zscore(2.0))
print(natgas_spikes)

# Note: GDELT tone reflects media phrasing polarity, not true market sentiment
summary(energy_tone)

# Plot WTI vs Brent crude benchmarks
plot(benchmarks, main = "Crude Oil Benchmarks: WTI vs Brent (USD/Barrel)")
