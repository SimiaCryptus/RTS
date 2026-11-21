# Checkout Latency & Autoscaling Forensics (Observatory Demo)
# Press Ctrl+Enter to evaluate the current expression or Run All.

checkout_latency <- metrics("http_request_duration_seconds") |>
  where(service == "checkout") |>
  since("1h")

checkout_cpu <- metrics("container_cpu_usage_seconds_total") |>
  where(service == "checkout") |>
  rate("1m") |>
  since("1h")

checkout_queue <- metrics("service_queue_depth") |>
  where(service == "checkout") |>
  since("1h")

# Build statistical register & baseline model
latency_reg <- checkout_latency |>
  register(c("5m", "1h"))

latency_baseline <- checkout_latency |>
  baseline(seasonal = "daily")

# Detect abnormal spikes with composed detector
latency_anomalies <- checkout_latency |>
  anomaly(detector = trend() & quantile_exceedance(0.95))

# Materialize summary and plot
summary(checkout_latency)
plot(latency_baseline, main = "Checkout Latency vs Robust Baseline (95% CI)")
