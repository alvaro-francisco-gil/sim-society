# Experiments as videos

A narrated video of about 3 minutes tells one question: what was asked, what was done, the result, the moments
that explain it, a case that went against it, and what is still unknown. One video per question (a saved grid,
`pnpm probe`), not per run.

    pnpm video check video/stories/wrong-note.json    # look up every number, quote and pad; seconds
    pnpm video review video/stories/wrong-note.json   # also speak it, draw the end of each sentence, measure the text
    pnpm video make video/stories/wrong-note.json     # also render it, if the review found nothing
    pnpm video library                                # the page with every video

Output: `SIM_HOME/videos/<id>/`: `video.mp4`, `review.png` (every sentence's frame on one sheet), `evidence.json`
(each number with its query, the runs shown). `SIM_HOME/videos/index.html` is the library.

## Nothing has to be filmed during a run

A text-twin run logs every observation, thought, message, note and block with its time, so a video is drawn from
the log at any moment after the run, and again in another way. Minecraft runs log the same, with each agent's
position about once a second.

## Footage: the game itself

A Minecraft run is recorded while it happens when its scenario says so, and filmed afterwards:

    "record": true                            # in the scenario, or --set record=true; off by default
    pnpm film <run-id> [--seconds 60] [--from 177] [--to 237] [--who Ana,Bruno] [--out file.mp4]
    pnpm film <run-id> --plan                 # the shots and their words, without filming

**Recording** (`src/filming/tape.ts`): a spectator no agent perceives stands still over the scene and keeps everything
the server tells it, in `tape.gz` in the run's folder. It draws nothing, so it needs no graphics card and leaves the
model alone; about 1 MB to open and little after. A run that is asked to be recorded and cannot be does not start; a
recording that breaks off later is told and logged, and the run goes on. Text runs have no bodies: `record` is refused
there. So is a run with a Switch player, whose allow-list holds that run's names alone. Set it for the runs meant to be
seen, not for all: in a grid, `"record": [0]` tapes the Minecraft runs of seed 0 alone (`scripts/probe.ts`).

**Filming** (`src/filming/film.ts`): the tape is played to a real Minecraft client on a hidden screen, so what is seen
is what happened: every step, turn and thing thrown. The research server is not used and nobody's desktop is touched.
`shots.ts` picks the conversations worth seeing from the log (answers between different people, things handed over, no
repeats) up to `--seconds`; `camera.ts` gives each shot one still camera, chosen by where its people are over the whole
shot. The name over a head shows only while its owner speaks. The time between shots is cut, and the film says so.
Output: the film, the same without subtitles (`.raw.mp4`), the subtitles (`.ass`) and what it is a film of (`.json`), in `SIM_HOME/film/takes/`, and on the
library page under "In the game", with `--title` as its name.
A line printed as `missed` is a shot that was left out or hides someone: read them before showing a film to anyone.

Filming needs sway, Xwayland, ffmpeg, an NVIDIA card, about 3 GB of memory, and a Minecraft 1.21.1 instance opened once
in Prism Launcher (its game files are used; no account is read). It takes about as long as the film plus 20 s.

**Getting better at it.** `docs/filming-lessons.md` keeps what Álvaro said of each film and what we learned; the
`filming-runs` skill is the loop. `pnpm film check` plans the newest recordings again with the code as it is, in seconds
and without the game, and fails when people are seen less or more shots are left out than in the scores last accepted.

## A story

`video/src/story.ts` is the format; `video/stories/wrong-note.json` is an example. A scene has sentences (`say`:
narration and caption) and something to show with each.

- **Numbers are facts**: a named `jq` query over the saved grid, or over the logs of some of its cells' runs
  (`cells`), written `{name}` or `{name:word}`. A number typed by hand, in digits or in words, is refused.
- **Words and pads are pointers** (run, agent, time or try): the film shows what the log says.
- **Each moment says what it stands for**: `typical`, `exception` (both required, from the grid's own runs) or
  `anecdote` (any other run). The label and the run's own model are on screen.
- **Footage** is a stretch of a film `pnpm film` made (`"kind": "footage"`, `take`, `from`, `to` in seconds of it, 3 to 40 s),
  of the very run the scene names. Courses and the battery run in the text twin alone, so footage beside their results is
  another run: an `anecdote`, and the narration says so. It plays on after the last sentence, so what they say is heard.
- A grid with pending or failed runs is refused. `status: "test"` puts "Test, not a finding" on every frame.

What the checker cannot see is whether a sentence's claim follows from its numbers. Before `make`, read each
sentence against `docs/test-log.md` and the grid's missing controls, and look at `review.png`.

## Parts

`evidence.ts` looks things up; `voice.ts` speaks (Kokoro-82M, Apache-2.0, on the CPU; downloaded once to
`SIM_HOME/voice`); `timeline.ts` times each scene by its speech; `film/` draws (Remotion, free for individuals and
teams of up to 3); `review.ts` fails on text that is cut, off screen, too small or covered.
