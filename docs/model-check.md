# Is a model good enough for the academy?

`pnpm probe probes/model-check.json` answers it in about ten minutes, in the text twin, with whichever model
`LLM_BASE_URL` and `LLM_MODEL` name. A test, not an experiment: no record, no finding.

It crosses two ways a student meets teach-skill@2's rule with two levels, two seeds each (two different rules), three students a run:

- **told**: the rule is written in the student's instructions. Can the model follow a rule at all?
- **taught**: a teacher agent of the same model explains it in conversation. Can the model pass a rule on and
  learn it from a peer? The academy (D-academy) is made of this.

Both use the standard student setup (place_at, a counted pad, no notes in tests). The table gives the strict
post-test, the share of exact pads and the shifted score (judge 4). Guessing scores 0.25 strict.

A run that gets no model reply is reported as failed, not as zeros, and the probe stops before starting if the
server does not answer.

## Qwen3-4B AWQ, this machine (2026-12-09)

Read with care: until 2026-12-22 both seeds of a cell had the same rule, and rules differ more than models do. Over 16
rules the told cell at level 3 is 0.60, not 1.00 (docs/test-log.md).

| | level 2 | level 3 |
|---|---|---|
| told | 0.98 strict, 5 of 6 exact | 1.00, 6 of 6 exact |
| taught | 0.78, 4 of 6 exact | 0.26 (chance), 0 exact; shifted 0.52 |

An earlier run of the same told cells gave 0.74 at level 3 (2 of 6 exact): with sampling on, one run of two
seeds varies by that much, so read differences under about 0.2 as noise.

So a 4B model follows a told rule; what it cannot do is teach or learn the harder rule from another agent,
the same cliff the transmission chains showed (`docs/chains.md`). **The bar proposed for a candidate model:
taught at level 3 at or above 0.8 strict.** Below it, structures and incentives in the academy would be
measured against a floor no structure can lift.

Against the lab server, once there is access:

    LLM_BASE_URL=http://<server>:<port>/v1 LLM_MODEL=<model> pnpm probe probes/model-check.json --parallel 6

## With Claude

Claude may be the student, the teacher or both, capped (AGENTS.md, "Hard stops"); it ignores seed and
temperature. It does not run without a cap: `CLAUDE_CALLS`, counted over every run that
names the same `CLAUDE_CALLS_FILE` (one line a call), and a run that meets the cap ends in an error, so no score is read
from agents that went silent.

**Which subscription, and whether at all** (`src/llm/claude-account.ts`, Álvaro 2026-12-29). A week's use is a budget spent
evenly, and what is unused at the reset is lost. Before a run each account in `CLAUDE_ACCOUNTS` (names of `cs --accounts`,
comma-separated; `ghostaff,personal` unless said, both allowed by Álvaro on 2026-12-29) is asked one word, which brings its limits. The one furthest behind the pace
is used, if it is at least 20 points of the week behind, under half of its five hours and under 85% of its week; if none is,
the run does not start and says why. A run going on stops at 80% of the five hours or 90% of the week. Only Haiku
runs this way. Anything else needs Álvaro's word, and then `CLAUDE_ACCEPTED=<account>` skips the check at the start.

    export CLAUDE_CALLS=300 CLAUDE_CALLS_FILE=$HOME/.cache/sim-society/claude-calls/<test>.log CLAUDE_MODEL=haiku
    pnpm sim run scenarios/teach-skill-v2.json --setting text --backend claude                    # Claude as everyone
    pnpm sim run scenarios/teach-skill-v2.json --setting text --agent-model Tomas=claude:haiku    # Claude teaches the local model

Claude Haiku against the bar (2026-12-22, two rules, three students each): taught at level 3 it scores 1.00, so the
exercise can show an effect once the minds are strong enough. That cell alone does not prove learning, because the
teacher knows the test's pad and recites its answer. With tests the teacher is not told of (`unannounced`,
docs/course.md), on lengths no lesson gave for sand, all six students laid the sand pad exactly and four of six the
stone one (one of the four may have copied an example); the two others left it empty, as their teacher had told them not to guess on stone (docs/test-log.md).
Claude teaching Qwen3-4B does not lift it at level 3 (0.33 over both pads, against 0.31 when Qwen teaches; two rules),
so at that level the student is the limit, not the lesson: the bar is one for the students' model.
