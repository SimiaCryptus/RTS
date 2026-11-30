# Registers, Baselines, Detectors, Monitors & Native Plotting (Sections 9, 14, 19-22)

register <- function(x, windows = c("5m", "1h")) {
  wf <- .ensure_frame(x)
  vals <- as.numeric(wf$value)
  qs <- stats::quantile(vals, probs = c(0.05, 0.25, 0.5, 0.75, 0.9, 0.95, 0.99), na.rm = TRUE)
  sl <- slope(wf)$value
  diffs <- diff(vals)
  vol <- if (length(diffs) > 1) stats::sd(diffs, na.rm = TRUE) else 0
  reg_df <- data.frame(
    metric = wf$metric[1] %||% "unknown",
    window = paste(windows, collapse = ","),
    support = length(vals),
    mean = round(mean(vals, na.rm = TRUE), 4),
    sd = round(stats::sd(vals, na.rm = TRUE), 4),
    p50 = round(unname(qs[3]), 4),
    p95 = round(unname(qs[6]), 4),
    p99 = round(unname(qs[7]), 4),
    slope_per_min = round(sl, 5),
    volatility = round(vol, 5),
    stringsAsFactors = FALSE
  )
  new_world_frame(
    reg_df,
    tags = c(attr(wf, "tags"), "#register"),
    provenance = attr(wf, "provenance"),
    semantic_type = "register"
  )
}

baseline <- function(x, seasonal = "none") {
  wf <- .ensure_frame(x)
  if (nrow(wf) == 0) {
    wf$expected <- numeric(0)
    wf$upper95 <- numeric(0)
    wf$lower95 <- numeric(0)
    wf$zscore <- numeric(0)
    return(new_world_frame(
      wf,
      tags = c(attr(wf, "tags"), "#baseline"),
      provenance = attr(wf, "provenance"),
      semantic_type = "timeseries"
    ))
  }
  vals <- as.numeric(wf$value)
  med <- stats::median(vals, na.rm = TRUE)
  mad_val <- stats::mad(vals, constant = 1.4826, na.rm = TRUE)
  sigma <- max(mad_val, stats::sd(vals, na.rm = TRUE) * 0.35, 1e-6)
  wf$expected <- round(med, 4)
  wf$upper95 <- round(med + 1.96 * sigma, 4)
  wf$lower95 <- round(med - 1.96 * sigma, 4)
  wf$zscore <- round((vals - med) / sigma, 3)
  new_world_frame(
    wf,
    tags = c(attr(wf, "tags"), "#baseline"),
    provenance = attr(wf, "provenance"),
    semantic_type = "timeseries"
  )
}

# Composable Detector Constructors (Section 22)
threshold <- function(value, op = ">") {
  structure(list(kind = "threshold", op = op, value = value), class = "observatory_detector")
}

quantile_exceedance <- function(q = 0.95) {
  structure(list(kind = "quantile_exceedance", q = q), class = "observatory_detector")
}

zscore <- function(threshold = 2.5) {
  structure(list(kind = "robust_zscore", threshold = threshold), class = "observatory_detector")
}

baseline_deviation <- function(sigma = 2.3) {
  structure(list(kind = "baseline_deviation", sigma = sigma), class = "observatory_detector")
}

trend <- function(min_slope = 0) {
  structure(list(kind = "trend", minSlope = min_slope), class = "observatory_detector")
}

change_point <- function(sensitivity = 2.5) {
  structure(list(kind = "change_point", sensitivity = sensitivity), class = "observatory_detector")
}

`&.observatory_detector` <- function(e1, e2) {
  structure(list(kind = "and", detectors = list(e1, e2)), class = "observatory_detector")
}

`|.observatory_detector` <- function(e1, e2) {
  structure(list(kind = "or", detectors = list(e1, e2)), class = "observatory_detector")
}

.eval_detector_vec <- function(vals, det) {
  if (det$kind == "threshold") {
    return(switch(det$op,
      ">" = vals > det$value,
      ">=" = vals >= det$value,
      "<" = vals < det$value,
      "<=" = vals <= det$value,
      vals > det$value
    ))
  }
  if (det$kind == "quantile_exceedance") {
    thr <- stats::quantile(vals, probs = det$q, na.rm = TRUE)
    return(vals > thr)
  }
  if (det$kind == "robust_zscore") {
    med <- stats::median(vals, na.rm = TRUE)
    mad_s <- max(stats::mad(vals, constant = 1.4826, na.rm = TRUE), 1e-6)
    return(abs((vals - med) / mad_s) >= det$threshold)
  }
  if (det$kind == "baseline_deviation") {
    med <- stats::median(vals, na.rm = TRUE)
    mad_s <- max(stats::mad(vals, constant = 1.4826, na.rm = TRUE), stats::sd(vals, na.rm = TRUE) * 0.35, 1e-6)
    return(abs((vals - med) / mad_s) >= (det$sigma %||% 2.3))
  }
  if (det$kind == "trend") {
    n <- length(vals)
    out <- rep(FALSE, n)
    w <- min(6, n)
    if (n >= w) {
      for (i in w:n) {
        seg <- vals[(i - w + 1):i]
        out[i] <- (seg[w] - seg[1]) / w > det$minSlope
      }
    }
    return(out)
  }
  if (det$kind == "change_point") {
    mu <- mean(vals, na.rm = TRUE)
    s <- max(stats::sd(vals, na.rm = TRUE), 1e-6)
    return(abs(vals - mu) > det$sensitivity * s)
  }
  if (det$kind == "and") {
    return(.eval_detector_vec(vals, det$detectors[[1]]) & .eval_detector_vec(vals, det$detectors[[2]]))
  }
  if (det$kind == "or") {
    return(.eval_detector_vec(vals, det$detectors[[1]]) | .eval_detector_vec(vals, det$detectors[[2]]))
  }
  rep(FALSE, length(vals))
}

anomaly <- function(x, detector = zscore(2.5)) {
  wf <- .ensure_frame(x)
  vals <- as.numeric(wf$value)
  hit <- .eval_detector_vec(vals, detector)
  med <- stats::median(vals, na.rm = TRUE)
  mad_s <- max(stats::mad(vals, constant = 1.4826, na.rm = TRUE), 1e-6)
  scores <- round(abs((vals - med) / mad_s), 3)
  ev_df <- wf[hit, c("time", "metric", "service", "value"), drop = FALSE]
  if (nrow(ev_df) > 0) {
    ev_df$score <- scores[hit]
    ev_df$detector <- detector$kind
  } else {
    ev_df <- data.frame(time = character(), metric = character(), service = character(), value = numeric(), score = numeric(), detector = character())
  }
  new_world_frame(
    ev_df,
    tags = c(attr(wf, "tags"), "#anomaly", "#detection"),
    provenance = attr(wf, "provenance"),
    semantic_type = "event_frame"
  )
}

monitor <- function(x, name = "unnamed_monitor", cadence = "60s") {
  entry <- list(name = name, cadence = cadence, target = x)
  .observatory_env$monitors[[name]] <- entry
  cat(sprintf("[Monitor registered: %s (cadence=%s)]\n", name, cadence))
  invisible(entry)
}

alert <- function(mon, severity = 0.8, debounce = "10m", route = "inbox") {
  cat(sprintf("[Alert policy attached: severity >= %.2f, debounce=%s, route=%s]\n", severity, debounce, route))
  invisible(list(monitor = mon, severity = severity, debounce = debounce, route = route))
}

view <- function(x, type = "timeseries") {
  wf <- .ensure_frame(x)
  .observatory_env$views[[length(.observatory_env$views) + 1]] <- list(type = type, frame = wf)
  wf
}

plot.world_frame <- function(x, main = NULL, ...) {
  if (!("value" %in% names(x)) || nrow(x) == 0) {
    graphics::plot.new()
    graphics::text(0.5, 0.5, "No numeric telemetry samples to plot")
    return(invisible(x))
  }

  # High-craft dark analytical R plot theme matching Observatory UI
  old_par <- graphics::par(
    bg = "#0f141c",
    fg = "#d1d9e6",
    col.axis = "#8b98ac",
    col.lab = "#c9d4e3",
    col.main = "#f0f4fa",
    mar = c(4.2, 4.5, 3.2, 1.8)
  )
  on.exit(graphics::par(old_par), add = TRUE)

  palette_cols <- c("#38bdf8", "#34d399", "#fbbf24", "#f472b6", "#a78bfa", "#fb7185")
  title_str <- main %||% paste0(unique(x$metric)[1], " (", attr(x, "semantic_type"), ")")

  if ("timestamp" %in% names(x)) {
    times <- as.POSIXct(as.numeric(x$timestamp) / 1000, origin = "1970-01-01", tz = "UTC")
    series_list <- unique(x$series_id %||% x$service)
    ylim <- range(x$value, x$upper95, x$lower95, na.rm = TRUE)

    graphics::plot(
      times, x$value, type = "n",
      xlab = "Time (UTC)", ylab = unique(x$metric)[1],
      main = title_str, ylim = ylim, ...
    )
    graphics::grid(col = "#222c3c", lty = 1)

    if ("upper95" %in% names(x) && "lower95" %in% names(x)) {
      ord <- order(times)
      graphics::polygon(
        c(times[ord], rev(times[ord])),
        c(x$upper95[ord], rev(x$lower95[ord])),
        col = grDevices::adjustcolor("#38bdf8", alpha.f = 0.14),
        border = NA
      )
      graphics::lines(times[ord], x$expected[ord], col = "#94a3b8", lty = 2, lwd = 1.4)
    }

    for (i in seq_along(series_list)) {
      sid <- series_list[i]
      mask <- if ("series_id" %in% names(x)) x$series_id == sid else x$service == sid
      sub_t <- times[mask]
      sub_v <- x$value[mask]
      ord <- order(sub_t)
      graphics::lines(sub_t[ord], sub_v[ord], col = palette_cols[(i - 1) %% length(palette_cols) + 1], lwd = 2)
    }

    if (length(series_list) > 1 && length(series_list) <= 6) {
      short_names <- sub(".*service=\"([^\"]+)\".*", "\\1", series_list)
      graphics::legend(
        "topleft", legend = short_names,
        col = palette_cols[seq_along(series_list)],
        lwd = 2, bty = "n", text.col = "#d1d9e6", cex = 0.85
      )
    }
  } else {
    graphics::barplot(
      as.numeric(x$value), names.arg = x[[1]],
      col = "#38bdf8", border = NA, main = title_str, las = 2
    )
  }
  invisible(x)
}

plot.observatory_expr <- function(x, ...) plot.world_frame(collect(x), ...)
