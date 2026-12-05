# 2026-12-05-told-ceiling-llama-l2: can Llama 3.2 3B students apply a level-2 rule they are told?

- **Status:** done
- **Verdict:** refutes
- **Direction:** D-teach-skill
- **Task:** teach-skill@2, level 2 (sequence and end block, no reversal), dev seeds 0, 1, 2, 9-slot stone test pads, 4 kinds
- **Data:** `scenarios/teach-skill-v2.json` with `--set teach.level=2 --set teach.condition=told --set teach.teacher=null --set teach.seed=<s> --agent-model <student>=AMead10/Llama-3.2-3B-Instruct-AWQ@http://127.0.0.1:8001/v1` for Ana, Bruno and Carla, world snapshot `base`
- **Code:** d374932
- **Runs:** 20261205-103140-teach-skill-v2-openai-s0 (seed 0), 20261205-103753-teach-skill-v2-openai-s0 (seed 1), 20261205-104414-teach-skill-v2-openai-s0 (seed 2)
- **Budget:** planned 25 min wall time on the GPU / used 19 min

## Question
At level 2 (repeat a sequence from slot 1, a fixed last block, test pads on stone), how much of a 9-slot pad
does a Llama 3.2 3B student lay right with the rule in its prompt? If the ceiling is high, teaching
comparisons can run at level 2.

## Prediction
Post-test mean at least 0.6 over 9 students, above the pre-test, with at least 3 of 9 students exact.

## What would prove it wrong
A post-test mean under 0.5: even a two-part rule written in the prompt is beyond these students, and
teach-skill@2 needs a level-1 or a different student before any teaching comparison.

## Controls
The pre-test of the same students; the level-3 ceiling (0.247, 2026-12-05-told-ceiling-llama).

## Setup
As 2026-12-05-told-ceiling-llama, with level 2. n = 9 students; bootstrap intervals over students, Wilson for
exact matches.

## Result
`pnpm research:teach <runs>`, n = 9 students.
- Pre-test 0.197 [0.11, 0.27]; post-test with the level-2 rule in the prompt 0.271 [0.17, 0.38]; gain 0.074
  [-0.04, 0.21]; exact 0/9 [0.0, 0.30].
- Students start right and drift. Seed 2 (green, yellow repeated, blue last): Ana laid green, yellow, green,
  then blue in slot 4, yellow, red, red, green, blue; the first three slots and the last are right, the middle
  is not the rule's rhythm. Every student laid the end block's kind somewhere, often more than once.

## Skeptic check
1. Controls ran: the pre-test (0.197) and the level-3 ceiling (0.247).
2. Noise: the post-test interval (0.17 to 0.38) holds chance and excludes 0.5; the gain's interval holds 0.
3. Seeds: three skills; no run above 0.3.
4. Calibration: not applicable.
5. The judge was frozen: unchanged at d374932.
6. No look-ahead: none possible.
7. Scope: Llama 3.2 3B AWQ, temperature 0.7, teach-skill@2 level 2, stone test pads.
8. Held-out data untouched: dev seeds 0 to 2.

## Reading
Refuted: without the reversal, a Llama 3.2 3B student told the rule still lays about chance. It begins in the
rule's rhythm and loses it after two or three slots, one placement per turn, with only the pad's state and its
last steps to keep its place. Applying a repeating rule across nine slots, a block at a time, is beyond these
students as the protocol stands; level is not the only obstacle.

## Next
The last level left inside teach-skill@2: level 1 (the sequence alone), 2026-12-05-told-ceiling-llama-l1. If
that fails too, the next steps are Álvaro's: larger students (the lab server), or a protocol that lets a student
plan a whole pad in one action (a task version change).
