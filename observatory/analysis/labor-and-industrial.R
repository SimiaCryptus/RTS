# US Labor Market Slack & Industrial Production
# Evaluates unemployment (U-3), labor force participation, and industrial output
# using statistical registers, robust baselines, and regime-shift detectors.
# Uses the global `time_window` variable controlled by the top-bar Window selector.

unemp <- measurements("us_unemployment_rate", start = time_window) |> collect()
participation <- measurements("us_labor_participation", start = time_window) |> collect()
indpro <- measurements("us_industrial_production", start = time_window) |> collect()

# Core summary statistics and quantile distributions
summary(unemp)
summary(participation)
summary(indpro)
distribution(unemp)

# Linear trend slopes and cross-series co-movement
slope(unemp)
slope(participation)
slope(indpro)
correlate(unemp, target = indpro)
correlate(unemp, target = participation)

# Robust baseline & anomaly detection on US Unemployment Rate
unemp_bl <- baseline(unemp)
unemp_alerts <- anomaly(unemp, detector = zscore(2.0) | change_point(2.2))
print(unemp_alerts)

# Plot US Unemployment Rate with 95% robust baseline envelope
plot(unemp_bl, main = "US Unemployment Rate (U-3) vs Robust Baseline")
