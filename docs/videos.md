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

## Nothing has to be filmed

A text-twin run logs every observation, thought, message, note and block with its time, so a video is drawn from
the log at any moment after the run, and again in another way. Minecraft runs log the same, with each agent's
position about once a second: enough for drawn scenes, not for footage of the world.

## A story

`video/src/story.ts` is the format; `video/stories/wrong-note.json` is an example. A scene has sentences (`say`:
narration and caption) and something to show with each.

- **Numbers are facts**: a named `jq` query over the saved grid, or over the logs of some of its cells' runs
  (`cells`), written `{name}` or `{name:word}`. A number typed by hand, in digits or in words, is refused.
- **Words and pads are pointers** (run, agent, time or try): the film shows what the log says.
- **Each moment says what it stands for**: `typical`, `exception` (both required, from the grid's own runs) or
  `anecdote` (any other run). The label and the run's own model are on screen.
- A grid with pending or failed runs is refused. `status: "test"` puts "Test, not a finding" on every frame.

What the checker cannot see is whether a sentence's claim follows from its numbers. Before `make`, read each
sentence against `docs/test-log.md` and the grid's missing controls, and look at `review.png`.

## Parts

`evidence.ts` looks things up; `voice.ts` speaks (Kokoro-82M, Apache-2.0, on the CPU; downloaded once to
`SIM_HOME/voice`); `timeline.ts` times each scene by its speech; `film/` draws (Remotion, free for individuals and
teams of up to 3); `review.ts` fails on text that is cut, off screen, too small or covered.
