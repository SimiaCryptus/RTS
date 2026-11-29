# Macro & Energy Regime Watch Monitor
# Evaluates sustained deviations in WTI crude oil and inflation media volume.
# Uses the global `time_window` variable controlled by the top-bar Window selector.

oil <- measurements("wti_crude_oil_price", start = time_window)
media <- measurements("gdelt_inflation_attention", start = time_window)

oil_watch <- oil |>
  anomaly(detector = baseline_deviation(2.3))

media_watch <- media |>
  anomaly(detector = zscore(2.5))

monitor(
  oil_watch,
  name = "WTI Crude Oil Regime Deviation",
  cadence = "300s"
) |>
  alert(severity = 0.65, debounce = "30m", route = "inbox")

plot(baseline(oil), main = "WTI Crude Oil Price vs Robust Baseline")
