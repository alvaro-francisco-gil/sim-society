# Engine: agents living in Minecraft, ready for agent-run experiments

**Priority:** high
**Gate:** none
**Next:** build the commons scenario: a shared chest and a regrowing resource, GovSim's structure in Minecraft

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

- **Identical starts.** `pnpm mc:snapshot <name>` saves a world; `pnpm sim stage <scenario>
  <name>` places the agents once and saves that too (`STAGED`), so `--world <name>` restores
  the same ground, agents, spots and empty hands every run; the manifest records the
  snapshot and its hash. `pnpm sim compare <run> <run>` reports where two runs part.
  Measured 2026-12-02 with the scripted policy: without staging, runs differed from step 2
  (`spreadplayers` is random); staged, both agents did the same thing for 10 of 12 steps,
  positions within 2 blocks. What still varies is real-time: two agents racing for the same
  log, pathfinding time. Restore + server start takes ~15 s.
- World files belong to the container's remapped user on this machine, so snapshots are
  copied, deleted and hashed inside a throwaway container, never from the host.

- **More of the body** (13 actions): `whisper` (private, marked "to you only"), `place`,
  `eat`, `store` / `take` / `look_in_chest` (the nearest chest: the future commons), and a
  *Seen* line: who picked up what nearby, notable blocks broken or placed and by whom
  (nearest player within 6 blocks: a guess, labelled "near"). Scenarios gain
  `afterPlacement` commands (chests, gifts) run once the agents stand where they will
  start. Covered by `tests/actions.e2e.test.ts`.
- E2e tests now restore snapshot `base` first and run one file at a time: chests left by
  an earlier test run made a later one open the wrong chest.

- **The frozen judge** (`src/judge/`, version 1), from the log alone: per agent steps,
  actions, failures, messages (public, private, words), items given, received, stored,
  taken, final items, model calls and tokens; across agents gifts (who to whom),
  conversation (replies within 15 s or naming the other), co-presence (share of joint
  observations within 5 blocks: the beacon analogue), the commons balance, and the Gini of
  final items. Written as `judge.json` after every run. On the first Claude run: Ana gave
  Bruno 6 planks, 7 and 6 messages each way, together 17% of the time.

## Known rough edges

- `go_to` with coordinates the model invents (wrong y) often runs out of time.
- `collect` reports 0 when another agent mined the same block first; the logs still arrive later.
- Peaceful mode keeps hunger full, so `eat` always refuses until a scenario uses another difficulty.
- The judge reads `give` from the giver's side: thrown items may not all be picked up.
- World-state metrics (resource left in the world) are not in the judge yet: they need a
  count of blocks at run end, which comes with the commons scenario.
- Mineflayer prints `PartialReadError` stack traces for some 1.21.1 packets; harmless, noisy.

## Next steps, in order

1. **A commons scenario in Minecraft**: a shared, regrowing resource (a tree farm or a
   fish pond via RCON regrowth) — the GovSim structure in an embodied world.
2. **Throughput**: measure steps per minute per agent on the 4070; set the vLLM batch.
3. Bootstrap the research layer with agent-research (interview with Álvaro).
