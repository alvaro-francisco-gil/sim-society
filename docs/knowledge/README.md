# Knowledge: start here

What an agent needs before doing research here: what we believe, why, what the field knows, what to try next.
Agents keep it current as part of every experiment and every paper read.

## The questions

**How can a setting foster learning?** is the ultimate concern; **how does a society of agents move** (social energy, how
an action or a piece of knowledge spreads) is a question in its own right and the ground the first stands on. Both, the
lines of work and the stage (tools that experiments plug in, before experiments) are in [goals.md](goals.md).

In order: an open world where people live on their own, and a school, a teacher or a rule tested as a change to it
(`village`), with the academy's structures and practices as those changes (`academy`) and agents teaching agents a skill
the world grades as its measure (`teach-skill`, after EducationQ). Running through all: what an embodied world
(Minecraft) shows that text-only agents do not.

## Project rules

- **The world grades the learning.** Learning is measured by what an agent can do alone in the world afterwards,
  checked from the world's blocks and the log, never by a model's opinion of what it knows. (Proposed 2026-12-03;
  Álvaro, 2026-12-04: "The world can grade the learning. i love this concept".)
- **Every claim names its setting.** Results come from simulated agents; none is written up as a fact about people.
- **No data about real people, ever.** Scenarios draw only on published, public descriptions of how educational
  settings are organised. The public repo names no field study, lab or institution behind the research until
  Álvaro says so. (Álvaro, 2026-12-04, approving the data rules: "i love everything u propose".)
- **Theory vocabulary is a confound.** Models have read the sociology; a result that depends on prompts carrying a
  theory's words needs a run with prompts free of them before it counts.
- **The research is decided: D-village, with D-academy's conditions tested inside it** (Álvaro, 2026-12-28 and 2026-12-09, "go"; see directions.md). Recorded experiments wait for a stronger open
  model, on the lab server, once access comes (Álvaro, 2026-12-09: "for 2 we need to wait"). Until
  then tests on the GPU are allowed, records are not (2026-12-05: "now only testing"). What runs alone is in `AGENTS.md`.

## Reading order

0. [goals.md](goals.md).
1. [findings.md](findings.md), all of it.
2. [directions.md](directions.md) and the Phase, then [research-map.md](research-map.md) and
   [assumptions.md](assumptions.md).
3. [../experiments/ledger.md](../experiments/ledger.md); open only the records you need.
4. The state-of-the-art page of your task, under [sota/](sota/).
5. Only then the plans (`docs/plans/`).

Archives (`*-archive.md`) are not read up front: open one when tracing history or before proposing something a
closed direction may have tried.

## Map

| Path | Holds | Changes when |
|---|---|---|
| goals.md | The questions, the stage, the lines, the dial | Álvaro says so |
| findings.md | Claims with status, confidence, scope, evidence | An experiment confirms, refutes or scopes a claim |
| directions.md | Ranked directions, the Phase | A direction opens, moves or closes |
| assumptions.md | Untested assumptions | A result rests on a new one |
| research-map.md | Axes, the phase rule, generated coverage | A ledger row is added |
| sota/, papers/ | The field, per task; one digest per paper (the bibliography) | A paper is read |
