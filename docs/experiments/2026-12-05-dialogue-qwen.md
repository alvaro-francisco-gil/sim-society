# 2026-12-05-dialogue-qwen: is teach-skill@2 hard enough that a Qwen teacher cannot simply dictate it?

- **Status:** abandoned
- **Verdict:** none
- **Direction:** D-teach-skill
- **Task:** teach-skill@2, level 3, dev seeds 0, 1, 2, 9-slot sand test pads, 4 kinds
- **Data:** `scenarios/teach-skill-v2.json` with `--set teach.seed=<s>` (dialogue, teacher Tomas), world snapshot `base`
- **Code:** d374932
- **Runs:** none
- **Budget:** planned 25 min wall time on the GPU / used 0

## Question
With a Qwen3-4B teacher talking to Qwen3-4B students, does the post-test stay below the ceiling, so teaching
conditions have room to differ (A-skill-hard-enough)? On teach-skill@1 every student scored 1.0 after one
dictated line.

## Prediction
Mean post-test score between the pre-test and 0.9 over 9 students, and fewer than half the students exactly
right; mean gain above 0.

## What would prove it wrong
A post-test mean of 0.9 or more with most students exact (the rule is still dictated whole and copied: the
skill is too easy), or a gain whose interval includes 0 (nothing gets across, so conditions cannot differ
either, the other way).

## Controls
The pre-test (chance); the told ceiling (2026-12-05-told-ceiling-qwen) for what a student told the rule reaches.

## Setup
Qwen/Qwen3-4B-AWQ on vLLM for all four agents, temperature 0.7, no thinking. Three runs (seeds 0, 1, 2), teacher
Tomas, students Ana, Bruno, Carla; lesson of 150 s, tests of 90 s. Only the notebook carries between phases.
n = 9 students. Headline: post-test mean and gain with bootstrap 95% intervals over students; exact matches
with a Wilson interval.

## Result
Not run.

## Skeptic check
Not run.

## Reading
Abandoned before running: in 2026-12-05-told-ceiling-qwen, Qwen3-4B students told the rule scored 0.099, below their own pre-test, because the note loop kept them from placing. No teacher can show a gain under that ceiling.

## Next
Rerun this design once a told ceiling is well above chance (a fixed protocol, or another student model).
