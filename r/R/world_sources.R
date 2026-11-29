# World Observation Constructors (Public Measurements, Forecasts, Revisions)

measurements <- function(selector, datasource = NULL, start = NULL, end = NULL, step = NULL) {
  metrics(selector = selector, datasource = datasource, start = start, end = end, step = step)
}

forecasts <- function(selector = "#confidence", datasource = NULL, start = NULL, end = NULL, step = NULL) {
  metrics(selector = selector, datasource = datasource, start = start, end = end, step = step)
}

revisions <- function(selector = "#revision", datasource = NULL, start = NULL, end = NULL, step = NULL) {
  metrics(selector = selector, datasource = datasource, start = start, end = end, step = step)
}
