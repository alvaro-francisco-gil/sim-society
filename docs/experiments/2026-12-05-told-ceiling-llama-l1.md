# 2026-12-05-told-ceiling-llama-l1: can Llama 3.2 3B students apply a level-1 rule they are told?

- **Status:** planned
- **Verdict:** none
- **Direction:** D-teach-skill
- **Task:** teach-skill@2, level 1 (a repeating sequence alone), dev seeds 0, 1, 2, 9-slot stone test pads, 4 kinds
- **Data:** `scenarios/teach-skill-v2.json` with `--set teach.level=1 --set teach.condition=told --set teach.teacher=null --set teach.seed=<s> --agent-model <student>=AMead10/Llama-3.2-3B-Instruct-AWQ@http://127.0.0.1:8001/v1` for Ana, Bruno and Carla, world snapshot `base`
- **Code:** d374932
- **Runs:** pending
- **Budget:** planned 25 min wall time on the GPU / used pending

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
pending

## Skeptic check
pending

## Reading
pending

## Next
pending
