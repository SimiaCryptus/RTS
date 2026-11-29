# Cross-Asset Regime & Safe-Haven Hedge Analysis
# Compares US Equities (SPY), Gold (GLD), and 20+ Year Treasuries (TLT)
# alongside VIX and Fed Funds to evaluate diversification and drawdown hedges.
# Uses the global `time_window` variable controlled by the top-bar Window selector.

# Register metrics by URL (no-op if already registered identically; errors on conflict)
register_metric("stock_spy", "https://query1.finance.yahoo.com/v8/finance/chart/SPY?range=1y&interval=1d")
register_metric("stock_gld", "https://query1.finance.yahoo.com/v8/finance/chart/GLD?range=1y&interval=1d")
register_metric("stock_tlt", "https://query1.finance.yahoo.com/v8/finance/chart/TLT?range=1y&interval=1d")
register_metric("stock_vix", "https://query1.finance.yahoo.com/v8/finance/chart/%5EVIX?range=1y&interval=1d")

spy <- measurements("stock_spy", start = time_window) |> collect()
gld <- measurements("stock_gld", start = time_window) |> collect()
tlt <- measurements("stock_tlt", start = time_window) |> collect()
vix <- measurements("stock_vix", start = time_window) |> collect()

# Cross-asset correlations
correlate(spy, target = gld)
correlate(spy, target = tlt)
correlate(gld, target = tlt)
correlate(tlt, target = vix)

# Summary & trend slopes across asset classes
summary(gld)
summary(tlt)
slope(spy)
slope(gld)
slope(tlt)

# Normalized Base-100 performance chart (SPY vs GLD vs TLT)
norm_series <- function(wf) {
  ord <- order(wf$timestamp)
  t <- as.POSIXct(as.numeric(wf$timestamp[ord]) / 1000, origin = "1970-01-01", tz = "UTC")
  v <- as.numeric(wf$value[ord])
  valid <- !is.na(v) & v > 0
  t <- t[valid]
  v <- v[valid]
  if (length(v) == 0) return(list(t = t, idx = numeric()))
  list(t = t, idx = (v / v[1]) * 100)
}

s_spy <- norm_series(spy)
s_gld <- norm_series(gld)
s_tlt <- norm_series(tlt)

all_y <- c(s_spy$idx, s_gld$idx, s_tlt$idx)
all_t <- c(s_spy$t, s_gld$t, s_tlt$t)

if (length(all_y) > 0) {
  old_par <- par(bg = "#0f141c", fg = "#d1d9e6", col.axis = "#8b98ac", col.lab = "#c9d4e3", col.main = "#f0f4fa")
  plot(
    range(all_t), range(all_y), type = "n",
    xlab = "Time (UTC)", ylab = "Indexed Performance (Start = 100)",
    main = "Cross-Asset Performance: SPY vs Gold (GLD) vs 20Y Treasuries (TLT)"
  )
  grid(col = "#222c3c", lty = 1)
  abline(h = 100, col = "#475569", lty = 2)
  if (length(s_spy$idx) > 0) lines(s_spy$t, s_spy$idx, col = "#38bdf8", lwd = 2)
  if (length(s_gld$idx) > 0) lines(s_gld$t, s_gld$idx, col = "#fbbf24", lwd = 2)
  if (length(s_tlt$idx) > 0) lines(s_tlt$t, s_tlt$idx, col = "#a78bfa", lwd = 2)
  legend(
    "topleft",
    legend = c("SPY (S&P 500)", "GLD (Gold)", "TLT (20Y+ Treasury)"),
    col = c("#38bdf8", "#fbbf24", "#a78bfa"),
    lwd = 2, bty = "n", text.col = "#d1d9e6", cex = 0.85
  )
  par(old_par)
}
