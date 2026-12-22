import{S as W,D as H,p as G,r as K,s as Y,c as J,a as Q,b as X}from"./index-DlwnJl3L.js";import{ChannelType as B,WebR as Z}from"./webr-DOEWg7vk.js";const ee=`# Observatory R Core Runtime — Environment, JSON serializer, WorldFrame & TaggedStatistic

.observatory_env <- new.env(parent = emptyenv())
.observatory_env$cache <- list()
.observatory_env$registered_metrics <- list()
.observatory_env$last_frame <- NULL
.observatory_env$last_expr <- NULL
.observatory_env$monitors <- list()
.observatory_env$views <- list()
.observatory_env$default_start <- "now-5y"
.observatory_env$default_end <- "now"
.observatory_env$default_step <- "30s"

# Global time window variables synced with the UI Window selector
if (!exists("time_window", envir = .GlobalEnv, inherits = FALSE)) {
  assign("time_window", .observatory_env$default_start, envir = .GlobalEnv)
}
if (!exists("time_window_end", envir = .GlobalEnv, inherits = FALSE)) {
  assign("time_window_end", .observatory_env$default_end, envir = .GlobalEnv)
}

.resolve_default_start <- function() {
  tw <- get0("time_window", envir = .GlobalEnv, inherits = FALSE, ifnotfound = NULL)
  if (!is.null(tw) && length(tw) > 0 && nzchar(as.character(tw)[1])) {
    return(as.character(tw)[1])
  }
  .observatory_env$default_start
}

.resolve_default_end <- function() {
  twe <- get0("time_window_end", envir = .GlobalEnv, inherits = FALSE, ifnotfound = NULL)
  if (!is.null(twe) && length(twe) > 0 && nzchar(as.character(twe)[1])) {
    return(as.character(twe)[1])
  }
  .observatory_env$default_end
}

.obs_escape_json <- function(s) {
  s <- gsub("\\\\\\\\", "\\\\\\\\\\\\\\\\", s)
  s <- gsub("\\"", "\\\\\\\\\\"", s)
  s <- gsub("\\n", "\\\\\\\\n", s)
  s <- gsub("\\r", "\\\\\\\\r", s)
  s <- gsub("\\t", "\\\\\\\\t", s)
  paste0("\\"", s, "\\"")
}

.obs_to_json <- function(x) {
  if (is.null(x)) return("null")
  if (is.logical(x) && length(x) == 1) return(if (isTRUE(x)) "true" else "false")
  if (is.numeric(x) && length(x) == 1) {
    if (is.na(x) || !is.finite(x)) return("null")
    return(format(x, digits = 12, scientific = FALSE, trim = TRUE))
  }
  if (is.character(x) && length(x) == 1) return(.obs_escape_json(x))

  if (is.list(x)) {
    nms <- names(x)
    if (!is.null(nms) && any(nzchar(nms))) {
      parts <- character(length(x))
      for (i in seq_along(x)) {
        k <- if (nzchar(nms[i])) nms[i] else paste0("item", i)
        parts[i] <- paste0(.obs_escape_json(k), ":", .obs_to_json(x[[i]]))
      }
      return(paste0("{", paste(parts, collapse = ","), "}"))
    } else {
      parts <- vapply(x, .obs_to_json, character(1))
      return(paste0("[", paste(parts, collapse = ","), "]"))
    }
  }

  # Atomic vector of length != 1
  if (length(x) == 0) return("[]")
  parts <- vapply(as.list(x), .obs_to_json, character(1))
  paste0("[", paste(parts, collapse = ","), "]")
}

new_world_frame <- function(df, tags = character(), scope = list(),
                            provenance = list(), derivation = NULL,
                            semantic_type = "timeseries", units = list()) {
  if (!is.data.frame(df)) df <- as.data.frame(df, stringsAsFactors = FALSE)
  class(df) <- c("world_frame", "data.frame")
  attr(df, "tags") <- unique(as.character(tags))
  attr(df, "scope") <- scope
  attr(df, "provenance") <- provenance
  attr(df, "derivation") <- derivation
  attr(df, "semantic_type") <- semantic_type
  attr(df, "units") <- units
  .observatory_env$last_frame <- df
  df
}

new_tagged_statistic <- function(value, stat_tag, tags = character(),
                                 window = NULL, source = list(),
                                 support = NA_integer_, uncertainty = NA_real_,
                                 derivation = NULL, by_group = NULL) {
  obj <- structure(
    list(
      value = value,
      stat = stat_tag,
      tags = unique(c(stat_tag, tags)),
      window = window,
      source = source,
      support = support,
      uncertainty = uncertainty,
      derivation = derivation,
      groups = by_group
    ),
    class = "tagged_statistic"
  )
  obj
}

print.world_frame <- function(x, n = 10, ...) {
  tags <- attr(x, "tags")
  sem <- attr(x, "semantic_type")
  cat(sprintf("<WorldFrame [%d rows x %d cols] type=%s>\\n", nrow(x), ncol(x), sem %||% "table"))
  if (length(tags) > 0) {
    cat("  tags:", paste(tags, collapse = " "), "\\n")
  }
  if (nrow(x) > 0) {
    print.data.frame(utils::head(x, n), row.names = FALSE)
    if (nrow(x) > n) cat(sprintf("  ... (%d more rows)\\n", nrow(x) - n))
  }
  invisible(x)
}

print.tagged_statistic <- function(x, ...) {
  cat("TaggedStatistic\\n")
  if (!is.null(x$groups)) {
    print.data.frame(x$groups, row.names = FALSE)
  } else {
    cat(sprintf("  value:       %s\\n", format(x$value, digits = 5)))
  }
  cat(sprintf("  tags:        %s\\n", paste(x$tags, collapse = " ")))
  if (!is.null(x$window)) cat(sprintf("  window:      %s\\n", x$window))
  cat(sprintf("  support:     %s samples\\n", x$support))
  if (!is.na(x$uncertainty)) cat(sprintf("  uncertainty: +/- %.5f (SE)\\n", x$uncertainty))
  invisible(x)
}

\`%||%\` <- function(a, b) if (is.null(a) || length(a) == 0) b else a


# Lazy Analytical Expression AST Builders (Sections 10, 11, 13, 44)

new_observatory_expr <- function(ast) {
  obj <- structure(list(ast = ast), class = "observatory_expr")
  .observatory_env$last_expr <- obj
  obj
}

print.observatory_expr <- function(x, ...) {
  cat("<Observatory Lazy Expression>\\n")
  cat("  kind:", x$ast$kind, "\\n")
  cat("  AST: ", .obs_to_json(x$ast), "\\n")
  cat("  Use collect(x), summary(x), or plot(x) to materialize against Grafana.\\n")
  invisible(x)
}

metrics <- function(selector, datasource = NULL, start = NULL, end = NULL, step = NULL) {
  ast <- list(
    kind = "MetricExpr",
    selector = as.character(selector)[1],
    start = start %||% .resolve_default_start(),
    end = end %||% .resolve_default_end(),
    step = step %||% .observatory_env$default_step
  )
  if (!is.null(datasource)) ast$datasource <- as.character(datasource)[1]
  new_observatory_expr(ast)
}

traces <- function(selector, datasource = NULL, start = NULL, end = NULL, step = NULL) {
  ast <- list(
    kind = "TraceExpr",
    selector = as.character(selector)[1],
    start = start %||% .resolve_default_start(),
    end = end %||% .resolve_default_end(),
    step = step %||% .observatory_env$default_step
  )
  if (!is.null(datasource)) ast$datasource <- as.character(datasource)[1]
  new_observatory_expr(ast)
}

events <- function(selector = "*", start = NULL, end = NULL) {
  ast <- list(
    kind = "EventsExpr",
    selector = as.character(selector)[1],
    start = start %||% .resolve_default_start(),
    end = end %||% .resolve_default_end()
  )
  new_observatory_expr(ast)
}

.parse_predicate_call <- function(call_expr) {
  if (!is.call(call_expr) || length(call_expr) != 3) {
    stop("where() expects binary predicates like service == 'checkout' or value > 0.5")
  }
  op_raw <- as.character(call_expr[[1]])
  op <- switch(op_raw,
    "==" = "=",
    "=" = "=",
    "!=" = "!=",
    ">" = ">",
    ">=" = ">=",
    "<" = "<",
    "<=" = "<=",
    "=~" = "=~",
    stop(paste("Unsupported predicate operator:", op_raw))
  )
  field <- as.character(call_expr[[2]])
  val <- eval(call_expr[[3]], parent.frame(2))
  list(field = field, op = op, value = val)
}

where <- function(x, ...) {
  exprs <- as.list(substitute(list(...)))[-1]
  preds <- lapply(exprs, .parse_predicate_call)

  if (inherits(x, "world_frame")) {
    keep <- rep(TRUE, nrow(x))
    for (p in preds) {
      if (p$field %in% names(x)) {
        col <- x[[p$field]]
        cond <- switch(p$op,
          "=" = col == p$value,
          "!=" = col != p$value,
          ">" = col > p$value,
          ">=" = col >= p$value,
          "<" = col < p$value,
          "<=" = col <= p$value,
          "=~" = grepl(as.character(p$value), as.character(col)),
          rep(TRUE, nrow(x))
        )
        keep <- keep & !is.na(cond) & cond
      }
    }
    return(new_world_frame(
      x[keep, , drop = FALSE],
      tags = attr(x, "tags"),
      scope = attr(x, "scope"),
      provenance = attr(x, "provenance"),
      derivation = attr(x, "derivation"),
      semantic_type = attr(x, "semantic_type")
    ))
  }

  if (!inherits(x, "observatory_expr")) stop("where() requires an observatory_expr or world_frame")
  new_observatory_expr(list(kind = "FilterExpr", input = x$ast, predicates = preds))
}

by <- function(x, ...) {
  cols <- vapply(as.list(substitute(list(...)))[-1], function(e) {
    if (is.character(e)) e else as.character(e)
  }, character(1))
  if (inherits(x, "world_frame")) {
    attr(x, "group_by") <- cols
    return(x)
  }
  if (!inherits(x, "observatory_expr")) stop("by() requires an observatory_expr or world_frame")
  new_observatory_expr(list(kind = "GroupExpr", input = x$ast, by = as.list(cols)))
}

window <- function(x, duration = "5m") {
  if (!inherits(x, "observatory_expr")) return(x)
  new_observatory_expr(list(kind = "WindowExpr", input = x$ast, duration = as.character(duration)[1]))
}

since <- function(x, duration = .resolve_default_start()) {
  if (!inherits(x, "observatory_expr")) return(x)
  d_str <- trimws(as.character(duration)[1])
  start_str <- if (d_str %in% c("all", "*", "now") || grepl("^now-", d_str) || grepl("^\\\\d{4}-\\\\d{2}", d_str)) {
    d_str
  } else {
    paste0("now-", d_str)
  }
  # Walk down to root source node and override start
  patch_start <- function(node) {
    if (node$kind %in% c("MetricExpr", "TraceExpr", "EventsExpr")) {
      node$start <- start_str
      return(node)
    }
    if (!is.null(node$input)) node$input <- patch_start(node$input)
    node
  }
  new_observatory_expr(patch_start(x$ast))
}

rate <- function(x, window = "1m") {
  if (!inherits(x, "observatory_expr")) stop("rate() expects a lazy observatory_expr")
  new_observatory_expr(list(kind = "RateExpr", input = x$ast, window = as.character(window)[1]))
}

delta <- function(x, window = "5m") {
  if (!inherits(x, "observatory_expr")) stop("delta() expects a lazy observatory_expr")
  new_observatory_expr(list(kind = "DeltaExpr", input = x$ast, window = as.character(window)[1]))
}

around <- function(x, anchor, before = "10m", after = "20m") {
  anchor_str <- if (inherits(anchor, "observatory_expr") && anchor$ast$kind == "EventsExpr") {
    anchor$ast$selector
  } else {
    as.character(anchor)[1]
  }
  if (!inherits(x, "observatory_expr")) stop("around() expects an observatory_expr")
  new_observatory_expr(list(
    kind = "AroundExpr",
    input = x$ast,
    anchor = anchor_str,
    before = as.character(before)[1],
    after = as.character(after)[1]
  ))
}

collect <- function(x) {
  if (inherits(x, "world_frame")) return(x)
  if (!inherits(x, "observatory_expr")) stop("collect() expects an observatory_expr or world_frame")

  ast_json <- .obs_to_json(x$ast)
  cached <- .observatory_env$cache[[ast_json]]
  if (!is.null(cached)) {
    .observatory_env$last_frame <- cached
    return(cached)
  }

  # Signal structured condition to browser webr-bridge -> Node pushdown planner
  cond <- structure(
    list(message = paste0("__OBSERVATORY_FETCH__:", ast_json), call = NULL, ast_json = ast_json),
    class = c("observatory_needs_data", "error", "condition")
  )
  stop(cond)
}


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

\`&.observatory_detector\` <- function(e1, e2) {
  structure(list(kind = "and", detectors = list(e1, e2)), class = "observatory_detector")
}

\`|.observatory_detector\` <- function(e1, e2) {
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
  cat(sprintf("[Monitor registered: %s (cadence=%s)]\\n", name, cadence))
  invisible(entry)
}

alert <- function(mon, severity = 0.8, debounce = "10m", route = "inbox") {
  cat(sprintf("[Alert policy attached: severity >= %.2f, debounce=%s, route=%s]\\n", severity, debounce, route))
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
      short_names <- sub(".*service=\\"([^\\"]+)\\".*", "\\\\1", series_list)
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


# Statistical S3 Methods Preserving Tags & Provenance (Sections 10, 24, 44)

.ensure_frame <- function(x) {
  if (inherits(x, "observatory_expr")) return(collect(x))
  if (inherits(x, "world_frame")) return(x)
  stop("Expected an observatory_expr or world_frame")
}

.extract_group_col <- function(wf) {
  gb <- attr(wf, "group_by")
  if (!is.null(gb) && length(gb) > 0 && gb[1] %in% names(wf)) return(gb[1])
  if ("service" %in% names(wf) && length(unique(wf$service)) > 1) return("service")
  NULL
}

mean.world_frame <- function(x, na.rm = TRUE, ...) {
  gcol <- .extract_group_col(x)
  vals <- as.numeric(x$value)
  vals <- vals[!is.na(vals)]
  se <- if (length(vals) > 1) stats::sd(vals) / sqrt(length(vals)) else NA_real_

  grp_df <- NULL
  if (!is.null(gcol)) {
    sp <- split(x$value, x[[gcol]])
    grp_df <- data.frame(
      group = names(sp),
      mean = vapply(sp, function(v) mean(as.numeric(v), na.rm = na.rm), numeric(1)),
      support = vapply(sp, length, integer(1)),
      stringsAsFactors = FALSE
    )
    names(grp_df)[1] <- gcol
  }

  new_tagged_statistic(
    value = mean(vals, na.rm = na.rm),
    stat_tag = "#mean",
    tags = attr(x, "tags"),
    source = attr(x, "provenance"),
    support = length(vals),
    uncertainty = se,
    derivation = attr(x, "derivation"),
    by_group = grp_df
  )
}

mean.observatory_expr <- function(x, ...) mean.world_frame(collect(x), ...)

sd <- function(x, na.rm = FALSE) UseMethod("sd")
sd.default <- function(x, na.rm = FALSE) stats::sd(x, na.rm = na.rm)

sd.world_frame <- function(x, na.rm = TRUE) {
  vals <- as.numeric(x$value)
  vals <- vals[!is.na(vals)]
  new_tagged_statistic(
    value = stats::sd(vals),
    stat_tag = "#sd",
    tags = attr(x, "tags"),
    source = attr(x, "provenance"),
    support = length(vals),
    derivation = attr(x, "derivation")
  )
}

quantile.world_frame <- function(x, probs = 0.95, na.rm = TRUE, ...) {
  vals <- as.numeric(x$value)
  vals <- vals[!is.na(vals)]
  qval <- as.numeric(stats::quantile(vals, probs = probs, na.rm = na.rm, names = FALSE))
  gcol <- .extract_group_col(x)
  grp_df <- NULL
  if (!is.null(gcol) && length(probs) == 1) {
    sp <- split(x$value, x[[gcol]])
    grp_df <- data.frame(
      group = names(sp),
      quantile = vapply(sp, function(v) as.numeric(stats::quantile(as.numeric(v), probs = probs, na.rm = na.rm)), numeric(1)),
      support = vapply(sp, length, integer(1)),
      stringsAsFactors = FALSE
    )
    names(grp_df)[1] <- gcol
    names(grp_df)[2] <- paste0("q", round(probs * 100))
  }
  new_tagged_statistic(
    value = qval,
    stat_tag = paste0("#q", round(probs[1] * 100)),
    tags = attr(x, "tags"),
    source = attr(x, "provenance"),
    support = length(vals),
    derivation = attr(x, "derivation"),
    by_group = grp_df
  )
}

quantile.observatory_expr <- function(x, probs = 0.95, ...) quantile.world_frame(collect(x), probs = probs, ...)

slope <- function(x) {
  wf <- .ensure_frame(x)
  if (nrow(wf) < 3) return(new_tagged_statistic(0, "#slope", attr(wf, "tags"), support = nrow(wf)))
  t_min <- (as.numeric(wf$timestamp) - min(as.numeric(wf$timestamp))) / 60000
  fit <- stats::lm(wf$value ~ t_min)
  sl <- unname(stats::coef(fit)[2])
  new_tagged_statistic(
    value = sl,
    stat_tag = "#slope",
    tags = attr(wf, "tags"),
    source = attr(wf, "provenance"),
    support = nrow(wf)
  )
}

distribution <- function(x) {
  wf <- .ensure_frame(x)
  vals <- as.numeric(wf$value)
  qs <- stats::quantile(vals, probs = c(0.05, 0.25, 0.5, 0.75, 0.9, 0.95, 0.99), na.rm = TRUE)
  out <- data.frame(
    quantile = names(qs),
    value = as.numeric(qs),
    stringsAsFactors = FALSE
  )
  new_world_frame(out, tags = c(attr(wf, "tags"), "#distribution"), provenance = attr(wf, "provenance"), semantic_type = "distribution")
}

summarize <- function(x) {
  wf <- .ensure_frame(x)
  gcol <- if ("service" %in% names(wf)) "service" else if ("metric" %in% names(wf)) "metric" else NULL
  if (is.null(gcol)) {
    vals <- as.numeric(wf$value)
    df <- data.frame(
      support = length(vals),
      mean = round(mean(vals, na.rm = TRUE), 4),
      median = round(stats::median(vals, na.rm = TRUE), 4),
      sd = round(stats::sd(vals, na.rm = TRUE), 4),
      q95 = round(as.numeric(stats::quantile(vals, 0.95, na.rm = TRUE)), 4),
      max = round(max(vals, na.rm = TRUE), 4)
    )
    return(new_world_frame(df, tags = attr(wf, "tags"), provenance = attr(wf, "provenance"), semantic_type = "summary"))
  }

  key <- paste(wf$metric, wf[[gcol]], sep = " | ")
  sp <- split(wf$value, key)
  rows <- lapply(names(sp), function(k) {
    v <- as.numeric(sp[[k]])
    parts <- strsplit(k, " \\\\| ")[[1]]
    data.frame(
      metric = parts[1],
      service = parts[2],
      support = length(v),
      mean = round(mean(v, na.rm = TRUE), 4),
      median = round(stats::median(v, na.rm = TRUE), 4),
      sd = round(stats::sd(v, na.rm = TRUE), 4),
      q95 = round(as.numeric(stats::quantile(v, 0.95, na.rm = TRUE)), 4),
      max = round(max(v, na.rm = TRUE), 4),
      stringsAsFactors = FALSE
    )
  })
  df <- do.call(rbind, rows)
  rownames(df) <- NULL
  new_world_frame(df, tags = attr(wf, "tags"), provenance = attr(wf, "provenance"), semantic_type = "summary")
}

summary.world_frame <- function(object, ...) summarize(object)
summary.observatory_expr <- function(object, ...) summarize(collect(object))

correlate <- function(x, target = NULL, lag = c(-15, 15)) {
  wf <- .ensure_frame(x)
  series_ids <- unique(wf$series_id)
  if (length(series_ids) < 2 && is.null(target)) {
    stop("correlate() needs at least 2 series in x or a target series")
  }
  tgt_df <- if (!is.null(target)) .ensure_frame(target) else wf[wf$series_id == series_ids[1], ]
  tgt_vals <- as.numeric(tgt_df$value)

  rows <- list()
  for (sid in series_ids) {
    sub <- wf[wf$series_id == sid, ]
    v <- as.numeric(sub$value)
    n <- min(length(tgt_vals), length(v))
    if (n < 5) next
    r <- suppressWarnings(stats::cor(tgt_vals[seq_len(n)], v[seq_len(n)], use = "complete.obs"))
    rows[[length(rows) + 1]] <- data.frame(
      series = sid,
      metric = sub$metric[1],
      service = sub$service[1],
      correlation = round(r, 4),
      support = n,
      stringsAsFactors = FALSE
    )
  }
  if (length(rows) == 0) {
    out <- data.frame(
      series = character(),
      metric = character(),
      service = character(),
      correlation = numeric(),
      support = integer(),
      stringsAsFactors = FALSE
    )
  } else {
    out <- do.call(rbind, rows)
    out <- out[order(-abs(out$correlation)), , drop = FALSE]
    rownames(out) <- NULL
  }
  new_world_frame(out, tags = c(attr(wf, "tags"), "#correlation"), provenance = attr(wf, "provenance"), semantic_type = "correlation")
}


# World Observation Constructors (Public Measurements, Forecasts, Revisions)

register_metric <- function(id, url, title = NULL, unit = NULL, frequency = NULL,
                            tags = NULL, countries = NULL, description = NULL) {
  id_str <- trimws(as.character(id)[1])
  url_str <- trimws(as.character(url)[1])
  if (!nzchar(id_str)) stop("register_metric() requires a non-empty metric id")
  if (!nzchar(url_str)) stop("register_metric() requires a non-empty url")

  payload <- list(id = id_str, url = url_str)
  if (!is.null(title)) payload$title <- as.character(title)[1]
  if (!is.null(unit)) payload$unit <- as.character(unit)[1]
  if (!is.null(frequency)) payload$frequency <- as.character(frequency)[1]
  if (!is.null(tags)) payload$tags <- as.list(as.character(tags))
  if (!is.null(countries)) payload$countries <- as.list(as.character(countries))
  if (!is.null(description)) payload$description <- as.character(description)[1]

  payload_json <- .obs_to_json(payload)
  cached <- .observatory_env$registered_metrics[[payload_json]]
  if (!is.null(cached)) {
    return(invisible(cached))
  }

  cond <- structure(
    list(
      message = paste0("__OBSERVATORY_REGISTER__:", payload_json),
      call = NULL,
      payload_json = payload_json
    ),
    class = c("observatory_register_metric", "error", "condition")
  )
  stop(cond)
}

measurements <- function(selector, datasource = NULL, start = NULL, end = NULL, step = NULL) {
  metrics(selector = selector, datasource = datasource, start = start, end = end, step = step)
}

forecasts <- function(selector = "#confidence", datasource = NULL, start = NULL, end = NULL, step = NULL) {
  metrics(selector = selector, datasource = datasource, start = start, end = end, step = step)
}

revisions <- function(selector = "#revision", datasource = NULL, start = NULL, end = NULL, step = NULL) {
  metrics(selector = selector, datasource = datasource, start = start, end = end, step = step)
}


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
`,te="https://rts.cognotik.com",ne=[{origin:"https://api.gdeltproject.org",prefix:"/proxy/gdelt"},{origin:"https://gamma-api.polymarket.com",prefix:"/proxy/polymarket"},{origin:"https://clob.polymarket.com",prefix:"/proxy/polymarket-clob"},{origin:"https://api.elections.kalshi.com",prefix:"/proxy/kalshi"},{origin:"https://query1.finance.yahoo.com",prefix:"/proxy/yahoo"},{origin:"https://stooq.com",prefix:"/proxy/stooq"},{origin:"https://api.manifold.markets",prefix:"/proxy/manifold"}];function re(r,e){if(!e)return r;const n=e.replace(/\/+$/,""),a=ne.find(m=>r.startsWith(m.origin));return a?`${n}${a.prefix}${r.slice(a.origin.length)}`:r}function se(r,e){return e?async(n,a)=>{const m=typeof n=="string"?n:n instanceof URL?n.toString():n.url,f=re(m,e);return r(f!==m?f:n,a)}:r}const ae=()=>Promise.reject(new Error("Network data fetches are disabled in this embedded R sandbox (offline mode)."));function oe(r={}){const e=r.allowNetwork!==!1,n=r.defaultDatasource??"prom-prod",a=r.proxyBaseUrl!==void 0?r.proxyBaseUrl:typeof window<"u"?te:"",m=r.fetchImpl??globalThis.fetch.bind(globalThis),f=new H,b=new W({fetchImpl:e?se(m,a):ae}),o=new Map;return{async registerMetricByUrl(d){if(!e)throw new Error("register_metric() requires network access, which is disabled in this embedded sandbox.");return b.registerMetricByUrl(d)},async executePlan(d){const[l,g]=await Promise.all([f.listMetricCatalog(),b.listDatasets()]),p=G(d.ast,{catalog:l,datasets:g,tags:[],defaultDatasource:n,defaultStart:d.start??"now-5y",defaultEnd:d.end??"now",defaultStep:d.step??"30s"});if(p.mode==="events"){const u=p.pushedQueries[0],w=[...await b.queryEvents({selector:u?.metricName??"*",start:u?.start??d.start??"now-6h",end:u?.end??d.end??"now"})].sort(($,v)=>v.start.localeCompare($.start)),y={id:`wf_${p.cacheKey}`,schema:[{name:"timestamp",type:"timestamp"},{name:"time",type:"string"},{name:"title",type:"string"},{name:"tags",type:"string"},{name:"severity",type:"number"},{name:"probability",type:"number"}],rows:w.map($=>({timestamp:Date.parse($.start),time:$.start,title:$.title,tags:$.tags.join(", "),severity:$.severity??.5,probability:$.probability})),tags:p.resolvedTags,scope:{},source:{id:K(),source:[{kind:"demo-synthetic",query:u?.promql??"events(*)"}],expressionId:p.cacheKey,expressionVersion:"1",evaluatedAt:new Date().toISOString(),runtimeVersion:"0.1.0",parameters:{}},derivation:d.ast,semanticType:"event_frame",diagnostics:p.diagnostics};return{plan:p,worldFrame:y,registers:[],baselines:[],detections:[],events:w}}const h=[],_=await Promise.all(p.pushedQueries.map(async u=>{const N=performance.now();if(u.datasetId){const w=g.find(i=>i.id===u.datasetId),y=`ds:${u.datasetId}:${u.start}:${u.end}`,$=Date.now(),v=o.get(y);if(v&&v.expiresAt>$&&v.value){const i=v.value.series.reduce((T,U)=>T+U.samples.length,0);return h.push({datasetId:u.datasetId,adapter:w?.adapter??"catalog",url:w?.sourceUrl??u.promql,operation:"cache-hit (memory)",cacheStatus:"hit",cacheKey:y,cacheTtlSeconds:300,seriesCount:v.value.series.length,sampleCount:i,durationMs:Math.round(performance.now()-N)}),v.value}const E=await b.queryDataset({selector:u.metricName,datasetId:u.datasetId,start:u.start,end:u.end,step:u.step});if(E){o.set(y,{value:E,expiresAt:$+3e5});const i=E.series.reduce((T,U)=>T+U.samples.length,0);return h.push({datasetId:u.datasetId,adapter:w?.adapter??"catalog",url:w?.sourceUrl??u.promql,operation:w?.adapter==="synthetic"?"synthetic-local":"dataset-query",cacheStatus:"miss",cacheKey:y,cacheTtlSeconds:300,seriesCount:E.series.length,sampleCount:i,durationMs:Math.round(performance.now()-N)}),E}}return p.mode==="traceql"?f.queryTraceMetrics({expr:u.promql,datasource:u.datasource,start:u.start,end:u.end,step:u.step}):f.queryMetrics({expr:u.promql,datasource:u.datasource,start:u.start,end:u.end,step:u.step})})),C=Y(_,p),x=_.flatMap(u=>u.series),A=x.map(u=>J(u,d.start??"1h")),F=d.includeBaseline===!1?[]:x.map(u=>Q(u)),M=d.detector??{kind:"robust_zscore",threshold:2.5},k=d.includeDetections===!1?[]:x.flatMap(u=>X(u,M,{monitorId:`embed_${p.cacheKey}`}));return{plan:p,worldFrame:C,registers:A,baselines:F,detections:k,loadEvents:h}}}}function S(r){return JSON.stringify(r)}function ie(r){const e=document.createElement("canvas");e.width=r.width,e.height=r.height;const n=e.getContext("2d");return n&&n.drawImage(r,0,0),e.toDataURL("image/png")}function z(r){const e=r.cacheStatus==="hit"?`HIT (key=${r.cacheKey??"n/a"})`:r.cacheStatus==="miss"?`MISS -> stored (key=${r.cacheKey??"n/a"})`:"BYPASS";return`[data-load] ${r.datasetId} (${r.adapter}) | op=${r.operation} | cache=${e} | series=${r.seriesCount} samples=${r.sampleCount} | ${r.durationMs}ms`}function le(r,e){const n=e.schema.map(o=>o.name),a=n.map(o=>{const d=e.schema.find(p=>p.name===o),l=e.rows.map(p=>p[o]);if(d?.type==="number"||d?.type==="timestamp"){const p=l.map(h=>h==null||Number.isNaN(Number(h))?"NA_real_":String(Number(h)));return`${o} = c(${p.join(",")})`}if(d?.type==="boolean"){const p=l.map(h=>h?"TRUE":"FALSE");return`${o} = c(${p.join(",")})`}const g=l.map(p=>p==null?"NA_character_":S(String(p)));return`${o} = c(${g.join(",")})`}),m=e.tags.length>0?`c(${e.tags.map(S).join(",")})`:"character()",f=n.length>0?e.schema.map(o=>o.type==="number"||o.type==="timestamp"?`${o.name} = numeric()`:o.type==="boolean"?`${o.name} = logical()`:`${o.name} = character()`).join(", "):"timestamp = numeric(), time = character(), metric = character(), series_id = character(), value = numeric()";return`
local({
  .df <- ${e.rows.length>0?`data.frame(${a.join(", ")}, stringsAsFactors = FALSE)`:`data.frame(${f}, stringsAsFactors = FALSE)`}
  .wf <- new_world_frame(
    .df,
    tags = ${m},
    provenance = list(id = ${S(e.source.id)}, evaluatedAt = ${S(e.source.evaluatedAt)}),
    semantic_type = ${S(e.semanticType)}
  )
  .observatory_env$cache[[${S(r)}]] <- .wf
})
`}function ce(r){return r==="dark"?{bg:"#16151d",fg:"#e6e0d3",axis:"#a9a2b3",main:"#f3eee4"}:{bg:"#fffdf8",fg:"#25222c",axis:"#5f5968",main:"#1e1b24"}}class de{webR=null;status="idle";lastError;initPromise=null;listeners=new Set;runtime;includeObservatory;webrBaseUrl;defaultStart;defaultEnd;evalChain=Promise.resolve();constructor(e={}){this.includeObservatory=e.includeObservatory!==!1,this.webrBaseUrl=e.webrBaseUrl,this.defaultStart=e.defaultStart??"now-5y",this.defaultEnd=e.defaultEnd??"now",this.runtime=e.runtime??oe({allowNetwork:e.allowNetwork})}getStatus(){return{status:this.status,error:this.lastError}}subscribe(e){return this.listeners.add(e),e(this.status,this.lastError),()=>{this.listeners.delete(e)}}setStatus(e,n){this.status=e,this.lastError=n;for(const a of this.listeners)a(e,n)}async init(){if(this.status!=="ready")return this.initPromise?this.initPromise:(this.initPromise=(async()=>{try{this.setStatus("loading");const n={channelType:typeof globalThis.crossOriginIsolated=="boolean"&&globalThis.crossOriginIsolated?B.SharedArrayBuffer:B.PostMessage};this.webrBaseUrl!==void 0&&this.webrBaseUrl!==""&&(n.baseUrl=this.webrBaseUrl);const a=new Z(n);await a.init(),this.includeObservatory&&(await a.evalRVoid(ee),await a.evalRVoid(`time_window <- ${S(this.defaultStart)}; time_window_end <- ${S(this.defaultEnd)}; .observatory_env$default_start <- ${S(this.defaultStart)}; .observatory_env$default_end <- ${S(this.defaultEnd)}`)),this.webR=a,this.setStatus("ready")}catch(e){const n=e instanceof Error?e.message:String(e);throw this.setStatus("error",n),this.initPromise=null,e}})(),this.initPromise)}evaluate(e,n={}){const a=this.evalChain.then(()=>this.evaluateInternal(e,n),()=>this.evaluateInternal(e,n));return this.evalChain=a.catch(()=>{}),a}async evaluateInternal(e,n){const a=performance.now();if(await this.init(),!this.webR)throw new Error("webR failed to initialize");const m=n.start??this.defaultStart,f=n.end??this.defaultEnd,b=n.theme??"light",o=ce(b),d=n.plotWidth??720,l=n.plotHeight??380;this.includeObservatory&&await this.webR.evalRVoid(`time_window <- ${S(m)}; time_window_end <- ${S(f)}; .observatory_env$default_start <- ${S(m)}; .observatory_env$default_end <- ${S(f)}; .observatory_env$cache <- list(); .observatory_env$registered_metrics <- list(); .observatory_env$last_frame <- NULL; .observatory_env$last_expr <- NULL`),await this.webR.evalRVoid(`setHook("before.plot.new", function() { par(bg = ${S(o.bg)}, fg = ${S(o.fg)}, col.axis = ${S(o.axis)}, col.lab = ${S(o.fg)}, col.main = ${S(o.main)}, col.sub = ${S(o.axis)}) }, action = "replace")`);const g=[],p=[],h=[],_=[],C=[],x=[],A=32,F=new Set,M=new Set;for(let k=0;k<=A;k++){const u=await new this.webR.Shelter;try{const N=await u.captureR(e,{withAutoprint:!0,captureStreams:!0,captureConditions:!0,captureGraphics:{width:d,height:l,bg:o.bg}}),w=N.output.filter(i=>i.type==="stdout").map(i=>String(i.data)).join(`
`),y=N.output.filter(i=>i.type==="stderr").map(i=>String(i.data)).join(`
`),$=(N.images??[]).map(i=>ie(i));let v;if(this.includeObservatory){try{const i=await this.webR.evalRString(`
              local({
                lf <- .observatory_env$last_frame
                if (is.null(lf) || !is.data.frame(lf)) return("")
                n <- min(nrow(lf), 250)
                sub <- lf[seq_len(n), , drop = FALSE]
                rows <- lapply(seq_len(nrow(sub)), function(i) {
                  as.list(sub[i, , drop = FALSE])
                })
                .obs_to_json(list(
                  columns = as.list(names(sub)),
                  rows = rows,
                  tags = as.list(attr(lf, "tags") %||% character()),
                  semanticType = attr(lf, "semantic_type") %||% "table"
                ))
              })
            `);i&&(v=JSON.parse(i))}catch{}if(g.length===0)try{const i=await this.webR.evalRString(`
                local({
                  le <- .observatory_env$last_expr
                  if (is.null(le)) "" else .obs_to_json(le$ast)
                })
              `);if(i&&!F.has(i)){const T=JSON.parse(i),U=await this.runtime.executePlan({ast:T,start:m,end:f,includeBaseline:!0,includeDetections:!0});g.push(U.worldFrame),p.push(U.plan),h.push(...U.registers),_.push(...U.baselines),C.push(...U.detections);for(const c of U.loadEvents??[])x.push(z(c))}}catch{}}return{stdout:x.length>0?`${x.join(`
`)}${w?`

${w}`:""}`:w,stderr:y,plots:$,dataframe:v,worldFrames:g,plans:p,registers:h,baselines:_,detections:C,durationMs:Math.round(performance.now()-a)}}catch(N){const w=N instanceof Error?N.message:String(N),y=w.indexOf("__OBSERVATORY_REGISTER__:");if(this.includeObservatory&&y!==-1&&k<A){const v=w.slice(y+25).split(`
`)[0]?.trim()??"";if(M.has(v))return{stdout:x.join(`
`),stderr:"",error:"Registration loop detected for register_metric() call",plots:[],worldFrames:g,plans:p,registers:h,baselines:_,detections:C,durationMs:Math.round(performance.now()-a)};M.add(v);try{const E=JSON.parse(v),i=await this.runtime.registerMetricByUrl(E);x.push(`[register_metric] ${i.dataset.id} | status=${i.status}`),await this.webR.evalRVoid(`local({ .observatory_env$registered_metrics[[${S(v)}]] <- list(id = ${S(i.dataset.id)}, url = ${S(i.url)}, status = ${S(i.status)}) })`);continue}catch(E){const i=E instanceof Error?E.message:String(E);return{stdout:x.join(`
`),stderr:"",error:i,plots:[],worldFrames:g,plans:p,registers:h,baselines:_,detections:C,durationMs:Math.round(performance.now()-a)}}}const $=w.indexOf("__OBSERVATORY_FETCH__:");if(this.includeObservatory&&$!==-1&&k<A){const v=w.slice($+22).split(`
`)[0]?.trim()??"";if(F.has(v))return{stdout:x.join(`
`),stderr:"",error:"Materialization loop detected for expression AST",plots:[],worldFrames:g,plans:p,registers:h,baselines:_,detections:C,durationMs:Math.round(performance.now()-a)};F.add(v);const E=JSON.parse(v),i=await this.runtime.executePlan({ast:E,start:m,end:f,includeBaseline:!0,includeDetections:!0});g.push(i.worldFrame),p.push(i.plan),h.push(...i.registers),_.push(...i.baselines),C.push(...i.detections);for(const T of i.loadEvents??[])x.push(z(T));await this.webR.evalRVoid(le(v,i.worldFrame));continue}return{stdout:x.join(`
`),stderr:"",error:w,plots:[],worldFrames:g,plans:p,registers:h,baselines:_,detections:C,durationMs:Math.round(performance.now()-a)}}finally{await u.purge()}}return{stdout:x.join(`
`),stderr:"",error:"Exceeded maximum telemetry fetch passes",plots:[],worldFrames:g,plans:p,registers:h,baselines:_,detections:C,durationMs:Math.round(performance.now()-a)}}}let O=null;function ue(r={}){return O||(O=new de(r)),O}const pe=["#0f6b5f","#b0802a","#3b6ea5","#b4441c","#7a4b94","#2e8540"],me=["#57c0ac","#e2b24c","#6ea8e5","#ef7c55","#b88ad6","#5dc476"],fe="http://www.w3.org/2000/svg";function j(r,e){const n=document.createElementNS(fe,r);for(const[a,m]of Object.entries(e))n.setAttribute(a,String(m));return n}function he(r,e){const n=new Date(r);return Number.isNaN(n.getTime())?"":e>365*864e5?`${n.getUTCFullYear()}-${String(n.getUTCMonth()+1).padStart(2,"0")}`:e>2*864e5?`${n.getUTCMonth()+1}/${n.getUTCDate()}`:`${String(n.getUTCHours()).padStart(2,"0")}:${String(n.getUTCMinutes()).padStart(2,"0")}`}function P(r){if(!Number.isFinite(r))return"—";const e=Math.abs(r);return e>=1e6?`${(r/1e6).toFixed(2)}M`:e>=1e3?`${(r/1e3).toFixed(1)}k`:e>=100?r.toFixed(1):e>=1?r.toFixed(2):r.toPrecision(3)}function ve(r,e={}){const n=new Map;for(const c of r.rows){const t=typeof c.timestamp=="number"?c.timestamp:Number(c.timestamp),s=typeof c.value=="number"?c.value:Number(c.value);if(!Number.isFinite(t)||!Number.isFinite(s))continue;const R=String(c.series_id??c.metric??"series");let L=n.get(R);L||(L=[],n.set(R,L)),L.push({t,v:s})}if(n.size===0)return null;let a=1/0,m=-1/0,f=1/0,b=-1/0;for(const c of n.values()){c.sort((t,s)=>t.t-s.t);for(const t of c)t.t<a&&(a=t.t),t.t>m&&(m=t.t),t.v<f&&(f=t.v),t.v>b&&(b=t.v)}const o=e.baselines??[];for(const c of o)for(const t of c.points)Number.isFinite(t.lower95)&&t.lower95<f&&(f=t.lower95),Number.isFinite(t.upper95)&&t.upper95>b&&(b=t.upper95);if(!Number.isFinite(a)||!Number.isFinite(f))return null;if(m===a&&(m=a+1),b===f){const c=Math.abs(f)*.1||1;f-=c,b+=c}else{const c=(b-f)*.08;f-=c,b+=c}const d=720,l=e.height??240,g=56,p=16,h=14,_=28,C=d-g-p,x=l-h-_,A=c=>g+(c-a)/(m-a)*C,F=c=>h+x-(c-f)/(b-f)*x,M=e.dark===!0,k=M?me:pe,u=M?"#2f2c38":"#e0d7c7",N=M?"#9c94a5":"#706979",w=document.createElement("div");w.className="rts-chart-wrap";const y=j("svg",{viewBox:`0 0 ${d} ${l}`,class:"rts-chart-svg",role:"img","aria-label":`Time series chart (${n.size} series)`}),$=4;for(let c=0;c<=$;c++){const t=c/$,s=f+(b-f)*(1-t),R=h+x*t;y.appendChild(j("line",{x1:g,x2:d-p,y1:R,y2:R,stroke:u,"stroke-width":1}));const L=j("text",{x:g-8,y:R+4,"text-anchor":"end",fill:N,"font-size":11,"font-family":"ui-monospace, Menlo, Consolas, monospace"});L.textContent=P(s),y.appendChild(L)}const v=4,E=m-a;for(let c=0;c<=v;c++){const t=c/v,s=a+E*t,R=g+C*t,L=j("text",{x:R,y:l-8,"text-anchor":c===0?"start":c===v?"end":"middle",fill:N,"font-size":11,"font-family":"ui-monospace, Menlo, Consolas, monospace"});L.textContent=he(s,E),y.appendChild(L)}const i=o[0];if(i&&i.points.length>1){const c=i.points.map(s=>`${A(s.timestamp).toFixed(1)},${F(s.upper95).toFixed(1)}`),t=[...i.points].reverse().map(s=>`${A(s.timestamp).toFixed(1)},${F(s.lower95).toFixed(1)}`);y.appendChild(j("polygon",{points:[...c,...t].join(" "),fill:k[0]??"#0f6b5f","fill-opacity":M?.14:.12}))}const T=[...n.entries()];T.forEach(([,c],t)=>{const s=k[t%k.length]??"#0f6b5f",R=c.map((L,q)=>`${q===0?"M":"L"}${A(L.t).toFixed(1)},${F(L.v).toFixed(1)}`).join(" ");y.appendChild(j("path",{d:R,fill:"none",stroke:s,"stroke-width":2,"stroke-linejoin":"round","stroke-linecap":"round"}))});const U=e.detections??[];for(const c of U.slice(0,60)){const t=Date.parse(c.start);if(!Number.isFinite(t)||t<a||t>m)continue;const s=A(t).toFixed(1);y.appendChild(j("line",{x1:s,x2:s,y1:h,y2:h+x,stroke:M?"#ef7c55":"#b4441c","stroke-width":1.5,"stroke-dasharray":"3 3","stroke-opacity":.75}))}if(w.appendChild(y),T.length>0){const c=document.createElement("div");if(c.className="rts-chart-legend",T.slice(0,8).forEach(([t],s)=>{const R=document.createElement("span");R.className="rts-legend-item";const L=document.createElement("span");L.className="rts-legend-swatch",L.style.background=k[s%k.length]??"#0f6b5f";const q=document.createElement("span");q.textContent=t,R.append(L,q),c.appendChild(R)}),U.length>0){const t=document.createElement("span");t.className="rts-legend-item rts-legend-anomaly",t.textContent=`● ${U.length} anomal${U.length===1?"y":"ies"}`,c.appendChild(t)}w.appendChild(c)}return w}function ge(r,e,n=50){const a=document.createElement("div");a.className="rts-table-wrap";const m=document.createElement("table");m.className="rts-table";const f=document.createElement("thead"),b=document.createElement("tr");for(const l of r){const g=document.createElement("th");g.textContent=l,b.appendChild(g)}f.appendChild(b),m.appendChild(f);const o=document.createElement("tbody"),d=e.slice(0,n);for(const l of d){const g=document.createElement("tr");for(const p of r){const h=document.createElement("td"),_=l[p];_==null?(h.textContent="NA",h.className="rts-na"):typeof _=="number"?(h.textContent=Number.isInteger(_)?String(_):P(_),h.className="rts-num"):h.textContent=String(_),g.appendChild(h)}o.appendChild(g)}if(m.appendChild(o),a.appendChild(m),e.length>n){const l=document.createElement("div");l.className="rts-table-note",l.textContent=`Showing ${n} of ${e.length} rows`,a.appendChild(l)}return a}const I=`
.rts-embed {
  --rts-bg: #fffdf8;
  --rts-surface: #f5f0e6;
  --rts-border: #e0d7c7;
  --rts-border-strong: #cbbfa9;
  --rts-text: #25222c;
  --rts-muted: #706979;
  --rts-accent: #0f6b5f;
  --rts-on-accent: #ffffff;
  --rts-warn: #b0802a;
  --rts-bad: #b4441c;
  --rts-bad-soft: #f7e0d5;
  --rts-code-bg: #fbf8f2;
  font: 13.5px/1.45 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  color: var(--rts-text);
  background: var(--rts-bg);
  border: 1px solid var(--rts-border);
  border-radius: 10px;
  overflow: hidden;
  box-sizing: border-box;
}
.rts-embed[data-theme='dark'] {
  --rts-bg: #16151d;
  --rts-surface: #1f1d28;
  --rts-border: #2f2c38;
  --rts-border-strong: #443f4f;
  --rts-text: #e6e0d3;
  --rts-muted: #9c94a5;
  --rts-accent: #57c0ac;
  --rts-on-accent: #10201d;
  --rts-warn: #d9a84e;
  --rts-bad: #ef7c55;
  --rts-bad-soft: #3b211a;
  --rts-code-bg: #121118;
}
.rts-embed * { box-sizing: border-box; }
.rts-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 11px;
  background: var(--rts-surface);
  border-bottom: 1px solid var(--rts-border);
  flex-wrap: wrap;
}
.rts-header-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.rts-badge {
  font: 700 10.5px/1 ui-monospace, Menlo, Consolas, monospace;
  letter-spacing: 0.04em;
  padding: 3px 6px;
  border-radius: 5px;
  background: var(--rts-accent);
  color: var(--rts-on-accent);
}
.rts-title {
  font-weight: 600;
  font-size: 13px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.rts-status {
  font-size: 11.5px;
  color: var(--rts-muted);
}
.rts-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}
.rts-btn {
  font: 500 12px/1.2 inherit;
  padding: 4px 10px;
  border-radius: 6px;
  border: 1px solid var(--rts-border-strong);
  background: var(--rts-bg);
  color: var(--rts-text);
  cursor: pointer;
}
.rts-select {
  font: 500 12px/1.2 inherit;
  padding: 3px 6px;
  border-radius: 6px;
  border: 1px solid var(--rts-border-strong);
  background: var(--rts-bg);
  color: var(--rts-text);
  cursor: pointer;
}
.rts-btn:hover:not(:disabled) {
  border-color: var(--rts-accent);
  color: var(--rts-accent);
}
.rts-btn:disabled {
  opacity: 0.55;
  cursor: default;
}
.rts-btn-primary {
  background: var(--rts-accent);
  border-color: var(--rts-accent);
  color: var(--rts-on-accent);
}
.rts-btn-primary:hover:not(:disabled) {
  opacity: 0.9;
  color: var(--rts-on-accent);
}
.rts-code-panel {
  border-bottom: 1px solid var(--rts-border);
  background: var(--rts-code-bg);
}
.rts-code-panel[hidden] { display: none; }
.rts-textarea {
  display: block;
  width: 100%;
  min-height: 92px;
  max-height: 360px;
  padding: 10px 12px;
  border: 0;
  background: transparent;
  color: var(--rts-text);
  font: 12.5px/1.5 ui-monospace, Menlo, Consolas, monospace;
  resize: vertical;
  outline: none;
  tab-size: 2;
}
.rts-code-pre {
  margin: 0;
  padding: 10px 12px;
  overflow-x: auto;
  font: 12.5px/1.5 ui-monospace, Menlo, Consolas, monospace;
}
.rts-output {
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.rts-empty {
  color: var(--rts-muted);
  font-size: 12.5px;
  padding: 4px 0;
}
.rts-error {
  margin: 0;
  padding: 8px 10px;
  border-radius: 7px;
  background: var(--rts-bad-soft);
  color: var(--rts-bad);
  font: 12px/1.45 ui-monospace, Menlo, Consolas, monospace;
  white-space: pre-wrap;
  word-break: break-word;
}
.rts-plots {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.rts-plot-img {
  display: block;
  max-width: 100%;
  height: auto;
  border-radius: 6px;
  border: 1px solid var(--rts-border);
}
.rts-chart-wrap {
  border: 1px solid var(--rts-border);
  border-radius: 7px;
  padding: 6px 8px;
  background: var(--rts-bg);
}
.rts-chart-svg {
  display: block;
  width: 100%;
  height: auto;
}
.rts-chart-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  padding: 4px 4px 2px;
  font-size: 11.5px;
  color: var(--rts-muted);
}
.rts-legend-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.rts-legend-swatch {
  width: 9px;
  height: 9px;
  border-radius: 2px;
  display: inline-block;
}
.rts-legend-anomaly {
  color: var(--rts-bad);
  font-weight: 600;
}
.rts-table-wrap {
  overflow-x: auto;
  border: 1px solid var(--rts-border);
  border-radius: 7px;
}
.rts-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}
.rts-table th, .rts-table td {
  padding: 5px 8px;
  border-bottom: 1px solid var(--rts-border);
  text-align: left;
  white-space: nowrap;
}
.rts-table thead th {
  background: var(--rts-surface);
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  color: var(--rts-muted);
}
.rts-table td.rts-num {
  font-family: ui-monospace, Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums;
}
.rts-table td.rts-na {
  color: var(--rts-muted);
  font-style: italic;
}
.rts-table-note {
  padding: 4px 8px;
  font-size: 11px;
  color: var(--rts-muted);
  background: var(--rts-surface);
}
.rts-console {
  margin: 0;
  padding: 8px 10px;
  border-radius: 7px;
  background: var(--rts-code-bg);
  border: 1px solid var(--rts-border);
  font: 12px/1.45 ui-monospace, Menlo, Consolas, monospace;
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 320px;
  overflow: auto;
}
.rts-stderr {
  border-color: var(--rts-warn);
}
`;function be(r){if(r instanceof ShadowRoot){if(!r.querySelector("style[data-rts-embed]")){const n=document.createElement("style");n.setAttribute("data-rts-embed",""),n.textContent=I,r.prepend(n)}return}const e=r.ownerDocument;if(e&&!e.head.querySelector("style[data-rts-embed]")){const n=e.createElement("style");n.setAttribute("data-rts-embed",""),n.textContent=I,e.head.appendChild(n)}}function V(r,e){be(r);const n=e.code;let a=n,m=e.start??"now-5y",f=e.theme??"light";const b=e.mode??"auto",o=e.editable!==!1;let d=e.showCode??b==="manual",l=null,g=!1;const p=e.engine??ue({allowNetwork:e.allowNetwork,webrBaseUrl:e.webrBaseUrl,defaultStart:e.start,defaultEnd:e.end}),h=document.createElement("div");h.className="rts-embed",h.dataset.theme=f;const _=document.createElement("div");_.className="rts-header";const C=document.createElement("div");C.className="rts-header-left";const x=document.createElement("span");x.className="rts-badge",x.textContent="R";const A=document.createElement("span");A.className="rts-title",A.textContent=e.title??"R Component";const F=document.createElement("span");F.className="rts-status",F.setAttribute("aria-live","polite"),C.append(x,A,F);const M=document.createElement("div");M.className="rts-actions";const k=document.createElement("select");k.className="rts-select",k.title="Observatory time_window",k.setAttribute("aria-label","Time window");const u=["now-5y","now-1y","now-90d","now-30d","now-7d","now-24h","now-6h","now-1h"];u.includes(m)||u.unshift(m);for(const t of u){const s=document.createElement("option");s.value=t,s.textContent=t.replace(/^now-/,""),t===m&&(s.selected=!0),k.appendChild(s)}k.addEventListener("change",()=>{m=k.value,c()});const N=document.createElement("button");N.type="button",N.className="rts-btn",N.textContent=d?"Hide code":"Code";const w=document.createElement("button");w.type="button",w.className="rts-btn",w.textContent="Reset",w.hidden=!0;const y=document.createElement("button");y.type="button",y.className="rts-btn rts-btn-primary",y.textContent="Run",M.append(k,N,w,y),_.append(C,M);const $=document.createElement("div");$.className="rts-code-panel",$.hidden=!d;let v=null,E=null;if(o){v=document.createElement("textarea"),v.className="rts-textarea",v.spellcheck=!1,v.setAttribute("aria-label","R source code"),v.value=a;const t=Math.max(3,Math.min(18,a.split(`
`).length+1));v.rows=t,v.addEventListener("input",()=>{a=v?.value??"",w.hidden=a===n}),v.addEventListener("keydown",s=>{(s.ctrlKey||s.metaKey)&&s.key==="Enter"&&(s.preventDefault(),c())}),$.appendChild(v)}else E=document.createElement("pre"),E.className="rts-code-pre",E.textContent=a,$.appendChild(E);const i=document.createElement("div");i.className="rts-output";const T=t=>{F.textContent=t,e.onStatus?.(t)},U=t=>{if(i.replaceChildren(),t.error){const s=document.createElement("pre");s.className="rts-error",s.textContent=t.error,i.appendChild(s)}if(t.plots.length>0){const s=document.createElement("div");s.className="rts-plots";for(const[R,L]of t.plots.entries()){const q=document.createElement("img");q.className="rts-plot-img",q.src=L,q.alt=`${e.title??"R"} plot ${R+1}`,s.appendChild(q)}i.appendChild(s)}if(t.plots.length===0&&t.worldFrames.length>0){const s=t.worldFrames[t.worldFrames.length-1];if(s){const R=ve(s,{baselines:t.baselines,detections:t.detections,dark:f==="dark"});R&&i.appendChild(R)}}if(t.dataframe&&t.dataframe.columns.length>0&&t.dataframe.rows.length>0&&i.appendChild(ge(t.dataframe.columns,t.dataframe.rows)),t.stdout.trim()!==""){const s=document.createElement("pre");s.className="rts-console",s.textContent=t.stdout,i.appendChild(s)}if(t.stderr.trim()!==""){const s=document.createElement("pre");s.className="rts-console rts-stderr",s.textContent=t.stderr,i.appendChild(s)}if(i.childNodes.length===0){const s=document.createElement("div");s.className="rts-empty",s.textContent="Completed with no printed output.",i.appendChild(s)}},c=async()=>{y.disabled=!0;const t=p.getStatus().status;T(t==="ready"?"Running…":"Loading WebR…");try{const s=await p.evaluate(a,{start:m,end:e.end,theme:f,plotWidth:e.plotWidth,plotHeight:e.plotHeight});return g||(l=s,U(s),T(s.error?`Error (${s.durationMs}ms)`:`Ran in ${s.durationMs}ms`),e.onResult?.(s)),s}catch(s){const L={stdout:"",stderr:"",error:s instanceof Error?s.message:String(s),plots:[],worldFrames:[],plans:[],registers:[],baselines:[],detections:[],durationMs:0};return g||(l=L,U(L),T("Error"),e.onResult?.(L)),L}finally{g||(y.disabled=!1)}};if(N.addEventListener("click",()=>{d=!d,$.hidden=!d,N.textContent=d?"Hide code":"Code"}),w.addEventListener("click",()=>{a=n,v&&(v.value=n),w.hidden=!0}),y.addEventListener("click",()=>{c()}),h.append(_,$,i),r.appendChild(h),b==="auto"){const t=document.createElement("div");t.className="rts-empty",t.textContent="Initializing R (WebR)…",i.appendChild(t),c()}else{const t=document.createElement("div");t.className="rts-empty",t.textContent="Press Run to execute this R component in WebR.",i.appendChild(t),T("Ready")}return{run:c,setCode(t,s=!1){a=t,v&&(v.value=t),E&&(E.textContent=t),w.hidden=a===n,s&&c()},getCode(){return a},setTheme(t){f=t,h.dataset.theme=f,l&&U(l)},getResult(){return l},destroy(){g=!0,h.remove()}}}const we=typeof HTMLElement<"u"?HTMLElement:class{};class _e extends we{static observedAttributes=["title","mode","theme","window","show-code","editable","allow-network"];mounted=null;explicitSource;shadow;constructor(){super(),this.shadow=this.attachShadow({mode:"open"})}get source(){return this.mounted?.getCode()??this.explicitSource??this.textContent?.trim()??""}set source(e){this.explicitSource=e,this.mounted&&this.mounted.setCode(e,this.getAttribute("mode")!=="manual")}get result(){return this.mounted?.getResult()??null}run(){return this.mounted||this.mountNow(),this.mounted.run()}connectedCallback(){this.mounted||this.mountNow()}disconnectedCallback(){this.mounted?.destroy(),this.mounted=null}attributeChangedCallback(e,n,a){this.mounted&&e==="theme"&&this.mounted.setTheme(a==="dark"?"dark":"light")}mountNow(){const e=this.explicitSource??this.textContent?.trim()??"",a=this.getAttribute("mode")==="manual"?"manual":"auto",m=this.getAttribute("theme"),f=m==="dark"?"dark":m==="light"?"light":typeof matchMedia=="function"&&matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light",b=this.getAttribute("show-code"),o=b===null?void 0:b!=="false"&&b!=="0"&&b!=="hide",d=this.getAttribute("editable"),l=d===null?!0:d!=="false"&&d!=="0",g=this.getAttribute("allow-network"),p=g===null?!0:g!=="false"&&g!=="0",h=this.getAttribute("webr-base-url")??void 0,_=this.getAttribute("window")??void 0,C=this.getAttribute("title")??void 0;this.mounted=V(this.shadow,{code:e,title:C,mode:a,theme:f,showCode:o,editable:l,allowNetwork:p,webrBaseUrl:h,start:_,onResult:x=>{this.dispatchEvent(new CustomEvent("rts-result",{detail:x,bubbles:!0,composed:!0}))},onStatus:x=>{this.dispatchEvent(new CustomEvent("rts-status",{detail:{status:x},bubbles:!0,composed:!0}))}})}}function xe(r="observatory-r"){typeof customElements<"u"&&!customElements.get(r)&&customElements.define(r,_e)}function ye(r){const e=new URLSearchParams(r),n=e.get("code")??void 0,a=e.get("title")??void 0,m=e.get("mode"),f=m==="manual"?"manual":m==="auto"?"auto":void 0,b=e.get("theme"),o=b==="dark"?"dark":b==="light"?"light":void 0,d=e.get("showCode")??e.get("codeView"),l=d===null?void 0:d==="true"||d==="1"||d==="show",g=e.get("editable"),p=g===null?void 0:g!=="false"&&g!=="0",h=e.get("window")??e.get("start")??void 0,_=e.get("allowNetwork")==="true"?!0:void 0;return{code:n,title:a,mode:f,theme:o,showCode:l,editable:p,start:h,allowNetwork:_}}function $e(r){let e=null,n=null;const a=o=>{typeof window<"u"&&window.parent&&window.parent!==window&&window.parent.postMessage(o,"*")},m=()=>{const o=Math.ceil(r.getBoundingClientRect().height);a({type:"rts-size",height:o})},f=o=>{e?.destroy(),n?.disconnect(),r.replaceChildren();const d=o.theme??"light";document.documentElement.dataset.theme=d,document.documentElement.style.colorScheme=d,e=V(r,{code:o.code,title:o.title,mode:o.mode,theme:d,showCode:o.showCode,editable:o.editable,start:o.start,end:o.end,allowNetwork:o.allowNetwork,webrBaseUrl:o.webrBaseUrl,onResult:l=>{a({type:"rts-result",durationMs:l.durationMs,plotCount:l.plots.length,hasError:!!l.error,error:l.error}),m()}}),typeof ResizeObserver<"u"&&(n=new ResizeObserver(m),n.observe(r)),m()};if(typeof window<"u"&&window.location.search){const o=ye(window.location.search);o.code!==void 0&&f({code:o.code,title:o.title,mode:o.mode,theme:o.theme,showCode:o.showCode,editable:o.editable,start:o.start,allowNetwork:o.allowNetwork})}const b=o=>{if(typeof window<"u"&&o.source!==window.parent)return;const d=o.data;if(typeof d!="object"||d===null)return;const l=d;l.type==="rts-render"&&typeof l.code=="string"&&f({code:l.code,title:typeof l.title=="string"?l.title:void 0,mode:l.mode==="manual"?"manual":l.mode==="auto"?"auto":void 0,theme:l.theme==="dark"?"dark":l.theme==="light"?"light":void 0,showCode:typeof l.showCode=="boolean"?l.showCode:void 0,editable:typeof l.editable=="boolean"?l.editable:void 0,start:typeof l.start=="string"?l.start:void 0,end:typeof l.end=="string"?l.end:void 0,allowNetwork:typeof l.allowNetwork=="boolean"?l.allowNetwork:void 0,webrBaseUrl:typeof l.webrBaseUrl=="string"?l.webrBaseUrl:void 0})};return typeof window<"u"&&(window.addEventListener("message",b),a({type:"rts-ready"})),()=>{typeof window<"u"&&window.removeEventListener("message",b),n?.disconnect(),e?.destroy()}}xe();const D=document.getElementById("embed-root");D&&$e(D);
