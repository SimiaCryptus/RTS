# US Equities, Tech Leadership & Volatility Regimes
# Analyzes S&P 500 (SPY), Nasdaq-100 (QQQ), NVIDIA (NVDA), and CBOE VIX
# for return dispersion, correlation structure, and volatility stress spikes.
# Uses the global `time_window` variable controlled by the top-bar Window selector.

spy <- measurements("stock_spy", start = time_window) |> collect()
qqq <- measurements("stock_qqq", start = time_window) |> collect()
nvda <- measurements("stock_nvda", start = time_window) |> collect()
vix <- measurements("stock_vix", start = time_window) |> collect()

# Statistical registers & VIX distribution
register(spy)
register(qqq)
register(nvda)
distribution(vix)

# Equity-volatility inverse relationship & tech concentration
correlate(spy, target = vix)
correlate(qqq, target = nvda)

# Detect elevated volatility regimes in VIX
vix_stress <- anomaly(vix, detector = threshold(25, op = ">") | zscore(2.2))
print(vix_stress)

# Compute simple period returns and realized volatility
calc_return_stats <- function(wf, label) {
  vals <- as.numeric(wf$value)
  vals <- vals[!is.na(vals) & vals > 0]
  if (length(vals) < 2) return(NULL)
  rets <- diff(log(vals))
  tot_ret <- (vals[length(vals)] / vals[1] - 1) * 100
  ann_vol <- stats::sd(rets, na.rm = TRUE) * sqrt(252) * 100
  data.frame(
    asset = label,
    samples = length(vals),
    total_return_pct = round(tot_ret, 2),
    ann_vol_pct = round(ann_vol, 2),
    stringsAsFactors = FALSE
  )
}

perf_table <- do.call(rbind, list(
  calc_return_stats(spy, "SPY"),
  calc_return_stats(qqq, "QQQ"),
  calc_return_stats(nvda, "NVDA")
))
print(perf_table)

# Plot CBOE VIX with robust baseline envelope
plot(baseline(vix), main = "CBOE Volatility Index (VIX) vs Robust Baseline")
