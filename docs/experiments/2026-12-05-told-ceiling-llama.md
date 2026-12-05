# 2026-12-05-told-ceiling-llama: can Llama 3.2 3B students apply a teach-skill@2 rule they are told?

- **Status:** planned
- **Verdict:** none
- **Direction:** D-teach-skill
- **Task:** teach-skill@2, level 3, dev seeds 0, 1, 2, 9-slot sand test pads, 4 kinds
- **Data:** `scenarios/teach-skill-v2.json` with `--set teach.condition=told --set teach.teacher=null --set teach.seed=<s> --agent-model <student>=AMead10/Llama-3.2-3B-Instruct-AWQ@http://127.0.0.1:8001/v1` for Ana, Bruno and Carla, world snapshot `base`
- **Code:** d374932
- **Runs:** pending
- **Budget:** planned 25 min wall time on the GPU / used pending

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
pending

## Skeptic check
pending

## Reading
pending

## Next
pending
