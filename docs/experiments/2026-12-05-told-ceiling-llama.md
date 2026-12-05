# 2026-12-05-told-ceiling-llama: can Llama 3.2 3B students apply a teach-skill@2 rule they are told?

- **Status:** done
- **Verdict:** refutes
- **Direction:** D-teach-skill
- **Task:** teach-skill@2, level 3, dev seeds 0, 1, 2, 9-slot sand test pads, 4 kinds
- **Data:** `scenarios/teach-skill-v2.json` with `--set teach.condition=told --set teach.teacher=null --set teach.seed=<s> --agent-model <student>=AMead10/Llama-3.2-3B-Instruct-AWQ@http://127.0.0.1:8001/v1` for Ana, Bruno and Carla, world snapshot `base`
- **Code:** d374932
- **Runs:** 20261205-100247-teach-skill-v2-openai-s0 (seed 0), 20261205-100936-teach-skill-v2-openai-s0 (seed 1), 20261205-102054-teach-skill-v2-openai-s0 (seed 2); students on Llama, the idle Tomas on Qwen
- **Budget:** planned 25 min wall time on the GPU / used 24 min

## Question
With the rule written in its own prompt during the post-test, how much of a 9-slot sand pad does a Llama 3.2 3B
student lay right? This is the ceiling any teacher can reach with this student (A-small-model-can-follow).

## Prediction
After 2026-12-05-told-ceiling-qwen (0.099, a note loop): the loop is the protocol's, not Qwen's. Post-test mean
under 0.5 over 9 students, and at least 4 of 9 students placing fewer than 9 blocks in the post-test.

## What would prove it wrong
A post-test mean of 0.5 or more with most students placing a full pad: the loop was Qwen's, and Llama students
can serve as the student model of teach-skill@2 as it is.

## Controls
The pre-test of the same students (no knowledge: chance, 0.25); the Qwen ceiling, 0.099. The scripted noise floor
(2026-12-05-noise-floor-v2b) bounds what a perfect follower gets.

## Setup
AMead10/Llama-3.2-3B-Instruct-AWQ on vLLM (port 8001, docs/decisions/0003), temperature 0.7. Three runs (seeds 0, 1, 2), three students each
(Ana, Bruno, Carla), no teacher. Tests of 90 s each. n = 9 students, 81 slots per test. Headline: mean slots
right with a bootstrap 95% interval over students; exact matches with a Wilson interval.

## Result
`pnpm research:teach <runs>`, n = 9 students.
- Pre-test 0.259 [0.16, 0.37]; post-test with the rule in the prompt 0.247 [0.12, 0.36]; gain -0.012
  [-0.07, 0.06]; exact 0/9 [0.0, 0.30].
- No note loop: every student placed at least 9 blocks in the post-test (9 to 37 placements, re-laying slots),
  with 7 to 15 notes.
- The pads do not follow the rule. Seed 2's rule (green, yellow repeated, blue last, reversed on sand) asks for
  blue, yellow, green, yellow, ...; Bruno laid green, green, yellow, green, ... blue: the stone version shifted
  by one slot, which scores 0 slot by slot. Others mixed kinds the rule does not use.

## Skeptic check
1. Controls ran: the pre-test (0.259) and the Qwen ceiling (0.099).
2. Noise: the post-test interval (0.12 to 0.36) holds chance and excludes 0.5.
3. Seeds: three skills; none above 0.3 in the post-test.
4. Calibration: not applicable.
5. The judge was frozen: unchanged at d374932.
6. No look-ahead: none possible.
7. Scope: Llama 3.2 3B AWQ, temperature 0.7, teach-skill@2 level 3.
8. Held-out data untouched: dev seeds 0 to 2.

## Reading
The post-test is under 0.5 as predicted, but the predicted mechanism is wrong: Llama students do not loop on
notes, they lay full pads that do not follow the rule. So the note loop is Qwen's (F-note-loop keeps its
scope), and level 3 is beyond both small students even when the rule is in front of them. Slot-by-slot
scoring also gives nothing for the right rhythm one slot off, which hides partial understanding.

## Next
- The level is a parameter of teach-skill@2: the same ceiling at level 2 (no reversal, stone test pads) with
  Llama students, 2026-12-05-told-ceiling-llama-l2. If it reaches 0.7, teaching comparisons run there.
- For Álvaro: whether the judge should also score the rule's rhythm (a shift-tolerant score), a judge change.
