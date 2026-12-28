# What we have learned about filming agents

Read before changing how a run is recorded or filmed (`docs/videos.md`, "Footage"). The steps from a film to a lesson are
in the `filming-runs` skill. A lesson that turns out wrong is rewritten, not kept beside.

## Films Álvaro has watched

| Film | Run | What he said | What changed |
|---|---|---|---|
| The missing logs, acted out, two versions (2026-12-27) | `20261227-094646-campus-life-text-openai-s0-2e3f` | "there are some gaps, sometimes the players dissappear and appear"; "it doesnt feel real many times", "that hump of the camera makes me dizzy", "they all go at the same time so you cant see but a single avatr mixed with the names" | Runs are recorded live; cameras stand still |
| The picnic, live (2026-12-28) | `20261228-184255-picnic-openai-s1-2fae` | "it looks good the new way of recording"; on the pace of the cuts and the names over heads: "they seem good for now" | Nothing: both stay as they are |

## Lessons

"Held by" names the code that keeps the lesson; a test fails when that code is gone (`tests/filming.test.ts`).

| Lesson | Seen in | Held by |
|---|---|---|
| Film what happened, never act it out: bodies that repeat a text log do not look real | Álvaro, 2026-12-28, on "The missing logs" | `startTape` in `tape.ts` |
| The camera never moves: one that follows people round corners and up steps makes the viewer dizzy | Álvaro, 2026-12-28 | `stand` in `camera.ts` |
| Do not film the walks everyone starts at the bell: it is one crowd with names over it | Álvaro, 2026-12-28 | `beatsOf` in `shots.ts` |
| One name at a time, the speaker's | Álvaro, 2026-12-28 | `speaks` in `film.ts` |
| Two or three people to a shot, seen from the side | Álvaro, 2026-12-28 | `MOST` in `shots.ts` |
| Bodies pass through one another, so several stop in one block and look like one person | 2026-12-28, the campus run of 2026-12-22 | `stepAside` in `body.ts` |
| Choose the camera after the run, when what mattered and where everyone went is known | 2026-12-28 | `plan` in `film.ts` |
| Nothing just before the lens: flowers and table edges fill the lower half | 2026-12-28, first test tape | `clutter` in `camera.ts` |
| Two people with one face cannot be told apart: a shirt colour each, put on in the film alone, never in the run | 2026-12-28, first picnic | `dress` in `player.ts` |
| Three who talk at once are cut every 3.5 s or so, or one shot runs 20 s with everyone walking through it | 2026-12-28, first picnic | `HOLD_MS` in `shots.ts` |
| The small model says one line over and over: a repeat is not shown again | 2026-12-28, first picnic | `scenes` in `shots.ts` |
| Frames come half black when a model shares the graphics card: the one before stays in their place, and a long wait is told | 2026-12-28, the campus day | `longestTear` in `edit.ts` |
| Someone who goes on with the same work is filmed from one place: the waits jump, the view does not | 2026-12-28, the wool pads | `STAY` in `film.ts` |

## Not settled

How long a shot may last before it needs a second angle; how to film people who hand things over on the move (they leave
the picture); a class of nine shows the backs of their heads, and never the teacher they ask.
