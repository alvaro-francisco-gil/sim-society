# Experiments: the rules

The method is agent-research's `running-experiments` skill; this file names this repo's paths and answers. It wins
where they differ.

## A record

`docs/experiments/<id>.md`, id `YYYY-MM-DD-<slug>`: the fields Status, Verdict, Direction, Task, Data, Code, Runs,
Budget, then the nine sections Question, Prediction, What would prove it wrong, Controls, Setup, Result, Skeptic
check, Reading, Next. Committed with Status `planned`, its ledger row and its map tags **before** any run starts.
`pnpm research:ledger` and `pnpm research:map --check` run in CI.

- **Status:** planned | running | done | abandoned | crashed
- **Verdict:** supports | refutes | inconclusive | artefact | none
- **Data** is the scenario file and its hash, the world snapshot and its hash: runs carry both in `manifest.json`.
- **Runs** are run ids under `SIM_HOME/runs/`. Runs stay out of git; records cite aggregates only.
- Every headline number carries its n and a 95% interval (Wilson for proportions, bootstrap otherwise). n is
  students tested, not steps.

## The judge per task

| Task | Version | Judge | Status |
|---|---|---|---|
| teach-skill | 1 | `src/judge/` v3 (`teaching`: pre and post per student, gain, normalised gain) and the pattern family in `src/sim/teach.ts` | built 2026-12-04; noise floor clean as a plumbing check; skill family too easy, see A-skill-hard-enough |
| teach-skill | 2 | `src/judge/` v3, unchanged; the rule family in `src/sim/teach.ts` (`version: 2`): a repeating sequence, an end block, reversed on sand; taught on a 6-slot stone practice pad, tested on 9-slot sand pads | built 2026-12-05 (Álvaro's go on harder skills, 2026-12-05: "ok, go ahead"); `scenarios/teach-skill-v2.json` |
| academy | - | to define after teach-skill | - |
| commons | 1 | `src/judge/` v2: the grove trajectory | built |

Experiments never change `src/judge/` or a task's skill family. Changing either is its own PR with a new version.

## Dev and held-out

There is no time here: independence comes from **sealed skills** and a **sealed model family**.

| Held-out set | What | Read by | Reads used |
|---|---|---|---|
| sealed skills | teach-skill seeds 1000 and up: never run while developing | pre-registered confirmation runs | 0 of 3 per direction |
| sealed model | a second open model family (to name when the server arrives), never used while choosing conditions | pre-registered confirmation runs | 0 of 3 per direction |

Iterate on dev skills (seeds below 1000). At most two variants per dev question, then a new question or a
confirmation.

## Controls every teach-skill experiment carries

- **no-teacher:** the student alone, same time budget: what guessing and exploring give.
- **manual:** the skill given as text during the lesson, no teacher.
- **told:** the skill in the student's prompt during the post-test: the ceiling (A-small-model-can-follow).
- **wrong-teacher:** a teacher with a wrong version: shows the student follows teaching at all.
- **scripted-knows / scripted-guesses:** the judge's own validity (A-world-grade-valid).
