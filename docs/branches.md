# Counterfactual branches

"What if the holder had left just before speaking?" A branch takes a finished text-twin run, goes back to a
moment in it, changes one thing, and lets the run go on from there as a new run. Causal questions inside one
history: everything before the moment is the same, so what differs after it comes from the change, and from
chance.

    pnpm sim branch <run-id|last> --at 42 --remove Ana
    pnpm sim branch last --at first-message:Ana --remove Ana --repeat 5
    pnpm sim branch last --at 60 --say "The pads close in one minute."
    pnpm sim branch last --at 60 --set hearing.sayRadius=12

Code: `src/sim/branch.ts` (recording, replay, the changes), `src/sim/branch-run.ts` (the arms and repeats),
`src/sim/text-run.ts` (the checkpoint and where the change lands). Tests: `tests/branch.test.ts`.

## What a branch changes

| Flag | At T |
|---|---|
| `--remove Name` | the agent leaves: it stops at its next step, nobody sees or hears it again, it takes no later phase or test, and the diffusion analysis leaves it out |
| `--say "text"` | the world says it; every agent hears it from "World" |
| `--set path=value` | a setting the run reads afresh at every step: `hearing` (and its fields), `actionTimeoutSeconds`, `budget.stepsPerAgent`. Anything fixed at the start (phase lengths, the skill, the minds' temperature) is refused: that needs a new run |

Flags combine; several of each are allowed. `--at` takes seconds of virtual time, or `first-message:Name`: the
start of the step in which Name first said or whispered something, so that step's decision is the first one made
live.

## Chance, and the control

A model samples its replies, so two continuations of the same moment differ even with no change at all. One
branch against its parent therefore says little. So:

- With a change, `pnpm sim branch` also runs an **unchanged control** from the same moment (`--no-control` to skip it).
- `--repeat N` runs N of each. Repeat k of the change and repeat k of the control use the same sampling seeds
  (their *salt* k moves every call's seed by the same amount), so the pair differs only by the change and by
  what the change sets in motion. Compare the N changes with the N controls, never one branch with its parent.
- With one repeat the salt is 0: the parent's own seeds. A control at salt 0 then shows how far the model
  server itself reproduces a run (vLLM with a fixed seed mostly does; batching can still change a reply).

## How it works: replay to T, then a checkpoint

At any moment of a run every agent is part way through a step (an action's time passing, a model call's think
time), inside a loop whose continuation cannot be saved to a file. But the text twin is sequential on its virtual
clock: one agent acts at a time, and ties go in the order they were scheduled. Given the same model replies it does
the same thing every time. So:

1. **Every text run records its replies** in `replies.jsonl`: per agent and call, the virtual time, a hash of the
   prompt (system prompt and messages), the reply, its latency and tokens.
2. **A branch replays its parent up to T**: each agent's calls before T get the parent's replies in order, and each
   prompt's hash must match the parent's. A scripted policy is also called, so its own state moves on as it did, and
   must reply the same. Where a prompt does not match, the replay has *diverged*: the branch says where
   (`branch.json`, an `error` event, and `REPLAY DIVERGED` in the command's output) and goes on live from there.
3. **At T the branch writes `checkpoint.json`**: the plane (every body's place, hands, what it has heard but not yet
   read, what it faces, the pads, the grove), every agent's recent steps, phase brief and actions, notebook, note
   state and tally. Its hash is in the event log and in `branch.json`; branches of one parent at one T have the same
   hash. A plain run can write one too (`runInText({ checkpointAtMs })`), which is how the tests check a branch
   against its parent.
4. **Then the change**, logged as a `world` event with `branch: "change"`, and the run goes on with the live model.

The branch is a run like any other: its own folder, judge, analysis and replay page. Its manifest adds
`branch: { parent, atSeconds, change, salt }`; `pnpm sim compare <parent> <branch>` shows where each agent's steps
part from the parent's (a control at salt 0 may agree long after T). Runs made before `replies.jsonl` existed
(2026-12-07) cannot be branched.

## Checked

- `tests/branch.test.ts` (unit, CI): replies recorded with their hashes; a checkpoint written, read back and hashed
  is the same; a branch with no change reaches the parent's checkpoint and then lives the parent's run again, step
  for step, with the same analysis; removing the holder just before she whispers keeps the rule from leaving her,
  and her out of the tests; a replay with another policy reports where it diverged; repeats pair the change and the
  control by salt; only live settings can be set.

- A test with Qwen3-4B (2026-12-07; a test, not an experiment): a short diffusion run (6 agents, 40 s together,
  40 s of tests, `20261207-094253-diffusion-text-openai-s0`) where the holder first spoke at 7.8 s, branched at
  `first-message:Ana` (7.35 s) with Ana removed, and a control. Both reached the same checkpoint with no
  divergence. The control, at salt 0, then lived the parent's run again exactly, step for step, on the live model:
  vLLM with a fixed seed reproduced every reply. With Ana gone nobody was reached and nobody laid the rule (scores
  0.22 to 0.33, chance 0.25); in the parent and the control all six were reached and only Ana was exact.

## Minecraft: what branching would need

Not built. A Minecraft run cannot be replayed: agents race in real time and the server does not wait for them. A
branch there would be a real checkpoint, taken with every agent paused:

- **Pause**: stop every agent's loop at the end of its current action (the runner can do this), and freeze the
  world (`tick freeze` in 1.21.1, which stops mobs, growth and dropped items).
- **The world**: `save-all flush`, then copy the world folder as `pnpm mc:snapshot` does (about 15 s with a restart).
- **The agents**: positions, look, inventory, what they have heard but not read, the Seen line's buffer, and the
  minds' and notebooks' state, as in the text checkpoint; the grove's season, the beacons' recorder and any phase
  state.
- **Resume**: restore the snapshot, place each bot where it stood with its inventory (`tp`, `clear`, `give`), load
  the minds, and start the loops from "the last action finished".

What is lost: an action interrupted by the pause (a walk, a dig) restarts as a new decision, and entities other
than the agents (dropped items in flight) are only as the snapshot caught them. Worth building when a Minecraft
question needs it; the text twin answers the counterfactuals first.
