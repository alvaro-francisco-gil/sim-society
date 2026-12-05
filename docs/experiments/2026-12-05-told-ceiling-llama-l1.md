# 2026-12-05-told-ceiling-llama-l1: can Llama 3.2 3B students apply a level-1 rule they are told?

- **Status:** done
- **Verdict:** supports
- **Direction:** D-teach-skill
- **Task:** teach-skill@2, level 1 (a repeating sequence alone), dev seeds 0, 1, 2, 9-slot stone test pads, 4 kinds
- **Data:** `scenarios/teach-skill-v2.json` with `--set teach.level=1 --set teach.condition=told --set teach.teacher=null --set teach.seed=<s> --agent-model <student>=AMead10/Llama-3.2-3B-Instruct-AWQ@http://127.0.0.1:8001/v1` for Ana, Bruno and Carla, world snapshot `base`
- **Code:** d374932
- **Runs:** 20261205-105134-teach-skill-v2-openai-s0 (seed 0), 20261205-105807-teach-skill-v2-openai-s0 (seed 1), 20261205-110439-teach-skill-v2-openai-s0 (seed 2)
- **Budget:** planned 25 min wall time on the GPU / used 20 min

## Question
At level 1 (repeat a sequence from slot 1, test pads on stone), how much of a 9-slot pad
does a Llama 3.2 3B student lay right with the rule in its prompt? If the ceiling is high, teaching
comparisons can run at level 1.

## Prediction
After levels 3 and 2: post-test mean under 0.5 over 9 students (the drift is in placing slot by slot, not in
the rule's parts).

## What would prove it wrong
A post-test mean of 0.5 or more: the end block or the reversal was what students could not follow. Under 0.5:
even a repeating sequence written in the prompt is beyond these students, and
teach-skill@2 needs larger students or a new protocol before any teaching comparison.

## Controls
The pre-test of the same students; the level-3 and level-2 ceilings (0.247 and 0.271).

## Setup
As 2026-12-05-told-ceiling-llama, with level 1. n = 9 students; bootstrap intervals over students, Wilson for
exact matches.

## Result
`pnpm research:teach <runs>`, n = 9 students.
- Pre-test 0.296 [0.21, 0.38]; post-test with the level-1 rule in the prompt 0.296 [0.16, 0.43]; gain 0.0
  [-0.17, 0.16]; exact 0/9 [0.0, 0.30].
- Seed 0 (yellow, red, green repeated): Ana laid yellow, blue, green, yellow, red, green, red, yellow, green;
  slots 1, 3 to 6 and 9 right, a kind the rule never names in slot 2. Every pad drifts the same way: some
  stretches in rhythm, broken by a slot or two.

## Skeptic check
1. Controls ran: the pre-test (0.296) and the level-2 and level-3 ceilings (0.271, 0.247).
2. Noise: the post-test interval's upper bound (0.43) is under 0.5; the gain's interval holds 0.
3. Seeds: three skills; the best run 0.407.
4. Calibration: not applicable.
5. The judge was frozen: unchanged at d374932.
6. No look-ahead: none possible.
7. Scope: Llama 3.2 3B AWQ, temperature 0.7, teach-skill@2 level 1, stone test pads.
8. Held-out data untouched: dev seeds 0 to 2.

## Reading
Supported: even a repeating sequence of two or three kinds, written in the prompt, is laid at chance by a
Llama 3.2 3B student, one block per turn over nine slots. With levels 2 and 3 this closes the question inside
teach-skill@2 as it stands: the told ceiling of these small students sits at chance at every level, so no
teaching condition can show a gain with them, and A-small-model-can-follow is refuted for Llama 3.2 3B (and
untested for Qwen3-4B, whose ceiling the note loop hides).

## Next
Both ways forward stop for Álvaro: larger students (on the lab server), or a protocol change, a task version,
that lets a student lay a whole pad in one action or keeps the slot count in view. The research map also asks
the next experiment to leave teach-skill/told/minecraft.
