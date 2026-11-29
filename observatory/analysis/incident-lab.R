# World 4: Offline Incident Lab — Causal Traps in Telemetry
# 100% offline synthetic worlds designed to reward statistical interrogation.

# 1. Simpson's Paradox: aggregate latency looks better while enterprise degrades
simpsons <- measurements("syn_simpsons_latency") |> collect()
simpsons |> by(service) |> mean()

# 2. Coordinated Omission: sampled latency looks flat while queue age spikes to 18s
sampled_lat <- measurements("syn_omission_latency") |> collect()
queue_age <- measurements("syn_omission_queue_age") |> collect()

summary(sampled_lat)
summary(queue_age)
plot(queue_age, main = "Hidden Request Queue Age (Coordinated Omission)")
