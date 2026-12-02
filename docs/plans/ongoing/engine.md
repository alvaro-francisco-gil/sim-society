# Engine: agents living in Minecraft, ready for agent-run experiments

**Priority:** high
**Gate:** none
**Next:** restore a saved world snapshot per run and record what still varies between identical runs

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
- Plumbing runs of `hello-world` passed on all three backends. What they taught: players
  kept inventories between runs (now cleared at start); the pathfinder gave up among
  forest leaves (15 s think time); a timed-out action kept moving the body during the next
  one (now cancelled and awaited); tree-top logs cost a long climb (low logs first);
  Qwen3-8B AWQ leaves KV cache for ~3 agents on 12 GB, Qwen3-4B AWQ for ~5 at full context
  (default now); model calls take ~0.3 s on vLLM and ~2.5 s through Claude, so the body,
  not the model, is the slow part.

- An e2e test (`pnpm test:e2e`, server up) runs two scripted agents in a forest and checks
  the log. Writing it found two more leaks between runs: items dropped in earlier runs lay
  on the ground and were picked up at spawn (now removed before and after placing), and the
  scripted policy shared one step counter across agents (now one per agent).

## Known rough edges

- `go_to` with coordinates the model invents (wrong y) often runs out of time.
- Mineflayer prints `PartialReadError` stack traces for some 1.21.1 packets; harmless, noisy.

## Next steps, in order

1. **Determinism and reset**: a world snapshot restored per run (copy of the world folder)
   instead of regenerating; record what still varies between identical runs.
2. **More of the body**: place blocks, eat, chests (shared storage is the commons),
   private messages (`/msg`) besides public chat, perception of who did what nearby.
3. **The frozen judge**: metrics computed only from `events.jsonl` and world state
   (resources left, items moved between agents, messages, promises kept), in their own
   folder that experiments never change.
4. **A commons scenario in Minecraft**: a shared, regrowing resource (a tree farm or a
   fish pond via RCON regrowth) — the GovSim structure in an embodied world.
5. **Throughput**: measure steps per minute per agent on the 4070; set the vLLM batch.
6. Bootstrap the research layer with agent-research (interview with Álvaro).
