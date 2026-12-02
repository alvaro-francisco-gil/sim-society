# Engine: agents living in Minecraft, ready for agent-run experiments

**Priority:** high
**Gate:** none
**Next:** run hello-world end to end on vLLM, read its log, and fix what the run shows

**Goal.** A world where N open-model agents live, talk and work, with every observation,
prompt and action logged, cheap to reset and rerun, so agent-research experiments can sit
on top. No experiment beyond plumbing checks until Álvaro says so.

## Done (2026-12-02)

- Backends: self-hosted OpenAI-compatible (vLLM), Claude CLI (subscription), scripted.
- Mind: JSON actions with schema, one retry, bounded memory; seven actions (say, go_to,
  go_to_player, collect, give, craft, wait).
- Minecraft body on Mineflayer; vanilla 1.21.1 server in Docker, localhost, offline,
  peaceful; reset to the same seed.
- Runner: one loop per agent, time and step budgets, manifest + events.jsonl + summary.
- Unit tests for parsing, rendering, the mind and the runner.

## Next steps, in order

1. Plumbing runs of `hello-world` on scripted, Claude and vLLM; fix what breaks.
2. An e2e test (`tests/*.e2e.test.ts`) that joins two scripted agents and checks the log.
3. **Determinism and reset**: a world snapshot restored per run (copy of the world folder)
   instead of regenerating; record what still varies between identical runs.
4. **More of the body**: place blocks, eat, chests (shared storage is the commons),
   private messages (`/msg`) besides public chat, perception of who did what nearby.
5. **The frozen judge**: metrics computed only from `events.jsonl` and world state
   (resources left, items moved between agents, messages, promises kept), in their own
   folder that experiments never change.
6. **A commons scenario in Minecraft**: a shared, regrowing resource (a tree farm or a
   fish pond via RCON regrowth) — the GovSim structure in an embodied world.
7. **Throughput**: measure steps per minute per agent on the 4070; set the vLLM batch.
8. Bootstrap the research layer with agent-research (interview with Álvaro).
