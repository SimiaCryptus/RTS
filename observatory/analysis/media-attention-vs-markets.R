# Global Media Attention, Narrative Tone & Market Signals (GDELT)
# Compares GDELT news coverage volume and phrasing tone across macro, central bank,
# energy, and semiconductor/tariff themes against equity volatility (VIX) and NVDA.
# Semantic honesty note: GDELT volume measures media publication activity (not true
# event frequency), and GDELT tone measures linguistic polarity (not market sentiment).
# Uses the global `time_window` variable controlled by the top-bar Window selector.

inf_att <- measurements("gdelt_inflation_attention", start = time_window) |> collect()
inf_tone <- measurements("gdelt_inflation_or_recession_tone", start = time_window) |> collect()
cb_att <- measurements("gdelt_central_bank_or_interest_rate_attention", start = time_window) |> collect()
cb_tone <- measurements("gdelt_central_bank_or_interest_rate_tone", start = time_window) |> collect()
chip_att <- measurements("gdelt_semiconductor_or_tariff_attention", start = time_window) |> collect()
chip_tone <- measurements("gdelt_semiconductor_or_tariff_tone", start = time_window) |> collect()
oil_att <- measurements("gdelt_oil_or_shipping_attention", start = time_window) |> collect()

nvda <- measurements("stock_nvda", start = time_window) |> collect()
vix <- measurements("stock_vix", start = time_window) |> collect()

# Summary of media attention & tone series
summary(cb_att)
summary(chip_att)
summary(oil_att)

# Detect attention spikes in central bank and semiconductor/tariff coverage
cb_spikes <- anomaly(cb_att, detector = zscore(2.0) | quantile_exceedance(0.95))
chip_spikes <- anomaly(chip_att, detector = zscore(2.0) | quantile_exceedance(0.95))
print(cb_spikes)
print(chip_spikes)

# Test co-movement between media narratives and market indicators
correlate(chip_att, target = nvda)
correlate(inf_att, target = vix)
correlate(cb_att, target = cb_tone)
correlate(inf_att, target = inf_tone)
correlate(chip_att, target = chip_tone)

# Plot Semiconductor & Tariff media attention against its robust baseline
plot(baseline(chip_att), main = "GDELT Media Coverage Volume: Semiconductor OR Tariff")
