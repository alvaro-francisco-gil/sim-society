# Memory: what an agent keeps

Without anything below, an agent remembers its last `mind.memorySteps` turns (8 by default) and what it wrote in
its notebook (about 1,500 characters, the oldest notes dropped first); on a run with `days`, a night rewrites the
notebook in at most `reflectionChars` (`src/sim/days.ts`). Nothing survives the run. Each feature here is opt-in
per scenario, and a scenario without it runs, and prompts, exactly as before.

## Lives across runs

    "lives": { "id": "village-1" }

Each agent of the scenario has a **life**, `village-1/<name>`, kept in `SIM_HOME/lives/` (never in the repo). A run
starts each agent from where its life's last run left it, and saves where it ends. What a life keeps: the notebook,
and the parts of the mind that ask to be kept (the memory stream and the skills, below). Code: `src/sim/lives.ts`;
tests: `tests/lives.test.ts`.

| Field | |
|---|---|
| `id` | the population the lives belong to (lowercase, digits, `-`) |
| `start` | `"head"` (default): where each life's last saved run left it, and this run is saved. `"fresh"`: an empty life, as at birth, never saved: the control. A run id: the state each life had when that run started, never saved: a rerun from the same state |
| `agents` | who has a life; every agent when absent. People in a run (`humans`) never have one |

A new life (and a fresh one) starts with the persona's `notes`, its prior knowledge; a returning life starts with
what it kept, and the persona's notes are not added again.

### On disk

    SIM_HOME/lives/<id>/<name>/life.json           { life, lives, agent, head, runs: [...] }
    SIM_HOME/lives/<id>/<name>/states/<sha>.json   each state the life ended a run with, by the sha256 of its JSON

**A life's history is `runs` in its `life.json`**: one entry per run it lived through and was saved, oldest first:
`runId`, `scenarioId`, `setting` (`text` or `minecraft`), `startedAt`, `endedAt`, and the sha256 of the state it
`start`ed from (`null` for its first run) and `end`ed with. Each entry's `start` is the previous entry's `end`: the
history is a chain. `head` is the last `end`. `readLives(livesDir, id)` reads every life of a population.

Every run with lives also records them in its **manifest**, under `lives`:

    "lives": { "id": "village-1", "start": "head", "saves": true,
               "agents": { "Ana": { "life": "village-1/Ana", "age": 2, "startSha": "81135d…" } } }

`age` is how many runs the life had lived before this one; `startSha` the state it started from (`null`: new or
fresh). To follow a life across runs, read `life.json`'s `runs`, or filter manifests by `lives.agents.<name>.life`;
a run that was not saved (fresh, a rerun, a branch) is only in its manifest. At the end of a run each agent's
save is logged as a `life` event (`saved`, the end hash, and `why` when not saved).

### Reruns, branches, two runs at once

- **Rerun**: `--set lives.start=<run-id>` starts every life from the state it had when that run started, read
  back by the hashes in that run's manifest; the run is not saved.
- **Branches** (`docs/branches.md`) start every life from the parent's start states, so the replay is exact, and
  never save.
- **Two runs of one life at once**: the second to finish finds the head moved; its end state is kept in `states/`
  but does not become the head, and its `life` event says why.

Works in the text twin and in Minecraft: both go through `runScenario` (`src/sim/run.ts`).

## The memory stream (after Generative Agents)

    "mind": { "stream": {} }

Off by default. With it, the mind keeps a stream of memories and recalls some of them into every prompt. Code:
`src/agent/memory-stream.ts`, `src/agent/bm25.ts`; tests: `tests/memory-stream.test.ts`. Paper:
`docs/knowledge/papers/park-2023-generative-agents.md`.

- **What is stored.** Before each decision, what the agent heard (public, private, from the World) and saw since
  its last step; after it, the action it took, stored with the world's answer when the next observation brings
  it ("I put red_wool in slot 1: slot 1 is red_wool", "I collected 2 oak_log, but it failed: …"). Waits are not
  stored. Each memory has an **importance**, 1 to 10, from a fixed table by kind (`IMPORTANCE`): seen 2, did 3,
  heard 4, changed the world 4, failed 5, heard privately or from the World 6, a note 6, an insight 8.
- **What is recalled.** Every memory gets three scores, each scaled to 0..1 over all memories: recency
  (`decay` per step since it was last recalled, 0.99), importance, and relevance to the moment (BM25 between the
  memory and what the agent perceives now: what it heard and saw, its last result, the World line, who and what is
  around). The weighed sum (`weights`: relevance 2, the others 1) ranks them; the best go in the system prompt, in
  the order they happened, until `promptTokens` (250, at about four characters a token) is spent. A memory recalled
  counts as fresh again. What was heard this very step is in the observation, so it is stored after recalling.
- **Reflection.** When the importance gathered since the last reflection reaches `reflectAfter` (150), the agent
  is asked out of turn, before its next step, for at most three insights from its 20 latest memories; they are
  stored as memories of importance 8. Logged as a `memory` event (`kind: "reflection"`, the reply's cost, and the
  replies when unusable). It costs a model call's think time on the virtual clock.
- **Bounded.** Past `maxMemories` (2,000) the least important memory, oldest first, is forgotten.
- **With a life**, the stream is kept with it, and its step count goes on across runs.

### Why these choices

- **Importance from a table, not the model.** The paper asks the model to rate every memory: one more call per
  memory, on a GPU that the runs already keep busy. A table by kind is free and deterministic. What it loses: a
  model's sense that one remark matters more than another of the same kind.
- **Relevance by BM25, not embeddings.** It runs in-process with no dependency, no model and no GPU, and is
  deterministic, so a branch replays a run with a stream exactly (`docs/branches.md`). Memories here are short
  lines in the world's own words (block, item and player names), where shared words carry most of the signal; a
  compound name (`red_wool`) also counts as its parts. What it misses: synonyms and paraphrase ("the colours" for
  "red, blue"). A small local embedding model on the CPU is the next step if that proves to matter.
- **Relevance weighs double.** With the paper's equal weights, an old memory exactly on topic only ties a fresh
  one off topic, and since recalled memories count as fresh again, the fresh ones keep winning (a test shows it).
- **Recency by steps, not game time.** Steps are the same in the text twin and Minecraft, and go on across a
  life's runs.
