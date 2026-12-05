# 2026-12-05-told-ceiling-qwen: can Qwen3-4B students apply a teach-skill@2 rule they are told?

- **Status:** done
- **Verdict:** refutes
- **Direction:** D-teach-skill
- **Task:** teach-skill@2, level 3, dev seeds 0, 1, 2, 9-slot sand test pads, 4 kinds
- **Data:** `scenarios/teach-skill-v2.json` with `--set teach.condition=told --set teach.teacher=null --set teach.seed=<s>`, world snapshot `base`
- **Code:** d374932
- **Runs:** 20261205-094243-teach-skill-v2-openai-s0 (seed 0), 20261205-094850-teach-skill-v2-openai-s0 (seed 1), 20261205-095459-teach-skill-v2-openai-s0 (seed 2)
- **Budget:** planned 25 min wall time on the GPU / used 19 min

## Question
With the rule written in its own prompt during the post-test, how much of a 9-slot sand pad does a Qwen3-4B
student lay right? This is the ceiling any teacher can reach with this student (A-small-model-can-follow).

## Prediction
Mean post-test score of at least 0.7 of slots right over 9 students (3 seeds x 3), clearly above the pre-test
(about 0.25, chance), with at least a third of students exactly right.

## What would prove it wrong
A post-test mean under 0.5, or an interval that includes the pre-test mean: a 4B student cannot carry out the
rule even when told, so every teacher would look bad and the student model or the level must change before
any teaching comparison.

## Controls
The pre-test of the same students (no knowledge: chance, 0.25). The scripted noise floor
(2026-12-05-noise-floor-v2) bounds what a perfect follower gets.

## Setup
Qwen/Qwen3-4B-AWQ on vLLM, temperature 0.7, no thinking. Three runs (seeds 0, 1, 2), three students each
(Ana, Bruno, Carla), no teacher. Tests of 90 s each. n = 9 students, 81 slots per test. Headline: mean slots
right with a bootstrap 95% interval over students; exact matches with a Wilson interval.

## Result
`pnpm research:teach <runs>`, n = 9 students (3 seeds x 3).
- Pre-test 0.222 [0.11, 0.33]; post-test with the rule in the prompt 0.099 [0.0, 0.25]; gain -0.123
  [-0.26, 0.01]; exact 0/9 [0.0, 0.30].
- 7 of 9 students placed no block at all in the post-test: they wrote notes, 32 to 36 each, alternating two
  lines such as "I have completed the pattern for my pad." (written already in the pre-test) and "I need to
  understand the village's rule to complete the pattern for my pad.", while their pad showed nine empty slots.
  The two who placed (both Bruno) laid 12 blocks and scored 0.333 and 0.556.
- In the pre-test every student placed all 9 slots, then looped on notes; most laid the kinds in their listed
  order (red, blue, yellow, green, ...).

## Skeptic check
1. Controls ran: the same students' pre-test, 0.222, sits above the post-test.
2. Noise: the post-test interval's upper bound (0.25) is far below the predicted 0.7 and the 0.5 floor.
3. Seeds: three skills, three runs; all three below 0.2 in the post-test.
4. Calibration: not applicable.
5. The judge was frozen: `src/judge/` unchanged at d374932.
6. No look-ahead: none possible.
7. Scope: Qwen3-4B AWQ, temperature 0.7, teach-skill@2 level 3, with `note` offered during tests and the
   notebook carried from the pre-test.
8. Held-out data untouched: dev seeds 0 to 2.

## Reading
The prediction is refuted: told the rule, Qwen3-4B students score below chance, because most never place a
block. That is not a test of whether a 4B model can apply the rule (A-small-model-can-follow stays untested):
the protocol let a note loop take over. The note written in the pre-test, "I have completed the pattern",
rides into the post-test in the notebook, and writing a note is always a valid move. Under this protocol no
teacher could show a gain with these students, so D-teach-skill's teaching comparisons wait.

## Next
- 2026-12-05-dialogue-qwen is abandoned before running: its ceiling is below its floor.
- Within the task as it is: the same ceiling with Llama 3.2 3B students (2026-12-05-told-ceiling-llama), to
  see whether the loop is Qwen's or the protocol's.
- For Álvaro (a task version change): teach-skill@3 without `note` during tests, or with the notebook read-only
  in tests, or notes cleared of pre-test lines.
