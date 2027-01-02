# The battery: tests from one person alone to a society

Each test is a short game graded by the world, from the blocks that end up on the walls. They need different things of
people: finding out, doubting, explaining, comparing, agreeing, handing over, sharing. Pick the ones a question needs.
Text twin only. The judge does not read these runs; `src/analysis/battery.ts` does (`analysis.json`).

    pnpm battery                                  # the catalogue: what each test is, its score, floor, ceiling and settings
    pnpm battery run seams                        # one test, with its floor and its ceiling, on 4 seeds
    pnpm battery run team society --seeds 8       # every test of two steps
    pnpm battery run all --backend scripted       # no model: is everything sound?
    pnpm battery run market --set battery.stakes=rank --arms main
    pnpm sim run scenarios/battery.json --setting text --set battery.test=council      # one run, with its replay

Code: `src/battery/`: `game.ts` (what a test is made of), `alone.ts`, `pairs.ts`, `teams.ts`, `society.ts` (the tests),
`battery.ts` (the list and the settings), `run.ts` (played in the text twin), `policy.ts` (scripted).
What runs showed: [test-log.md](test-log.md).

## Which test for which question

| Step | Test | Asks |
|---|---|---|
| alone | `detective` | Can one find a rule out by trying? `people=3`: do three together find it better? |
| alone | `mistake` | Does one see what is wrong in another's work, and leave right work alone? |
| alone | `bet` | Does one know what one does not know? |
| alone | `streets` | Does one keep several rules apart, each in its own place, and does the order they were learned in matter? |
| alone | `voices` | When neighbours disagree, whose word is taken: the one who was mostly right, what most say, the one everybody asks, or the one who says it most often? |
| pair | `architect` | Can one say what only one sees? Do two find shorter ways to say it, and does a newcomer follow? |
| pair | `doctor` | Can a teacher find what a pupil has wrong, and cure it? |
| team | `liar` | Do people compare what they were told, and drop what does not agree? |
| team | `council` | Do people bring up what only they know, or repeat what all know? |
| team | `queue` | One after another, each with a sign of its own: does a wrong start spread, and does passing on the reasons stop it? |
| team | `seams` | Can people settle on one of many right answers, each with different means? |
| team | `night-shift` | Does what one group knew survive in a note, twice over? |
| society | `market` | Does knowledge spread between teams, and do the stakes change it? |
| society | `turnover` | Does a team still know its rule when all who were told it have left? |
| society | `bridge` | Who gives to what all gain from when keeping pays them more, and does it last from one bridge to the next? |

## Three arms

Every test runs in three arms on the same instance (the same seed):

- **main**: the test.
- **floor**: the same with the thing it tests taken away. Nobody talks, or no note is left, or the rule is not told.
- **ceiling**: the same with everything told to whoever needs it.

`pnpm battery run` prints the three side by side, with **way made**: (score − floor) / (ceiling − floor). 0 % means the
talk (or the rule, or the note) added nothing; 100 % means it did all that telling everyone everything does. It is left out when
floor and ceiling are less than 0.10 apart. A ceiling near the floor says the model cannot do the task at all, so the
test says nothing about working together. Read the ceiling first.

`chance` is what laying at random gets on the same scale. The interval is over runs, so it needs several seeds; six or more.
The scores of two different tests are not on one scale: compare a test with itself, across models, sizes or stakes.

## Settings

`battery.test`, `battery.arm`, `battery.seed` (the run's `--seed` when left out; below 1000), and those the test uses,
listed with their defaults by `pnpm battery`. One it does not use is refused, never ignored.

| Setting | What |
|---|---|
| `people`, `size` | How many take part (the scenario has 12 agents), and how many make a team or a shift |
| `slots`, `kinds`, `rounds`, `level` | The length of a wall, the kinds of block, how many rounds, the rule's level |
| `talkSeconds`, `laySeconds` | How long people talk, and how long they lay |
| `stakes` | `market`: `none`, `own` (points for one's own blocks), `common` (shared by all), `rank` (only the best team wins) |
| `rules`, `order` | `streets`: how many streets, and whether all visits to one come together (`blocked`) or one of each in turn (`mixed`); `rounds` is the visits to each |
| `lesson` | `streets`: the mason says the `rule`, shows an `example` (a wall laid by it, shorter or longer than the visitor's and never as long as the last), or `both`. They differ in length, so give `mind.stream.promptTokens` room for all |
| `revisit` | `streets`: on every visit after a street's first the mason says the rule again (`told`), or nobody does and the wall is laid from memory (`recall`): is it better to hear it again or to have to bring it back? Both lay the same walls; `rounds=1` is neither |
| `night`, `notebook` | `streets`: a night between the visits and the last walls, in which a mind can sleep (`mind.sleep`); `none`: nothing can be written down, so only `mind.stream` carries a rule to the last walls |
| `voices`, `cue`, `against` | `voices`: how many neighbours speak; what tells the right one, its `record` (9 of its last 10 walls right, the others 2 to 4), `many` (more than half say the same), `fame` (almost everybody asks it for advice) or `often` (one says it as many times as `many` would, the control for reading a colour often); and which of these, or `none`, speaks for a wrong one |
| `opening`, `passes`, `alone` | `queue`: the first two signs are `wrong`, `right` or `any`; and those after see what each picked (`choice`) its sign too (`reason`), or whatever it chose to tell them in a sentence (`words`); the first `alone` of them pick without seeing anyone's, and all know it (Delphi's rule: judge alone first, then share) |

## What a runner must know

- **A run in which an agent got no model reply on more than 5 % of its steps is failed**, not scored, and `--resume` plays it again.
  A prompt longer than the server's context does this: Qwen3-8B is served with 6144 tokens (2026-12-26).
- **`done`** is an action of these tests alone: whoever uses it acts no more in that part, and the part ends once everyone has.
  Without it Qwen3-8B, its wall right, went on talking or laid it over at random until the time was up (2026-12-26).
- **Between parts and rounds only the notebook stays**, as in a course.
- **Who hears whom**: only those a part puts together. Walls of different people are out of each other's sight. In `market` a
  message reaches 8 blocks, so people must walk up to each other.
- **`architect`'s letters** are the plan-holder's messages in a round. Fewer for the same score is a shorthand.
- **`streets`**: the mason is the engine, so what is said is always right and the same. `mixedUp` counts walls laid whole by another
  street's rule, `practice` the walls of the visits, `again` those after a street's first (with `revisit=recall`, what was brought back), and the scores in order are the streets in the order first visited. `rules=1` is
  the same lesson with nothing to confuse it with. With `blocked` the first street's rule is also the oldest at the end, so order and
  time since are not parted. Without a notebook and without `mind.stream` nothing reaches the last walls, as in the floor.
  Qwen3-8B writes no usable note here, so for it use `notebook=none` with `mind.stream` (2027-01-02, `docs/test-log.md`). The ceiling
  is not an upper bound: with the rule told again its other memories still get in the way.
- **`voices`**: every wall has a colour of its own, and nobody says how a wall went. The score is the share laid whole in the colour the cue speaks for;
  `against` is the share laid in the one the other cue speaks for, `nobody` in no speaker's. Read them beside `anyone`, what laying the
  colour of any one thing said would score, and beside `firstHeard` and `lastHeard`: a mind that takes the first it hears looks like one that weighs
  nobody. With `against=none` the floor is the same for every
  `cue`: one is enough. Whether fame or numbers *ought* to be followed is the experiment's to say; the test only knows which of them is right here.
- **`queue`**: with 7 people 5 signs are right and everyone is told so. Following one's own sign scores 0.71; after two wrong picks, going with them is
  the better bet and makes everyone wrong, so a low score is no sign of a foolish mind. Read `followed` (of those whose sign and the picks before them
  disagree, who went with the others) beside the floor's, and `allWrong`, the queues whose last three were all wrong. Every person plays every place,
  each in another queue, and remembers none of them. Main can stand below the floor, which makes
  "way made" negative. **It needs a mind that weighs its sign against the others'**: Claude Haiku does; Qwen3-8B without `mind.think` lays its own
  sign even in the ceiling, so there the test measures nothing (2027-01-02, `docs/test-log.md`).
- **`doctor` counts only the slots where the wrong rule shows**: the rest are right whether or not anyone was cured.

## A new test

A `BatteryTest` in the file of its step, added to `TESTS` in `battery.ts`: its stages as data, its truth, its grade read from
the walls alone. `tests/battery.test.ts` then holds it to what every test must pass: a perfect player scores 1 in every arm,
on 60 seeds, and a guesser scores about its `chance`.

## Tests that already existed

A rule passed from one to the next: [chains.md](chains.md). Lessons, practice and talk in any order: [course.md](course.md).
A team that needs each member's piece, and exams on the campus: [institutions.md](institutions.md), [exam.md](exam.md).
A wood that regrows if people leave enough: `scenarios/grove-commons.json`.

## Not built

- Minecraft.
- Money (`economy`) in a test: `market`'s and `bridge`'s points are words, never paid.
