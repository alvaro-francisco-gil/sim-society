# 2026-12-05-told-ceiling-qwen: can Qwen3-4B students apply a teach-skill@2 rule they are told?

- **Status:** planned
- **Verdict:** none
- **Direction:** D-teach-skill
- **Task:** teach-skill@2, level 3, dev seeds 0, 1, 2, 9-slot sand test pads, 4 kinds
- **Data:** `scenarios/teach-skill-v2.json` with `--set teach.condition=told --set teach.teacher=null --set teach.seed=<s>`, world snapshot `base`
- **Code:** d374932
- **Runs:** pending
- **Budget:** planned 25 min wall time on the GPU / used pending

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
pending

## Skeptic check
pending

## Reading
pending

## Next
pending
