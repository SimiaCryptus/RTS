# Incident Lab Forensics: Delayed Deploy Memory Leak & Causal Traps
# 100% offline synthetic telemetry investigation combining:
#   1. Delayed Deploy Memory Leak (billing-worker heap ramp -> OOM restart cycle)
#   2. Simpson's Paradox cohort isolation (enterprise vs aggregate latency)
#   3. Coordinated Omission queue-age saturation vs deceptive sampled latency
# Uses the global `time_window` variable controlled by the top-bar Window selector.

heap <- measurements("syn_deploy_memory_leak", start = time_window) |> collect()
simpsons <- measurements("syn_simpsons_latency", start = time_window) |> collect()
queue_age <- measurements("syn_omission_queue_age", start = time_window) |> collect()
sampled_lat <- measurements("syn_omission_latency", start = time_window) |> collect()

# 1. Delayed Deploy Memory Leak: register, slope, baseline & ramp detection
register(heap)
slope(heap)
heap_bl <- baseline(heap)
heap_anomalies <- anomaly(heap, detector = trend(min_slope = 2.0) | zscore(2.0))
print(heap_anomalies)

# 2. Simpson's Paradox: isolate enterprise tenant vs aggregate latency
ent_lat <- simpsons |> where(service == "enterprise")
agg_lat <- simpsons |> where(service == "aggregate")
slope(ent_lat)
slope(agg_lat)
quantile(simpsons |> by(service), probs = 0.95)

# 3. Coordinated Omission: compare deceptive sampled latency vs true queue age
correlate(sampled_lat, target = queue_age)
anomaly(queue_age, detector = zscore(2.5))

# Plot worker heap footprint with 95% baseline envelope
plot(heap_bl, main = "Delayed Deploy Memory Leak: billing-worker Heap Footprint")
