# 2026-12-05-noise-floor-v2: does the world grade teach-skill@2 rules, and do guesses stay at chance?

- **Status:** planned
- **Verdict:** none
- **Direction:** D-teach-skill
- **Task:** teach-skill@2, level 3, dev seeds 0 and 1, 9-slot sand test pads, 4 kinds
- **Data:** scenarios built in `tests/teach-v2.e2e.test.ts` (scenario ids `e2e-teach2-told`, `e2e-teach2-no-teacher`), world snapshot `base`
- **Code:** branch `teach-skill-v2` at 0269559 (merged commit recorded after the run)
- **Runs:** `pnpm test:e2e tests/teach-v2.e2e.test.ts`; run ids pending
- **Budget:** planned 20 min wall time, no GPU / used pending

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
pending

## Skeptic check
pending

## Reading
pending

## Next
pending
