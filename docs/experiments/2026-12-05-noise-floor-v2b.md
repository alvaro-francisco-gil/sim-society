# 2026-12-05-noise-floor-v2b: with the placement fix, does the world grade teach-skill@2 rules on new skills?

- **Status:** done
- **Verdict:** none
- **Direction:** D-teach-skill
- **Task:** teach-skill@2, level 3, dev seeds 2 and 3, 9-slot sand test pads, 4 kinds
- **Data:** scenarios built in `tests/teach-v2.e2e.test.ts` (`e2e-teach2-told`, `e2e-teach2-no-teacher`), world snapshot `base`
- **Code:** branch `teach-skill-v2` at 5e71cc8 (merged as d374932)
- **Runs:** `NOISE_SEEDS=2,3 pnpm test:e2e tests/teach-v2.e2e.test.ts`; 20261205-092402-e2e-teach2-told-e2e-s0, 20261205-092617-e2e-teach2-no-teacher-e2e-s0 (seed 2), 20261205-092831-e2e-teach2-told-e2e-s0, 20261205-093048-e2e-teach2-no-teacher-e2e-s0 (seed 3)
- **Budget:** planned 15 min wall time, no GPU / used 9 min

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
`pnpm research:teach <runs>`; n = 4 students per run, 9 slots.
- Knowing students, post-test of `told`: seed 2 mean 1.0, 4/4 exact; seed 3 mean 1.0, 4/4 exact. Pooled n=8:
  1.0 [1.0, 1.0], exact 8/8 [0.68, 1.0]. No placement was left refused.
- Guessing students: seed 3 0.278 in every test (chance 0.25). Seed 2: 0.0 in every test, all four students.
- Why seed 2 scored 0: the scripted guess was a hash of the slot number, which cycles through the four kinds
  slot by slot (red, blue, yellow, green, red...). Seed 2's rule is periodic too (green, yellow repeated after
  blue), so the two cycles were out of phase in every slot. The pads read back exactly what was laid.

The knowing prediction holds on both seeds; the guessing prediction fails on seed 2.

## Skeptic check
1. Controls ran: the guessers, but seed 2's guesser is not a chance control (periodic, phase-locked).
2. Noise: n=8 knowing students, all exact; the lower bound of exact matches is 0.68.
3. Seeds: two new dev skills; the placement fix held on both.
4. Calibration: not applicable.
5. The judge was frozen: `src/judge/` unchanged.
6. No look-ahead: knowing students know by construction.
7. Scope: scripted students only.
8. Held-out data untouched: dev seeds 2 and 3.

## Reading
With the placement fix, the world grades a knowing student right on all 16 knowing tests run since (8 here).
A-world-grade-valid holds for teach-skill@2 on dev seeds 0 to 3, within the body's fix. Seed 2's zero is a
defect of the control, not of the judge: a guess that repeats with the slot can line up with a repeating rule.
It also shows that guessing from a rhythm can score far from 1/K on a rule skill, in either direction; real
students' pre-tests are the chance control that matters for model experiments.

## Next
The guesser now scrambles its hash (4f709fd). Qwen experiments: 2026-12-05-told-ceiling-qwen and
2026-12-05-dialogue-qwen.
