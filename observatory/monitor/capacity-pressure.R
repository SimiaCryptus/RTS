# Persistent Capacity Pressure Monitor
# Same analytical expression feeds interactive exploration, dashboards, and scheduled detection.

capacity_cpu <- metrics("container_cpu_usage_seconds_total") |>
  where(service == "checkout") |>
  rate("1m") |>
  since("1h")

capacity_pressure <- capacity_cpu |>
  register(c("5m", "1h"))

capacity_warning <- capacity_cpu |>
  anomaly(
    detector = trend() & quantile_exceedance(0.90)
  )

monitor(capacity_warning, name = "Checkout Capacity Pressure", cadence = "60s") |>
  alert(severity = 0.7, debounce = "10m", route = "inbox")
