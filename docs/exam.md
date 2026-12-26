# Exams: what each student can do alone

A quest finished on the campus is a team's, and one hearing shows the recipe to all of it, so quests do not measure
what each student learned. A scenario's `exam` block does: every student is tested alone, at its own pad, on an
invented rule that only the teacher was told. Whatever a student knows of it came through someone. Code:
`src/sim/exam.ts`; numbers: `src/analysis/exam.ts` (not the judge, whose `scoreTest` it uses).

Absent, a run is as it was. It needs an institution with a timetable, and combines with days, a project, an economy
and hunger. It works in both settings, in Minecraft with people in the run too (below).

```json
"exam": { "seed": 3, "level": 2, "slots": 9, "kinds": 4, "holders": ["teacher"], "teach": ["class"], "seconds": 60, "eachDay": false }
```

| Setting | Default | What |
|---|---|---|
| `seed`, `level`, `slots`, `kinds` | -, 2, 9, 4 | The rule, of the teach-skill@2 family (`src/sim/teach.ts`): a repeating sequence; from level 2 an end block; at level 3 reversed on sand. Dev seeds only (below 1000) |
| `holders` | `["teacher"]` | Who is told the rule: roles, or agents by name; `[]` for nobody. A student who holds it is tested too, and left out of the means |
| `teach` | `["class"]` | The periods whose brief tells the holders the rule and to teach it. `[]`: nobody is ever told it, a control |
| `written` | `"none"` | What the students read in the `teach` periods, in their brief and never again. `"whole"`: the rule. `"parts"`: its parts, dealt among a team's members (without a project, among groups of three), so only the team together holds it. `holders: []` keeps the teacher out of it. The analysis adds, for the last exam, the mean over the parts each read and over those it did not (`parts`) |
| `teacherAid` | `"none"` | `"script"`: the holders are asked to begin with the rule, word for word. Without it a teacher with quests to teach too may never name the rule: 5 of 12 one-day runs on Qwen3-8B (docs/test-log.md, 24 Dec) |
| `studentAid` | `"none"` | `"notes"`: in the `teach` periods the students are asked to write the rule itself in their notebook. Many write only that they were told it, and those hardly ever lay it (docs/test-log.md, 25 Dec). Asked so, many write a made-up rule before they have heard the real one (26 Dec). `"notes-once-heard"`: the same, and to write nothing about it until it has been said to them |
| `unannounced` | false | The holders are not told the exam pad's length and ground, so they cannot dictate it. Use it in new tests |
| `role` | `"student"` | Who is tested |
| `before`, `after`, `eachDay` | true, true, false | Before the first day (and the presentation day), after the last, and as each day ends, before its night |
| `seconds` | 60 | One exam's length. The budget must hold every exam, plus 1 s a phase for actions that end late; the scenario is refused otherwise, with the budget it needs |
| `keepMemory` | false | Keep the recent steps in sight; by default a student has its notebook alone |
| `countedPad`, `placePattern`, `spacing` | true, false, 20 | As teach-skill's |
| `place` | `"campus"` | Whose rule it is, in the briefs |

**What agents are told.** A holder is told the rule in its brief during the `teach` periods only. A student is told, each
period, that it will be tested alone and who teaches the rule; no line of the engine's shows it the rule, or says that
anyone learned it.

**In an exam** a student sees its pad, its blocks and its notebook: no Project, Timetable, Rooms, Money or Hunger line and
nobody else; it can only lay blocks and wait, not write. Its turns are its own (at most 200 an exam), not taken from
`stepsPerAgent`, and it pays no wage unless a wage names its phase (`exam-before`, `exam-day-1`, `exam-after`). After it,
each gets back its place, its things and its recent steps, so the night's rewriting of the notebook follows the day. A
`mind.stream` does keep memories of the exam.

**In Minecraft** (`src/world/minecraft/exam-room.ts`) the pads float at y 280 over the campus, a grid of one per agent,
raised and undone with the buildings. The server puts a student's things and armour in barrels inside its pad's ground
and gives them back stack by stack, wear and dye included; pads are read from the server, block by block. The kit lets
blocks be laid and taken up on the pads' slots alone (`simkit grounds pad`). Nights and walks take real time there, so
days can outlast the budget: the last exam is held whole all the same.

**People take it too** (Álvaro, 2026-12-23), whoever of them has the tested role, each on their own pad with the same rule,
blocks and time as the agents (`src/sim/people.ts`, `exam-room.ts`). It differs only where a person is not an agent:

- Their pad has plain walls, eight blocks high: a person would see the pads beside theirs, and could walk off the edge.
- They arrive facing the pad and are told in chat which end is slot 1. They have no notebook, so nothing stays with them.
- In survival mode, they lay and break wool on the slots; nothing else on a pad breaks (Grounds.java), in any run.
- While an exam is on, no person in the run is heard by anyone, agents or people, a teacher included, and the book's
  trades, gifts, walks and study are closed.
- The kit plugin moves them and keeps their things in one step (Exams.java), so they cannot lose any by moving them as it
  happens. Offline as it begins, a person is left out (`exam: "absent"`). Offline as it ends (`exam: "owed"`), they get
  their place and things on joining again, also after the run, as long as the server has not been stopped.
  After a run that was killed, the next run, or `pnpm sim unbuild <run>`, sends back whoever is still at a pad.
- Their score is in `students`, marked `human`, and never in the means. It is no research data (AGENTS.md), and nobody is
  told theirs in the game, as no agent is.

**The numbers**, in `analysis.json` (`exam`) and `pnpm sim arrivals`: per student and exam the strict score, exact and the
shifted score, with what a guess gets; the gain from `before` to the last exam; the spread (standard deviation) among
students and within teams; and every message naming two or more of the rule's colours, from whom, to whom and when: a
wrong retelling counts, so it says the rule was passed on, not that it was right. `pnpm probe` adds the columns
`tested` and `exam-before` to `exam-spread` when a run has exams.

## Ways of organising the campus, compared

Each is a variant on `--set`. A one-day campus with exams lasts 555 s on the run's clock and fits the scenario's
budget. A step in a list is named by its index or its `name` or `kind` (`institution.timetable.lunch.seconds=60`), and
`null` takes it out. Save this as a file and run `pnpm probe <file>`:

```json
{
  "scenario": "scenarios/campus-life.json",
  "set": ["exam={\"seed\":3}", "days.count=1", "days.presentation=false"],
  "variants": {
    "split": [],
    "whole": ["project.dealing=whole", "institution.timetable.project.brief.student=The timetable says: project time with your team. You hold every piece of your team's quest and its recipe, so you can make its item alone; a piece you no longer hold can be gathered in the grounds outside and made. Your Project line says what to do next."],
    "no-free-afternoon": ["institution.timetable.free-afternoon=null", "days.dayMinutes=4.75"],
    "longer-project": ["institution.timetable.free-afternoon=null", "institution.timetable.project.seconds=270"],
    "no-quest-pay": ["economy.earn.project=null"],
    "nobody-taught": ["exam.teach=[]"]
  }
}
```

- **`split` or `whole`** (`project.dealing`): a piece of the quest to each member, or every piece and the recipe to each,
  so nobody needs anyone; the same quests and coins (docs/institutions.md, "A team project"). `whole` also replaces the
  project period's brief, which otherwise says that each holds a piece.
- **No free afternoon** makes the day 150 s shorter, so `dayMinutes` changes with it; `longer-project` gives that time to
  the project instead, for a comparison at equal time.
- **One day** needs nothing else: the wages named for `class-2` and `class-3` are never paid, and a budget longer than the
  days is not used up.
