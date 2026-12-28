# What we have learned about filming agents

Read before changing how a run is recorded or filmed (`docs/videos.md`, "Footage"); add a line after each film Álvaro has
watched. Each lesson says what was seen and what holds it now. One that turns out wrong is rewritten, not kept beside.

| Lesson | Seen in | Held by |
|---|---|---|
| Film what happened, never act it out: bodies that repeat a text log do not look real | Álvaro, 2026-12-28, on "The missing logs" | `record`; there is no acting-out any more |
| The camera never moves: one that follows people round corners and up steps makes the viewer dizzy | Álvaro, 2026-12-28 | `Stand` in `camera.ts`: one per shot |
| Do not film the walks everyone starts at the bell: it is one crowd with names over it | Álvaro, 2026-12-28 | `beatsOf`: only talk and gifts make a shot |
| One name at a time, the speaker's | Álvaro, 2026-12-28 | `Player.name` |
| Two or three people to a shot, seen from the side | Álvaro, 2026-12-28 | `shots.ts` (`MOST`), `worth` |
| Bodies pass through one another, so several stop in one block and look like one person | 2026-12-28, the campus run of 2026-12-22 | `stepAside` in `body.ts` |
| Choose the camera after the run, when what mattered and where everyone went is known | 2026-12-28 | the tape: cameras cost nothing during a run |
| Nothing just before the lens: flowers and table edges fill the lower half | 2026-12-28, first test tape | `clutter` in `camera.ts` |
| Two people with one face cannot be told apart: a shirt colour each, put on in the film alone, never in the run | 2026-12-28, first picnic | `Player.dress` |
| Three who talk at once are cut every 3.5 s or so, or one shot runs 20 s with everyone walking through it | 2026-12-28, first picnic | `HOLD_MS` in `shots.ts` |
| The small model says one line over and over: a repeat is not shown again | 2026-12-28, first picnic | `scenes` |

Not settled: how long a shot may last before it needs a second angle; whether names belong over heads at all, with
subtitles there.
