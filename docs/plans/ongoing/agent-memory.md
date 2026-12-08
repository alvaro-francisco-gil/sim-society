# Agent memory: lives across runs, a memory stream, a skill library

**Priority:** high (approved by Álvaro, 2026-12-09: "yes to all")
**Gate:** none for the engine and its plumbing tests; any recorded experiment waits for the research to be decided (2026-12-05)
**Next:** step 3, the skill library, on a branch stacked on step 2's

**Goal.** Today an agent's memory lives within one run: its last `memorySteps` turns, a notebook of about
1,500 characters, and on multi-day runs a nightly rewrite of it. Nothing survives between runs, nothing is
retrieved, nothing is learned in the weights. Three opt-in features, each its own PR, give an agent a
memory that lasts and that it can search, and procedures it has shown work.

## 1. Lives across runs

- A scenario opts in with `lives: { id: "village-1" }`. Each agent then has a **life**, `village-1/<name>`,
  stored in `SIM_HOME/lives/` (never in the repo): its notebook, and after steps 2 and 3 its memory stream
  and skills. A run starts each agent from where its life's last run left it, and saves it at the end.
- `start`: `"head"` (the default: where the last run left it), `"fresh"` (an empty life, never saved: the
  control), or a run id (the state the life had when that run started, never saved: a rerun from the same
  state). States are stored content-addressed by sha256, so any start can be read back.
- The manifest records, per agent, the life, its **age** (runs lived before this one) and the sha256 of its
  state at the start.
- A life's history is the field `runs` in `SIM_HOME/lives/<id>/<name>/life.json`: one entry per run it lived
  through, oldest first (run id, scenario, setting, start and end state hashes). The population view
  (`population-view`) follows lives through it and through the manifest's `lives`.
- People in a run (`humans`) never get a life. Works in the text twin and Minecraft (both go through
  `runScenario`). A branch replays its parent from the parent's start states, and never saves.

## 2. Memory stream with retrieval and reflection (after Generative Agents)

- `mind.stream: {}` turns it on; default off, so every existing scenario and prompt is unchanged.
- Every step the mind stores what it perceived and did as memories (heard, seen, its action and the world's
  result), each with an **importance** from a fixed table by kind (a failed action, a private message and a
  note weigh more than something seen). Not rated by the model: that would be one more call per memory on a
  shared GPU.
- Before each decision it retrieves memories by **recency + importance + relevance** (each min-max scaled, as
  in the paper) into the system prompt, within a fixed token budget.
- **Relevance is BM25**, lexical, in-process: offline, deterministic (branch replay stays exact), no
  dependency, no GPU. The memories are short and share the world's vocabulary (block, player and item
  names), where word overlap carries most of the signal. A local embedding model is the alternative if
  lexical recall proves too weak.
- **Reflection**: when the importance gathered since the last reflection passes a threshold, the agent is
  asked out of turn for up to three insights from its recent memories; they are stored as memories that
  weigh more.
- The memory stream is part of a life when the scenario has `lives`.

## 3. Skill library (after Voyager)

- `mind.skills: {}` offers two actions: `save_skill` (name, description, the last N actions) and
  `use_skill` (runs a saved procedure's actions in order, stopping at the first failure).
- **Verified by the world**: a procedure is saved only if every one of its actions got a successful result
  from the world and at least one changed it (not talk, wait or notes). The model's claim is not enough.
- The prompt lists the skills most relevant to the situation (BM25 again), within a token budget.
- Skills are part of a life, so they persist across runs.

## Shape

The mind's changes sit behind one small interface (`MindPart`: a prompt section, what was decided, a
question to ask out of turn, its state), so `mind.ts` gains a few lines and each feature is its own file.
Unit tests per feature; plumbing runs in the text twin with the scripted backend (the open model under the
GPU lock only if free). Docs: `docs/memory.md`, AGENTS.md layout lines.

## Not in this plan

- Any comparison of memory designs or claim that one helps learning: that is research, and waits for Álvaro.
- Task-graded skill verification (a skill counted only when a pad test scores): an open question for Álvaro.

## File structure

- Step 1: `src/sim/lives.ts` (new), `src/sim/run.ts`, `src/sim/scenario.ts`, `src/sim/branch-run.ts`,
  `src/agent/notebook.ts` (`restore`), `src/sim/log.ts` (the `life` event), `tests/lives.test.ts`, `docs/memory.md`.
- Step 2: `src/agent/mind.ts` (`MindPart`), `src/agent/bm25.ts`, `src/agent/memory-stream.ts`, `src/sim/run.ts`,
  `tests/memory-stream.test.ts`, `docs/memory.md`.
- Step 3: `src/agent/skills.ts`, `src/agent/actions.ts` (`save_skill`, `use_skill`), `src/sim/run.ts`,
  `tests/skills.test.ts`, `docs/memory.md`.

## Tasks

- [x] Step 1: lives across runs (PR 1)
- [x] Step 2: memory stream, retrieval, reflection (PR 2, stacked on PR 1)
- [ ] Step 3: skill library (PR 3, stacked on PR 2); then retire this plan
