# World 3: Confidence Observatory — Calibration & Disagreement
# Evaluates prediction market probabilities using proper scoring rules.

poly_rec <- forecasts("polymarket_us_recession") |> collect()
kalshi_rec <- forecasts("kalshi_us_recession") |> collect()

# Cross-market disagreement between Kalshi and Polymarket
confidence_spread(kalshi_rec, poly_rec)

# Calibration & Brier score on historical resolved economic contracts
hist_probs <- c(0.12, 0.25, 0.38, 0.55, 0.72, 0.85, 0.91, 0.44, 0.63, 0.18)
hist_outcomes <- c(0, 0, 1, 0, 1, 1, 1, 0, 1, 0)

brier_score(hist_probs, hist_outcomes)
log_score(hist_probs, hist_outcomes)
calibrate(hist_probs, hist_outcomes, bins = 4)

# Liquidity-adjusted consensus across venues
liquidity_adjusted_probability(
  probs = c(0.31, 0.24),
  liquidity = c(620000, 410000),
  spread = c(0.02, 0.02)
)
