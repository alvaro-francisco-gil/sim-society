# Transmission chains

A skill passed A → B → C → D, each learner meeting only the one before, and every link graded by the
world. How much of a rule survives each hand-over, and whether showing decays slower than telling.

## A chain scenario

```json
"chain": { "links": ["Ana", "Bruno", "Carla", "Dario"], "mode": "talk", "level": 1, "seed": 0,
           "slots": 9, "kinds": 4, "lessonSeconds": 60, "testSeconds": 60 }
```

`scenarios/chain.json` is a four-link example (a plumbing scenario until an experiment record names it).
Run it with `pnpm sim run scenarios/chain.json --setting text`. Change the mode with
`--set chain.mode=show`.

- **The rule** is teach-skill@2's family (`src/sim/teach.ts`): a repeating sequence; from level 2 an end
  block; at level 3 reversed on sand. Test pads differ from the practice pad in length (and at level 3 in
  ground), so a copied example fails and only the rule carries over.
- **Phases.** `test-0`: the first link is tested alone on its own pad (the chain's starting fidelity; off
  with `testFirst: false`). Then, per hand-over i: `lesson-i`, where link i−1 teaches link i, the two of
  them alone; and `test-i`, where link i is tested alone.
- **Who meets whom.** Only the two agents of a lesson act in it. Everyone else is parked far off and
  apart. What anyone heard before their own phase is dropped when it starts, so nobody overhears a lesson
  before their turn. A teacher who has taught takes part in nothing later: it has left.
- **What carries over.** The first link is told the rule in every brief. A middle link has only its
  notebook (and, with `keepMemory`, its recent steps), so what it passes on is what it wrote down.
- **Modes.**
  - `talk`: the teacher may say, whisper and walk.
  - `show`: it may only lay the rule on the practice pad, which the learner sees, and cannot speak.
  - `talk-and-show`: both.

  The learner may always talk and take notes. A teacher is told the rule only in words, never the
  practice pad's layout: the first link must work the example out, as a middle link would.

## What is logged and read

- `world` events: `chain: "setup"` (links, mode, rule, pattern); `chain: "test"` for each link (its
  pad, and whom it learned from); `chain: "shown"` for what a teacher laid on the practice pad.
- `src/analysis/chain.ts` (in `analysis.json`, `pnpm sim analyze`, and the replay page's analysis
  section) gives:
  - each link's score in order, graded as the judge grades a teach-skill test;
  - the drop at each hand-over and the mean drop;
  - how many links were exact, and chance.

  The run's console line prints the curve, e.g. `Ana 1 → Bruno 1 → Carla 0.56 → Dario 0.33`. The judge
  does not read chains.

## First plumbing check (2026-12-08; a test, not an experiment, no record)

Qwen3-4B, `scenarios/chain.json` (talk, level 1, seed 0): all four links laid the rule exactly
(`Ana 1 → Bruno 1 → Carla 1 → Dario 1`).
- Dario heard only Carla.
- Lessons were talkative: Carla said 168 things in her two phases.

Level 1 is easy for a 4B model told the rule. The decay a chain is built to show needs harder levels
or longer chains. Run `20261208-091237-chain-text-openai-s0-8f2a`.

Harder levels, same day (`--set chain.level=…`, seed 0; tests, no record):

| Level, mode | Ana → Bruno → Carla → Dario | Run |
|---|---|---|
| 2, talk | 1 → 0.33 → 0.33 → 0.22 | the run after `…092453…` |
| 3, talk | 1 → 0.22 → 0.22 → 0.22 | `20261208-092212-chain-text-openai-s0-d86e` |
| 3, show | 1 → 0.22 → 0.33 → 0.33 | `20261208-092453-chain-text-openai-s0-8e86` |

From level 2 the rule is lost at the first hand-over, and the log shows where: Ana told it almost
right ("repeat yellow, red, green, and then blue for the last slot"), Bruno wrote it down as a cycle
of four ("yellow, red, green, blue repeated") and laid that, which matches the true pad on 3 of 9
slots. Ana then praised a pad she had not checked. So at Qwen3-4B the chain shows a cliff, not a
decay; a gentler curve needs level 1½ (an end block without the reversal is level 2), longer lessons,
a learner who must lay the practice pad before the lesson ends, or a stronger model.

## Not built

- **Minecraft.** The runner refuses a chain for now. It would need test pads per link, the practice
  pad, and teleporting the waiting agents out of sight and earshot (hearing by distance with walls, or
  far off). These are the pieces the teach-skill and diffusion runners already have.
- **Branching.** Chains in the text twin can be branched like any text run (`docs/branches.md`), e.g.
  removing a middle link.
