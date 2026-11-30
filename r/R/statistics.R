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
    parts <- strsplit(k, " \\| ")[[1]]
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
