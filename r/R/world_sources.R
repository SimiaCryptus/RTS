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
