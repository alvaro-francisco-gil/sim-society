# Courses: a lesson plan as configuration

A `course` block says who teaches, who learns and in what order things happen: tests, lessons, practice, talk
among learners, reading, rests. Every setting can be changed with `--set` or in a probe grid, so a way of organising
learning is a variant, not code. The world grades each learner alone on a pad. Text twin only: the Minecraft runner
refuses a course. The judge does not read these runs; `src/analysis/course.ts` does (`analysis.json`).

    pnpm sim run scenarios/course.json --setting text                       # a test, a lesson in words, a test
    pnpm sim run scenarios/course.json --setting text --backend scripted    # no model: is the pipeline sound?
    pnpm probe probes/course-ways.json                                      # four ways, six rules

What the grids in `probes/course-*.json` showed: [test-log.md](test-log.md).

Code: `src/sim/course.ts` (settings, briefs), `course-run.ts` (phases in the text twin), `course-policy.ts` (scripted).

## The course

| Setting | Values (default first) | What |
|---|---|---|
| `rule.level` | 3, 2, 1 | 1: a repeating sequence; 2: and an end block in the last slot; 3: and reversed on sand |
| `rule.seed` | the run's `--seed` | Which rule. Left out, runs with different seeds are different rules **and** different sampling. Below 1000 |
| `rule.slots` | 9 | Slots on a test pad |
| `rule.practiceSlots` | `slots` − 3 | Slots on the pad a teacher shows on; practice pads vary around it |
| `rule.kinds` | 4 | Kinds of block. Guessing scores 1/kinds |
| `teacher` | none | An agent's name. `null` in a `--set` takes it away |
| `learners` | | Agents' names |
| `steps` | | The steps in order, below |
| `notebook` | `free`, `none`, `summary` | `free`: agents write notes as they like. `none`: no notebook. `summary`: no notes; after each learning step one extra model call asks each learner to write the rule as it understands it, which replaces what it wrote before |
| `summaryChars` | 600 | The longest summary |
| `stakes` | `none`, `own`, `group`, `teacher` | Up to 10 points a test: for one's own pad, the learners' mean to each, or that mean to the teacher. Said in every brief and logged, never told back |
| `teacherAid` | `none`, `examples`, `script` | `examples`: the teacher's brief also has two pads laid right, one on each ground, of no test pad's length. `script`: it is asked to say the rule word for word first, a message a sentence |
| `keepMemory` | false | Keep the recent steps from one step to the next. By default only the notebook carries over |
| `countedPad` | true | A pad is shown with how many slots are filled and which are empty |

## The steps

Each has a `name` (its key in a path), a `kind` and `seconds`.

- **`test`**: each alone at its own pad, no notes to write, its notebook in sight.
  - `slots`, `ground` (`stone`, `sand`): the pad. By default the rule's slots, on sand at level 3, else on stone. Another length or ground asks whether the rule carries over.
  - `told: true`: the rule is in the prompt (the ceiling).
  - `unannounced: true`: the teacher is not told this pad. By default it is told each test's length and ground, and a
    good teacher then dictates that very pad slot by slot, so a perfect score need not mean the rule was learned.
  - `who`: `learners`, `teacher`, `all`. A teacher tested is told the rule; its score stands beside the learners' means, not in them.
- **`lesson`**
  - `mode`: `talk`; `show` (lays the rule on a practice pad and cannot speak); `talk-and-show`; `wrong` (talks with a wrong rule, and keeps to it in later steps); `script` (no teacher model: the engine says the exact rule once, in the teacher's name); `manual` (the rule in the learners' prompt during the lesson, no teacher); `none`.
  - `groups`: `class`, or `one`: one learner at a time, the seconds shared equally.
  - `slots`, `ground` (`stone`, `sand`, `both`): the pad shown on. `both` is two pads, the second once the first is full. On stone alone, nobody can see the reversal of level 3.
  - `recap: true`: 30 s before the end the engine says the whole exact rule in the teacher's name.
- **`practice`**: each learner fills pads at its own place. A pad is finished when its last slot is filled; then comes the feedback and a fresh pad, as often as time allows.
  - `feedback`: `slots` (which were wrong), `answer` (the right pad, shown after), `count` (how many were right), `none`. Two controls: `again` ("try again", which tells nothing) and `other` (a true comment on another learner's last pad).
  - `slots` (a list), `ground` (`stone`, `sand`, `both`): the pads, taken in turn. By default three lengths around `practiceSlots`, on both grounds at level 3.
  - `teacher: true`: the teacher stands by, sees every pad and may talk; then learners may talk too.
- **`peers`**: learners talk without the teacher, in groups of `size` (3), in their order, out of the other groups' earshot. One left over joins the group before.
  - `opening`: `free`, or `parts`: first each is asked in turn, one call each, to tell the others what it was given or knows.
- **`read`**: each alone with the rule in writing.
  - `parts`: `all`, or `split`: each learner of a group of `size` (3) gets one part (the sequence, the last slot, the sand), and every group holds them all. Give a following `peers` step the same `size`.
  - `keep: true`: what it reads is put in its notebook word for word, which separates writing the rule down from applying it. Needs `notebook: "free"`.
  - `who`: only these learners read it, and are told so; the others wait, and nobody tells them. After a `wrong` lesson the analysis also gives `asWrong`, the share of each pad laid as the wrong teacher's rule says, so one who follows the teacher is told from one who learned nothing.
  - `from`: who wrote it or where it was found, a clause said before the text and kept with it in the notebook: `"Tomas, the village's teacher, wrote this for you"`.
  - `rule: "wrong"`: the text says the wrong teacher's rule, with nothing to say so. `asWrong` is given as after a wrong lesson; `practice` counts the finished pads laid wholly by it. With `from`, the same wrong words can come from anyone.
- **`rest`**: time passes with no model call, and recent memory is cleared even with `keepMemory`.

A practice or shown pad never equals a test pad in both length and ground: such a pad is left out of the defaults and
refused when asked for, unless the step says `sameAsTest: true`.

## Changing a course

    --set course.steps.lesson.mode=show --set course.steps.lesson.ground=both
    --set course.steps.pre=null                            # a step taken out
    --set course.rule.level=2 --set course.notebook=summary
    --set 'course.steps=[{"name":"post","kind":"test","seconds":60,"told":true}]'

A step is named in a path by its `name` or its position. A misspelt setting is refused, never ignored. In a probe grid a
variant may be an object, path to value, so whole step lists need no escaping (`probes/course-ways.json`). More grids:

```json
{ "scenario": "scenarios/course.json", "seeds": [0, 1, 2, 3, 4, 5],
  "variants": {
    "told":   { "course.steps.post.told": true },
    "keep":   { "course.steps.lesson": { "name": "lesson", "kind": "read", "seconds": 30, "keep": true } },
    "manual": { "course.steps.lesson.mode": "manual" },
    "script": { "course.steps.lesson.mode": "script" },
    "talk":   {} } }
```

finds where the rule is lost: applying it, writing it down, hearing it, or the teacher's telling. And

```json
{ "scenario": "scenarios/course.json", "seeds": [0, 1, 2, 3, 4, 5],
  "set": ["course.steps.lesson={\"name\":\"lesson\",\"kind\":\"practice\",\"seconds\":150}"],
  "grid": { "course.steps.lesson.feedback": ["again", "other", "count", "slots", "answer"] } }
```

compares feedback, with its two controls.

## What a runner must know

- **Virtual seconds** are the sum of the steps (`scenarios/course.json`: 270). The scenario's budget is only a cap: it is
  7,200 s there so that variants with more steps fit. An agent takes about 20 to 40 turns a minute, fewer
  when it waits; the older teach-skill runs (330 s, four agents, Qwen3-4B) made 350 to 570 model calls of about 1,700
  input tokens each. Laying a 9-slot pad takes about 9 virtual seconds; the rest of a test is spent looking and waiting,
  and costs calls.
- **A summary is written from recent memory**, the last `mind.memorySteps` steps (8). In a long lesson what was said
  first is gone by its end, and with `summary` nobody could write it down meanwhile. Raise it with
  `mind.memorySteps=40` and `mind.history=changes`; `mind.promptChars` still bounds the prompt. The same holds for `keepMemory`.
- **With `notebook: none` and no `keepMemory`** nothing at all reaches the test: that is a control.
- **Different models**: `--agent-model Tomas=<model>@<url>` for the teacher alone (in a grid, a model's `args`).
- **Few rules**: at level 3 with 4 kinds there are 48 rules, half with two colours in the sequence, which are easier.

## What is read

`analysis.json`, under `course`:

- **Per test and learner**: the strict score, exact, shifted (as the judge grades a teach-skill test) and the **parts**
  laid right. The pad is read in the direction it matches better: `sequence`, the share of the sequence's slots right;
  `last`, the end block at that direction's end; `direction`, the way the ground asks. `chance` gives what guessing scores on each.
- **`closest`**: the partial rule the pad is closest to, when at least three quarters of its slots match: whole, not
  reversed, no end block, end block in the cycle, practice pad copied, wrong order, none. `partials` gives what each scores
  by itself on that pad: without the sand clause, level 3 can already score well above chance, so read a mean against them, and
  against `colours`.
- **`notGiven`**: after a `split` reading, the mean over the parts the learner was not given.
- **`missed`**: of the learners not exact, how many laid the very same pad as another: they learned the same wrong thing.
- **The notebook** each learner had at the test, and its **trace**: whether it states the `sequence`, the `last` slot's block and the
  reversal on `sand`, and whether a `worked` list of slots in it fits any pad of the rule. The teacher's messages are
  traced the same way, per phase, with counts and the first wrong messages. Plain code, no model: `right`, `wrong`, `mixed`
  (stated both ways) or `absent`, which means "not found", as anything unclear is.
- **Practice**: pads finished, and the first, last and best score.

`pnpm probe` prints, for runs with a course, a column per test (strict mean, a 95 % interval, exact pads), then the parts,
traces and closest partial rules per test. The interval resamples whole runs, since the learners of a run share a rule and a
lesson; with few seeds it is still too narrow (use six or more), and with one there is none. The saved JSON has each run's
`seed` and every learner's scores: runs of two cells with the same seed have the same rule, so compare them in pairs.

## The scripted check

`--backend scripted`: the first learner knows the rule, the last guesses, and one between lays only what its own prompt
tells it: what the teacher says, what it reads, what it wrote down. Knowing scores 1.0 on every test; guessing about 1/kinds;
the one between shows whether a course carries the rule to the test at all.

## Not built

- Minecraft.
- A learner cannot hand in an unfilled pad: a pad is finished when full, and an unfinished one is logged, not scored.
- The economy, institutions with a timetable and days are not combined with a course; `stakes` are words and a log, not money.
- Skills (`mind.skills`) are not checked against a course's tests.
- `peers` groups are the same every time.
