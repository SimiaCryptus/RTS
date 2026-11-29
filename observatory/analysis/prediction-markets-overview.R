# Prediction Markets Overview: Macro, Monetary Policy & AI
# Aggregates implied probabilities across Polymarket, Kalshi, and Manifold
# to measure cross-venue consensus, disagreement, and tail-risk pricing.
# Semantic honesty note: market prices reflect liquidity-weighted beliefs
# and risk premia, not calibrated physical probabilities.
# Uses the global `time_window` variable controlled by the top-bar Window selector.

# Register metrics by URL (no-op if already registered identically; errors on conflict)
register_metric("polymarket_us_recession", "https://gamma-api.polymarket.com/markets?limit=25&active=true")
register_metric("kalshi_us_recession", "https://api.elections.kalshi.com/trade-api/v2/markets?limit=20&status=open")
register_metric("polymarket_fed_rate_cut", "https://gamma-api.polymarket.com/markets?limit=25&active=true")
register_metric("kalshi_cpi_above_3", "https://api.elections.kalshi.com/trade-api/v2/markets?limit=20&status=open")
register_metric("manifold_ai_agi_2030", "https://api.manifold.markets/v0/slug/will-we-get-agi-before-2030")

poly_rec <- forecasts("polymarket_us_recession", start = time_window) |> collect()
kalshi_rec <- forecasts("kalshi_us_recession", start = time_window) |> collect()
poly_cut <- forecasts("polymarket_fed_rate_cut", start = time_window) |> collect()
kalshi_cpi <- forecasts("kalshi_cpi_above_3", start = time_window) |> collect()
manifold_agi <- forecasts("manifold_ai_agi_2030", start = time_window) |> collect()

# Statistical registers across all prediction contracts
register(poly_rec)
register(kalshi_rec)
register(poly_cut)
register(kalshi_cpi)
register(manifold_agi)

# Cross-venue recession disagreement (Kalshi vs Polymarket)
confidence_spread(kalshi_rec, poly_rec)

# Extract latest implied probability from each contract
latest_prob <- function(wf) {
  vals <- as.numeric(wf$value)
  vals <- vals[!is.na(vals)]
  if (length(vals) == 0) return(NA_real_)
  vals[length(vals)]
}

latest_df <- data.frame(
  contract = c(
    "Polymarket\nUS Recession",
    "Kalshi\nUS Recession",
    "Polymarket\nFed Cut",
    "Kalshi\nCPI > 3%",
    "Manifold\nAGI 2030"
  ),
  probability = c(
    latest_prob(poly_rec),
    latest_prob(kalshi_rec),
    latest_prob(poly_cut),
    latest_prob(kalshi_cpi),
    latest_prob(manifold_agi)
  ),
  stringsAsFactors = FALSE
)
print(latest_df)

# Liquidity-adjusted recession consensus across Polymarket & Kalshi
rec_probs <- c(latest_prob(poly_rec), latest_prob(kalshi_rec))
if (all(!is.na(rec_probs))) {
  liquidity_adjusted_probability(
    probs = rec_probs,
    liquidity = c(620000, 410000),
    spread = c(0.02, 0.02)
  )
}

# Bar chart of latest implied probabilities across venues
valid_mask <- !is.na(latest_df$probability)
if (any(valid_mask)) {
  old_par <- par(bg = "#0f141c", fg = "#d1d9e6", col.axis = "#8b98ac", col.lab = "#c9d4e3", col.main = "#f0f4fa", mar = c(5.2, 4.5, 3.2, 1.5))
  bp <- barplot(
    latest_df$probability[valid_mask] * 100,
    names.arg = latest_df$contract[valid_mask],
    ylim = c(0, 100),
    col = c("#38bdf8", "#34d399", "#fbbf24", "#f472b6", "#a78bfa")[valid_mask],
    border = NA,
    ylab = "Implied Probability (%)",
    main = "Latest Prediction Market Implied Probabilities",
    cex.names = 0.8
  )
  grid(nx = NA, ny = NULL, col = "#222c3c", lty = 1)
  text(bp, latest_df$probability[valid_mask] * 100 + 3.5, labels = sprintf("%.1f%%", latest_df$probability[valid_mask] * 100), col = "#f0f4fa", cex = 0.85)
  par(old_par)
}
