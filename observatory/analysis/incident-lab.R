# World 4: Offline Incident Lab — Causal Traps in Telemetry
# 100% offline synthetic worlds designed to reward statistical interrogation.
# Uses the global `time_window` variable controlled by the top-bar Window selector.

# Register metrics by URL (no-op if already registered identically; errors on conflict)
register_metric("syn_simpsons_latency", "synthetic://simpsons-paradox/latency")
register_metric("syn_omission_latency", "synthetic://coordinated-omission/latency")
register_metric("syn_omission_queue_age", "synthetic://coordinated-omission/queue-age")

# 1. Simpson's Paradox: aggregate latency looks better while enterprise degrades
simpsons <- measurements("syn_simpsons_latency", start = time_window) |> collect()
simpsons |> by(service) |> mean()

# 2. Coordinated Omission: sampled latency looks flat while queue age spikes to 18s
sampled_lat <- measurements("syn_omission_latency", start = time_window) |> collect()
queue_age <- measurements("syn_omission_queue_age", start = time_window) |> collect()

summary(sampled_lat)
summary(queue_age)
plot(queue_age, main = "Hidden Request Queue Age (Coordinated Omission)")
