# Memory: what an agent keeps

Without anything below, an agent remembers its last `mind.memorySteps` turns (8 by default) and what it wrote in
its notebook (about 1,500 characters, the oldest notes dropped first); on a run with `days`, a night rewrites the
notebook in at most `reflectionChars` (`src/sim/days.ts`). A note already in the notebook is refused ("already
written"), and so is one that only restates the Project or Timetable line, which the prompt shows every turn
(`restates` in `src/sim/run.ts`: three quarters of its words in that line); two refusals in a row put the notebook
away for 30 s. `pnpm sim arrivals` counts both as wasted turns. Nothing survives the run.

Where a note is written is `mind.notes`. `"action"` (the default, and every run recorded before it): the `note`
action, a turn of its own that takes 2 s. `"beside"`: the `note` action is not offered, and any action may carry
`"note": "..."` wherever the note action would have been offered; the note is written under the same checks, in no
time of its own, while the turn goes to the action. The action's result says what became of the note (`; you wrote it
in your notebook (5 notes)`, `; note not written: already in your notebook`), and a refused note leaves the action as
it went. Each such note is logged as a `note` event with `beside: true` and, when refused, `refused` ("already
written", "restates", "notebook away"); `pnpm sim arrivals` counts them on a line of their own, apart from wasted turns.
Code: `parseDecision`/`actionDocs` in `src/agent/actions.ts`, `noteBeside` in `src/sim/run.ts`; tests:
`tests/notes-beside.test.ts`.

How the actions' examples are filled in is `mind.examples`. `"given"` (the default): with values, `"item":"oak_log","count":2`.
`"blank"`: with none, `"item":"<item>","count":<number>`. With no goal set, eight people on Qwen3-4B played the values
back: they stored 2 oak_log they did not have and walked to 0 64 0 again and again (founders, 2026-12-28). Code: `blank` in
`src/agent/actions.ts`; tests: `tests/wild.test.ts`.

What a wasted turn is told is `mind.wastedTurns`. `"plain"` (the default): the result alone, such as "you are already in
classroom 3". `"told"`: the result, then "That turn changed nothing, the 3rd in a row: choose a different action now".
Only the words change: the same turns count as wasted either way (`tellWasted` in `src/sim/run.ts`,
`tests/wasted-told.test.ts`). A collect with nothing near is not told, since only its message says it was wasted.

Each feature here is opt-in
per scenario, and a scenario without it runs, and prompts, exactly as before.

How a remembered turn is shown is `mind.history`. `"whole"` (the default, and every run recorded before it): each
remembered observation as it was. `"changes"`: the first remembered turn a prompt sends is whole, and each later one
keeps only the lines that differ from the turn before it, plus always Position, the last action's result, hits,
Heard and Seen; the lines left out are named once, `(unchanged: Rooms, Hunger, Money, Project)`. The current
observation is always whole. Fewer characters a turn let `mind.promptChars` hold more of the `memorySteps` turns.
Code: `observationChanges` in `src/agent/observation.ts`, `fitPrompt` in `src/agent/mind.ts`; tests:
`tests/history-changes.test.ts`.

Whether an agent thinks before it answers is `mind.think`, off by default: `{ "tokens": 1000 }` lets a model that can
(Qwen3) reason in up to that many tokens before each reply; `"agents": ["Tomas"]` keeps it to those named. The thought
is logged with the call (`thinking` on `llm` events), is never remembered and never said. It costs GPU time but no world
time in the text twin, and one cut off by the limit leaves no reply, so the call is retried once. The served context
must hold it (`VLLM_MAX_LEN`; the run checks). Tests: `tests/thinking.test.ts`.

A presentation day (`days.presentation`, docs/institutions.md) writes each room of the tour in every agent's
notebook as the tour reaches it (`Presentation day: the library is on floor 4, above the hall; study is held
here.`), so where the rooms are lasts as notes do, through the nights' rewrites.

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
a run that was not saved (fresh, a rerun, a branch) is only in its manifest. Each agent's life is logged twice as a
`life` event: at the start (`kind: "start"`, `age`, `startSha`, and `brings`: its skills, how many memories,
insights and notes), and at the end its save (`kind: "end"`, `saved`, the end hash, and `why` when not saved).
The replay (`docs/watching.md`) shows both.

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
- **Surprise, repeats and sources**: three levers, off by default, on what weighs and how it comes back ([minds.md](minds.md)).
- **Reflection.** When the importance gathered since the last reflection reaches `reflectAfter` (150), the agent
  is asked out of turn, before its next step, for at most three insights from its 20 latest memories; they are
  stored as memories of importance 8. Logged as a `memory` event (`kind: "reflection"`, the reply's cost, the
  insights it stored as `stored`, and the replies when unusable). It costs a model call's think time on the virtual clock.
- **Bounded.** Past `maxMemories` (2,000) the least important memory, oldest first, is forgotten.
- **With a life**, the stream is kept with it, and its step count goes on across runs.

### What came back

    "mind": { "stream": { "trace": true } }
    pnpm sim recalled last "Mason of Mill Street"      # how often a memory with these words came back, phase by phase

With `trace` the log keeps what came back before each decision (`memory` events, `kind: "recalled"`: the `texts`, and how many memories were `held`). Nothing changes for the agent. It tells a mind
that did not have the memory in front of it from one that had it and did not use it. Code: `src/analysis/recalled.ts`; tests: `tests/recalled.test.ts`.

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

## The skill library (after Voyager)

    "mind": { "skills": {} }

Off by default. With it, every agent is offered two more actions, in every phase and role (as an economy's `pay`
and `buy` are). Code: `src/agent/skills.ts`, the runner's `saveSkill` and `useSkill` in `src/sim/run.ts`; tests:
`tests/skills.test.ts`. Paper: `docs/knowledge/papers/wang-2023-voyager.md`.

- **`save_skill`** `{"name": "lay-the-row", "description": "...", "steps": 3}` keeps the agent's last 3 actions in
  this run as a skill. **The world verifies it, not the model**: it is saved only if every one of those actions got a
  successful result from the world, at least one of them changed the world (`CHANGES_WORLD` in
  `src/agent/actions.ts`: collect, give, craft, place, eat, store, take, place_at, place_pattern, pay, buy), and all
  are actions a body runs (no notes, money or skills inside a skill). Otherwise it is refused with the reason. The
  world's answers are kept with the skill as its `evidence`. Saving takes the time a note does. A name saved again
  replaces the skill.
- **`use_skill`** `{"name": "lay-the-row"}` runs the skill's actions in order, each checked by the institution,
  executed by the body and logged as the agent's own `action` and `result` (with `skill` and `skillStep`), so the
  judge counts what was really done; it stops at the first that fails. The use itself is an `action` and its outcome
  a `skill` event (`kind: "use"`); a save is a `skill` event (`kind: "save"`) with the skill. Each skill counts its
  `uses` and `successes`.
- **Bounded prompt.** The skills most relevant to the moment (BM25 on name, description and steps; then the most
  successful) are listed in the system prompt with their steps, within `promptTokens` (150), and the rest counted.
  At most `maxSkills` (30): past that the least successful, oldest first, is dropped. At most `maxSteps` (12)
  actions in one skill.
- **With a life**, skills are kept with it and offered from the first step of the next run.

### In a task that grades its goal: the test backs it up

In the teaching and diffusion tasks (teach-skill, a diffusion, a chain: anything whose setup event carries the
`pattern` a test pad is graded against), "the world accepted every action" is not enough: a pattern laid wrong is
laid successfully. There **a skill counts as working only if the test backs it up** (Álvaro, 2026-12-09). Code:
`src/sim/skill-grades.ts`; everywhere else the rule above holds unchanged.

- **What is graded.** The slots the skill's actions lay (`place_at`'s slot, `place_pattern`'s non-`empty` blocks;
  the last laid wins). The verdict comes from the world's own events in the log, as the economy's payouts do: the
  `test` event for that agent, in the phase the skill's pad actions were done in, and the judge's `scoreTest`.
- **Backed up means exact on its own slots.** Every slot the skill laid must read, on the graded pad, as the skill
  laid it, and be the pattern's block there. Why not the whole pad above chance: a pad 3 slots of 9 right passes
  chance with 4 kinds while 6 slots are wrong, which is the very case to stop; and why not the whole pad exact: a
  skill that lays slots 1 to 3 right is right even if the agent then gets slot 7 wrong. A skill is a fixed sequence,
  so a wrong slot would be laid wrong at every use: one is enough to refuse it. A slot overwritten after the skill
  laid it refuses it too: the graded pad no longer shows what the skill did.
- **Pending until the grade arrives.** A test's pad is read when its phase ends, after the agent's last action, so
  a skill saved during a test cannot be graded yet: it waits, pending, not listed in the prompt and not usable
  (`use_skill` says it waits), and is kept or dropped when the test event comes. Refusing every save before the
  grade instead would refuse the moment a skill is made. A skill whose phase ends with no test for its agent (a
  teacher's demonstration on the practice pad, an agent a branch removed) is dropped; so is one still waiting when
  the run ends. A pending skill is never kept with a life.
- **Refused at once**: a skill none of whose actions lays on a pad ("here a skill counts only if a test backs it
  up"), and one whose pad actions span two phases (one test grades one pad).
- **Logged**: the save is a `skill` event with `pending: true`, the description and the steps; the verdict a `skill` event with
  `kind: "verified"` or `"refused"`, `why`, and `grade` (`test`, the skill's `slots` from 1, how many of them are
  `right`, and the whole pad's `padRight` of `padSlots`). A kept skill carries its `grade`. The agent is told the
  verdict at its next step, in the skills section of its prompt, except in teach-skill (below).
- **teach-skill: no verdict before the post-test** (Álvaro, 2026-12-09). Being told a skill was kept, or not, tells
  the agent whether those slots were right; after the pre-test that is feedback on the pre-test no condition without
  a skill library gets. So in teach-skill the verdict is logged at once (with `held: true`) but held from the agent
  until its post-test is graded: until then the skill is neither listed nor usable, kept or not (`use_skill` says it
  has been tested and the verdict comes after the last test), and nothing in the prompt reveals its grade. After the
  post-test the held verdicts take effect, a `skill` event with `kind: "told"` marks it, and a kept skill goes to the
  life as usual; at the run's end every held verdict is released. A held verdict sits in the library's state as
  `held`, so a branch replays it exactly.
- **The chain keeps the grade check** (Álvaro, 2026-12-09). In a transmission chain a link's skill is graded by its
  own test, and told at once: each link is tested once, and a link that hears its skill was right before teaching
  the next is part of what the chain studies, not a leak between conditions. A run with a skill library in a
  graded task is still a different condition from one without.

### What a skill is not

A program with parameters, as Voyager's are. **Skills stay fixed sequences of actions for now, with no parameters**
(Álvaro, 2026-12-09): one that walks to coordinates or places in slot 3 does exactly that again. Outside a graded
task, "worked" means the world accepted every action, not that a goal was met.

## Sleep

What a mind does with its day at night, on the memory stream (`mind.sleep`): [minds.md](minds.md).

## Memories of people

    "mind": { "people": {} }

Off by default; on in campus-life. Each agent keeps what it lived with each other person, in its own words, and is
shown it whenever one of them is near (within `nearBlocks`, 16) or named in what it hears or sees: under "What you
remember of people here", the most recent first, within `promptChars` (400). Code: `src/agent/people-memory.ts`;
tests: `tests/people-memory.test.ts`.

- **What it keeps, for now: hits** (docs/institutions.md, "Hits"). One felt: `POWERVARO hit me (day 1, lunch)`; one
  seen: `I saw POWERVARO hit Tomas (day 3, project)`, about both of them. The same again is counted, with its first
  and last time: `POWERVARO hit me 12 times (day 1, lunch to day 3, project)`. A hit only heard has no names, so
  nothing is kept. When is the period and its day (`lunch-1` is "day 1, lunch"; a tour's stop "presentation day").
- **No rule, fine or verdict.** It is a memory, not a record the world keeps: what the agent makes of it is its own.
- **It outlasts the day.** The night rewrites the notebook, not this; with a life it is kept across runs.

