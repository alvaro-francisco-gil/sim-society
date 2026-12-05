# 2026-12-05-noise-floor-v2: does the world grade teach-skill@2 rules, and do guesses stay at chance?

- **Status:** done
- **Verdict:** none
- **Direction:** D-teach-skill
- **Task:** teach-skill@2, level 3, dev seeds 0 and 1, 9-slot sand test pads, 4 kinds
- **Data:** scenarios built in `tests/teach-v2.e2e.test.ts` (scenario ids `e2e-teach2-told`, `e2e-teach2-no-teacher`), world snapshot `base`
- **Code:** branch `teach-skill-v2` at 0269559 (merged as d374932, with the fix)
- **Runs:** `pnpm test:e2e tests/teach-v2.e2e.test.ts`: 20261205-091247-e2e-teach2-told-e2e-s0, 20261205-091503-e2e-teach2-no-teacher-e2e-s0 (seed 0), 20261205-091720-e2e-teach2-told-e2e-s0, 20261205-091936-e2e-teach2-no-teacher-e2e-s0 (seed 1)
- **Budget:** planned 20 min wall time, no GPU / used 9 min

## Question
On teach-skill@2 (a rule, applied to a 9-slot sand pad), does the world grade a student who knows the skill
as knowing it, and a student who guesses at chance? Tests A-world-grade-valid for version 2.

## Prediction
Scripted students who know the skill score at least 0.9 of slots right in the post-test of `told`, on both
seeds. Scripted students who guess score between 0.1 and 0.45 in every test (chance is 0.25 per slot).

## What would prove it wrong
A knowing student under 0.9 (the body or the sand pad loses blocks, or the pad is read wrong), or guessers
outside [0.1, 0.45] (the judge leaks the skill, or the pad reads back something other than what was laid).

## Controls
The guessing students are the control for the knowing ones; the `no-teacher` run repeats the guess without any
lesson phase content.

## Setup
Four scripted students per run, no model. Per seed two runs: `told` (students guess in the pre-test, lay the
known pattern in the post-test) and `no-teacher` (guess in both). Test phases of 45 s. A guess is a fixed hash
of student, seed, slot and phase, so a run is repeatable. n = 36 slots per test per seed (4 students x 9 slots).

## Result
`pnpm research:teach <runs>`; scores are slots right out of 9, n = 4 students per run.
- Knowing students, post-test of `told`: seed 0 mean 1.0, 4 of 4 exact; seed 1 mean 0.833, 3 of 4 exact.
  Pooled n=8: 0.917 [0.75, 1.0], exact 7/8 [0.53, 0.98].
- Guessing students: pre and post 0.222 (seed 0) and 0.333 (seed 1); pooled n=8, 0.278 [0.19, 0.33], every test.
- The one miss (seed 1, FloorBruno): slots 1 to 3 laid, then the server refused slot 4 ("Server refused to
  place yellow_wool ... the block is still air") on every retry for the rest of the test, from the same spot
  at the edge of the stand.

The prediction fails on seed 1 (0.833 < 0.9) and holds on seed 0; the guess prediction holds everywhere.

## Skeptic check
1. Controls ran: the guessing students, at chance (0.278 against 0.25).
2. Noise: n is small (8 students); the knowing interval reaches 0.75.
3. Seeds: two; the miss is one student on one seed.
4. Calibration: not applicable.
5. The judge was frozen: `src/judge/` unchanged on the branch.
6. No look-ahead: the scripted student knows the pattern by construction; that is the point of the control.
7. Scope: scripted students only; says nothing about models.
8. Held-out data untouched: dev seeds 0 and 1.

## Reading
The world grades a knowing student right whenever the body can place the block; guesses stay at chance and the
sand pads read back what was laid. The miss is the body: a placement the server refuses from one standing spot
is retried from the same spot until the test ends. A-world-grade-valid holds for the judge, not yet for the
body. First of the two fixes the kill criterion allows.

## Next
Fixed on the branch (2423ff0: on a refusal, step onto the stand spot and try once more). Rerun the noise floor
on new dev seeds with the fix: 2026-12-05-noise-floor-v2b.
