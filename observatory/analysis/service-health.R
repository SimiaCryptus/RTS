# Cross-Service Health & Latency Comparison

all_latency <- metrics("#latency") |>
  by(service) |>
  since("1h")

service_rps <- metrics("http_requests_total") |>
  rate("1m") |>
  by(service) |>
  since("1h")

# Semantic TaggedStatistic outputs
p95_by_service <- quantile(all_latency, 0.95)
mean_rps <- mean(service_rps)

print(p95_by_service)
summary(all_latency)
plot(all_latency, main = "Service Latency Across Fleet")
