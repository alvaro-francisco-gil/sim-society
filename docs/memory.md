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
