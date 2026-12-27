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

    pnpm film <run-id> --from 177 --to 237 --who Ana,Bruno,Carla [--out file.mp4] [--keep-set]
    pnpm film strike        # takes down a set left standing by --keep-set or by a film that was killed

It takes the research server (under `server.lock`), raises the run's campus and grounds, and a body per agent does
what the log says each did: walks there, says it (a bubble, and a subtitle), hands it over, works. A Minecraft client
films it as a spectator, on a hidden screen of its own, so nobody's desktop or keyboard is touched. The camera follows
`--who`: whoever speaks, gives or walks, from a spot with a clear view of them, never one person for long while
another is busy. Works for text-twin runs on a campus and for Minecraft runs. Output: the film, the same without
subtitles (`.raw.mp4`) and the subtitles (`.ass`), in `SIM_HOME/film/takes/`.

What is not as it was: it is acted out, and says so on screen. The text twin walks in straight lines and a body takes
the stairs, so the log's clock waits for whoever the film is about; order and words are the log's. Everyone walks the
whole way, and where nothing but walking goes on the film runs six times as fast (`src/filming/edit.ts`): nobody is
moved in a blink. The instant after the camera cuts far away, before the game has drawn who is there, is dropped, and so is any moment with none of `--who` in the picture. Several who stood on one spot stand a step apart. Shirts are coloured to tell people apart.
Refused speech and failed actions are not shown, and what is said by others than `--who` is not either.
A line printed as `missed` is something the film does not show as the log has it, or a body that jumped on camera: read them before showing a film to anyone.

Not covered: courses and exams (their pads are not raised on the set), hits, meals, blocks laid.

It needs sway, Xwayland, ffmpeg, an NVIDIA card, and a Minecraft 1.21.1 instance opened once in Prism Launcher
(its game files are used; no account is read). About 3 GB of memory. The set takes about 20 s to raise.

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
