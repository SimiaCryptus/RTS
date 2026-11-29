# World 3: Confidence Observatory — Calibration & Disagreement
# Evaluates prediction market probabilities using proper scoring rules.
# Uses the global `time_window` variable controlled by the top-bar Window selector.

# Register metrics by URL (no-op if already registered identically; errors on conflict)
register_metric("polymarket_us_recession", "https://gamma-api.polymarket.com/markets?limit=25&active=true")
register_metric("kalshi_us_recession", "https://api.elections.kalshi.com/trade-api/v2/markets?limit=20&status=open")

poly_rec <- forecasts("polymarket_us_recession", start = time_window) |> collect()
kalshi_rec <- forecasts("kalshi_us_recession", start = time_window) |> collect()

# Cross-market disagreement between Kalshi and Polymarket
confidence_spread(kalshi_rec, poly_rec)

# Calibration & Brier score on historical resolved economic contracts
hist_probs <- c(0.12, 0.25, 0.38, 0.55, 0.72, 0.85, 0.91, 0.44, 0.63, 0.18)
hist_outcomes <- c(0, 0, 1, 0, 1, 1, 1, 0, 1, 0)

brier_score(hist_probs, hist_outcomes)
log_score(hist_probs, hist_outcomes)
cal <- calibrate(hist_probs, hist_outcomes, bins = 4)
print(cal)

# Liquidity-adjusted consensus across venues
liquidity_adjusted_probability(
  probs = c(0.31, 0.24),
  liquidity = c(620000, 410000),
  spread = c(0.02, 0.02)
)

# Reliability diagram via native R graphics (webr::canvas)
old_par <- par(bg = "#0f141c", fg = "#d1d9e6", col.axis = "#8b98ac", col.lab = "#c9d4e3", col.main = "#f0f4fa")
plot(
  cal$mean_predicted, cal$empirical_rate,
  type = "b", pch = 19, col = "#38bdf8", lwd = 2,
  xlim = c(0, 1), ylim = c(0, 1),
  xlab = "Mean Predicted Probability",
  ylab = "Empirical Outcome Rate",
  main = "Forecast Calibration Reliability Diagram"
)
grid(col = "#222c3c", lty = 1)
abline(0, 1, col = "#34d399", lty = 2, lwd = 1.5)
par(old_par)
