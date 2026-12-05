# 2026-12-05-noise-floor-v2b: with the placement fix, does the world grade teach-skill@2 rules on new skills?

- **Status:** planned
- **Verdict:** none
- **Direction:** D-teach-skill
- **Task:** teach-skill@2, level 3, dev seeds 2 and 3, 9-slot sand test pads, 4 kinds
- **Data:** scenarios built in `tests/teach-v2.e2e.test.ts` (`e2e-teach2-told`, `e2e-teach2-no-teacher`), world snapshot `base`
- **Code:** branch `teach-skill-v2` at 5e71cc8
- **Runs:** `NOISE_SEEDS=2,3 pnpm test:e2e tests/teach-v2.e2e.test.ts`; run ids pending
- **Budget:** planned 15 min wall time, no GPU / used pending

## Question
After the fix for refused placements (2026-12-05-noise-floor-v2), does a knowing scripted student lay a
teach-skill@2 rule right, on skills not used before, while guessers stay at chance?

## Prediction
Knowing students score at least 0.9 in the post-test of `told` on both seeds, with no refused placement left
standing; guessers between 0.1 and 0.45 in every test.

## What would prove it wrong
A knowing student under 0.9 again: the second fix the kill criterion of D-teach-skill allows is spent, and the
skill family's body needs a redesign before any model run.

## Controls
The guessing students; the earlier noise floor on seeds 0 and 1.

## Setup
As 2026-12-05-noise-floor-v2, on seeds 2 and 3, with the fix. n = 4 students per run.

## Result
pending

## Skeptic check
pending

## Reading
pending

## Next
pending
