# Forecast Calibration, Proper Scoring Rules & Disagreement Operators

brier_score <- function(x, outcome = NULL) {
  if (inherits(x, "observatory_expr") || inherits(x, "world_frame")) {
    wf <- .ensure_frame(x)
    probs <- as.numeric(if ("probability" %in% names(wf)) wf$probability else wf$value)
    outs <- if (!is.null(outcome)) as.numeric(outcome) else if ("outcome" %in% names(wf)) as.numeric(wf$outcome) else rep(NA_real_, length(probs))
    valid <- !is.na(probs) & !is.na(outs)
    score <- if (sum(valid) > 0) mean((probs[valid] - outs[valid])^2) else NA_real_
    return(new_tagged_statistic(
      value = score,
      stat_tag = "#brier-score",
      tags = c(attr(wf, "tags"), "#calibration"),
      source = attr(wf, "provenance"),
      support = sum(valid)
    ))
  }
  probs <- as.numeric(x)
  outs <- as.numeric(outcome)
  valid <- !is.na(probs) & !is.na(outs)
  new_tagged_statistic(
    value = if (sum(valid) > 0) mean((probs[valid] - outs[valid])^2) else NA_real_,
    stat_tag = "#brier-score",
    tags = c("#confidence", "#calibration"),
    support = sum(valid)
  )
}

log_score <- function(x, outcome = NULL, eps = 1e-6) {
  if (inherits(x, "observatory_expr") || inherits(x, "world_frame")) {
    wf <- .ensure_frame(x)
    probs <- as.numeric(if ("probability" %in% names(wf)) wf$probability else wf$value)
    outs <- if (!is.null(outcome)) as.numeric(outcome) else if ("outcome" %in% names(wf)) as.numeric(wf$outcome) else rep(NA_real_, length(probs))
    valid <- !is.na(probs) & !is.na(outs)
    p <- pmin(pmax(probs[valid], eps), 1 - eps)
    y <- outs[valid]
    score <- if (length(p) > 0) -mean(y * log(p) + (1 - y) * log(1 - p)) else NA_real_
    return(new_tagged_statistic(
      value = score,
      stat_tag = "#log-score",
      tags = c(attr(wf, "tags"), "#calibration"),
      source = attr(wf, "provenance"),
      support = length(p)
    ))
  }
  probs <- pmin(pmax(as.numeric(x), eps), 1 - eps)
  outs <- as.numeric(outcome)
  valid <- !is.na(probs) & !is.na(outs)
  score <- if (sum(valid) > 0) -mean(outs[valid] * log(probs[valid]) + (1 - outs[valid]) * log(1 - probs[valid])) else NA_real_
  new_tagged_statistic(value = score, stat_tag = "#log-score", tags = c("#confidence", "#calibration"), support = sum(valid))
}

calibrate <- function(x, outcome = NULL, bins = 5) {
  probs <- if (inherits(x, "observatory_expr") || inherits(x, "world_frame")) {
    wf <- .ensure_frame(x)
    as.numeric(if ("probability" %in% names(wf)) wf$probability else wf$value)
  } else {
    as.numeric(x)
  }
  outs <- if (!is.null(outcome)) as.numeric(outcome) else if (is.data.frame(x) && "outcome" %in% names(x)) as.numeric(x$outcome) else rep(NA_real_, length(probs))
  valid <- !is.na(probs) & !is.na(outs)
  probs <- probs[valid]
  outs <- outs[valid]
  breaks <- seq(0, 1, length.out = bins + 1)
  bin_id <- cut(probs, breaks = breaks, include.lowest = TRUE)
  sp_p <- split(probs, bin_id)
  sp_y <- split(outs, bin_id)
  df <- data.frame(
    bin = names(sp_p),
    mean_predicted = vapply(sp_p, function(v) if (length(v) > 0) mean(v) else NA_real_, numeric(1)),
    empirical_rate = vapply(sp_y, function(v) if (length(v) > 0) mean(v) else NA_real_, numeric(1)),
    support = vapply(sp_p, length, integer(1)),
    stringsAsFactors = FALSE
  )
  df$bias <- df$mean_predicted - df$empirical_rate
  new_world_frame(df, tags = c("#confidence", "#calibration"), semantic_type = "calibration")
}

forecast_error <- function(actual, forecast) {
  a <- if (inherits(actual, "observatory_expr") || inherits(actual, "world_frame")) as.numeric(.ensure_frame(actual)$value) else as.numeric(actual)
  f <- if (inherits(forecast, "observatory_expr") || inherits(forecast, "world_frame")) as.numeric(.ensure_frame(forecast)$value) else as.numeric(forecast)
  n <- min(length(a), length(f))
  err <- a[seq_len(n)] - f[seq_len(n)]
  new_tagged_statistic(
    value = mean(err, na.rm = TRUE),
    stat_tag = "#forecast-error",
    tags = c("#forecast", "#calibration"),
    support = sum(!is.na(err)),
    uncertainty = if (sum(!is.na(err)) > 1) sqrt(mean(err^2, na.rm = TRUE)) else NA_real_
  )
}

revision_error <- function(initial, revised) {
  i <- if (inherits(initial, "observatory_expr") || inherits(initial, "world_frame")) as.numeric(.ensure_frame(initial)$value) else as.numeric(initial)
  r <- if (inherits(revised, "observatory_expr") || inherits(revised, "world_frame")) as.numeric(.ensure_frame(revised)$value) else as.numeric(revised)
  n <- min(length(i), length(r))
  diff_v <- r[seq_len(n)] - i[seq_len(n)]
  new_tagged_statistic(
    value = mean(diff_v, na.rm = TRUE),
    stat_tag = "#revision-error",
    tags = c("#revision", "#calibration"),
    support = sum(!is.na(diff_v)),
    uncertainty = if (sum(!is.na(diff_v)) > 1) stats::sd(diff_v, na.rm = TRUE) else NA_real_
  )
}

confidence_spread <- function(a, b) {
  va <- if (inherits(a, "observatory_expr") || inherits(a, "world_frame")) as.numeric(.ensure_frame(a)$value) else as.numeric(a)
  vb <- if (inherits(b, "observatory_expr") || inherits(b, "world_frame")) as.numeric(.ensure_frame(b)$value) else as.numeric(b)
  n <- min(length(va), length(vb))
  sp <- abs(va[seq_len(n)] - vb[seq_len(n)])
  new_tagged_statistic(
    value = mean(sp, na.rm = TRUE),
    stat_tag = "#confidence-spread",
    tags = c("#confidence", "#disagreement"),
    support = sum(!is.na(sp)),
    uncertainty = if (length(sp) > 0) max(sp, na.rm = TRUE) else NA_real_
  )
}

disagreement <- function(x) {
  wf <- .ensure_frame(x)
  gcol <- if ("provider" %in% names(wf)) "provider" else if ("metric" %in% names(wf)) "metric" else "series_id"
  sp <- split(as.numeric(wf$value), wf[[gcol]])
  means <- vapply(sp, function(v) mean(v, na.rm = TRUE), numeric(1))
  spread <- if (length(means) >= 2) max(means) - min(means) else 0
  new_tagged_statistic(
    value = spread,
    stat_tag = "#disagreement",
    tags = c(attr(wf, "tags"), "#disagreement"),
    source = attr(wf, "provenance"),
    support = length(means)
  )
}

liquidity_adjusted_probability <- function(probs, liquidity = NULL, spread = NULL) {
  p <- as.numeric(probs)
  w <- rep(1, length(p))
  if (!is.null(liquidity)) w <- w * pmax(as.numeric(liquidity), 1)
  if (!is.null(spread)) w <- w / pmax(as.numeric(spread), 0.005)
  valid <- !is.na(p) & !is.na(w) & w > 0
  est <- if (sum(valid) > 0) sum(p[valid] * w[valid]) / sum(w[valid]) else NA_real_
  new_tagged_statistic(
    value = est,
    stat_tag = "#liquidity-adjusted-prob",
    tags = c("#confidence", "#prediction-market"),
    support = sum(valid)
  )
}
