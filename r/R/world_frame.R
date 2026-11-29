# Observatory R Core Runtime — Environment, JSON serializer, WorldFrame & TaggedStatistic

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
  s <- gsub("\\\\", "\\\\\\\\", s)
  s <- gsub("\"", "\\\\\"", s)
  s <- gsub("\n", "\\\\n", s)
  s <- gsub("\r", "\\\\r", s)
  s <- gsub("\t", "\\\\t", s)
  paste0("\"", s, "\"")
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
  cat(sprintf("<WorldFrame [%d rows x %d cols] type=%s>\n", nrow(x), ncol(x), sem %||% "table"))
  if (length(tags) > 0) {
    cat("  tags:", paste(tags, collapse = " "), "\n")
  }
  if (nrow(x) > 0) {
    print.data.frame(utils::head(x, n), row.names = FALSE)
    if (nrow(x) > n) cat(sprintf("  ... (%d more rows)\n", nrow(x) - n))
  }
  invisible(x)
}

print.tagged_statistic <- function(x, ...) {
  cat("TaggedStatistic\n")
  if (!is.null(x$groups)) {
    print.data.frame(x$groups, row.names = FALSE)
  } else {
    cat(sprintf("  value:       %s\n", format(x$value, digits = 5)))
  }
  cat(sprintf("  tags:        %s\n", paste(x$tags, collapse = " ")))
  if (!is.null(x$window)) cat(sprintf("  window:      %s\n", x$window))
  cat(sprintf("  support:     %s samples\n", x$support))
  if (!is.na(x$uncertainty)) cat(sprintf("  uncertainty: +/- %.5f (SE)\n", x$uncertainty))
  invisible(x)
}

`%||%` <- function(a, b) if (is.null(a) || length(a) == 0) b else a
