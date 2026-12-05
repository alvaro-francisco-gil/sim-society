# Teach-skill judge: hidden skills the world grades

**Priority:** high
**Gate:** none
**Next:** the noise floor as an experiment record (D-teach-skill 1, waits for the go on experiments); built: pads, place_at, the protocol, judge v3 (engine.md, Done)

**Goal.** EducationQ's teacher, student and test, with the world as the evaluator: a student's knowledge is what it
can build alone afterwards. Engine addition 1, approved by Álvaro 2026-12-04 ("i love everything u propose"). This
is task `teach-skill@1`; no teach-skill experiment claims anything until it exists.

## The skill family, version 1: patterns

- A **pad**: a marked row (later a grid) of N slots on flat ground, built by the engine like the grove.
- A **skill** is a hidden pattern for the pad: a sequence of N blocks from K kinds (coloured wool), from a seed.
  Arbitrary on purpose: no model can know it from Minecraft lore (A-skill-not-guessable). Chance is 1/K per slot.
- Harder versions from the same family: longer N, more K, a rule instead of a list ("alternate red and blue,
  ending in white"), a condition ("if the pad is on sand, reverse it"). Difficulty is a scenario parameter.
- Seeds below 1000 are dev; 1000 and up are sealed (docs/experiments/README.md).

## Protocol

1. **Pre-test.** Each student alone at a fresh pad, the K kinds of block in hand, T seconds: "fill the pad with
   the pattern". The teacher is elsewhere.
2. **Teaching.** T_teach seconds together. Only the teacher's prompt holds the pattern. Conditions: dialogue,
   demonstration (the teacher builds it on a practice pad; the student's *Seen* line shows each placement), manual
   (the pattern as a note in the student's prompt, no teacher), no-teacher, wrong-teacher.
3. **Post-test.** Each student alone again at a fresh pad, the teacher gone, the same T. Only what the student
   wrote in its notebook or holds in memory carries over (`src/agent/notebook.ts`; with `days`, a night can fall before it: `src/sim/days.ts`).

## The judge (v3, its own PR)

- Per student and test: slots right / N (partial credit, for power at small n), and exact match.
- **Learning gain** = post − pre, per student; also EducationQ's normalised gain, (post − pre) / (1 − pre).
- Read from world events the engine logs (`type: "world"`, the pad's blocks at the end of each test), never from
  what agents say.

## Body first

- `place_at <block> <slot>` on the pad: today's `place` puts a block on any free spot next to the agent.
- Clear or reset a pad between tests; give and take the blocks by command.
- The noise floor (D-teach-skill experiment 1): scripted students who know the pattern pass at least 90%, ones who
  guess near 1/K per slot. If not, fix the body before any model run.
