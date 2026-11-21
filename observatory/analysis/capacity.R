# Compute Capacity & Autoscaling Pressure Analysis

cpu_pressure <- metrics("#capacity-signal") |>
  where(service == "checkout") |>
  rate("1m") |>
  since("1h")

replicas <- metrics("kube_deployment_status_replicas") |>
  where(service == "checkout") |>
  since("1h")

# Correlate capacity signals against latency
health_signals <- metrics("#service-health") |>
  where(service == "checkout") |>
  since("1h")

corr_table <- correlate(health_signals)
print(corr_table)
plot(replicas, main = "Checkout HPA Replica Trajectory")
