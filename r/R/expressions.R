# Lazy Analytical Expression AST Builders (Sections 10, 11, 13, 44)

new_observatory_expr <- function(ast) {
  obj <- structure(list(ast = ast), class = "observatory_expr")
  .observatory_env$last_expr <- obj
  obj
}

print.observatory_expr <- function(x, ...) {
  cat("<Observatory Lazy Expression>\n")
  cat("  kind:", x$ast$kind, "\n")
  cat("  AST: ", .obs_to_json(x$ast), "\n")
  cat("  Use collect(x), summary(x), or plot(x) to materialize against Grafana.\n")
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
  start_str <- if (d_str %in% c("all", "*", "now") || grepl("^now-", d_str) || grepl("^\\d{4}-\\d{2}", d_str)) {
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
