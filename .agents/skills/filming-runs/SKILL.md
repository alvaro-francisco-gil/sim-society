---
name: filming-runs
description: Use when recording or filming a run of sim-society (pnpm film, the scenario's record setting), when changing its cameras, shots, subtitles or tape, and whenever Álvaro says anything about a film he watched. Defines the loop that turns each film into a lesson the next one keeps.
---

# Filming runs, better each time

How it works: `docs/videos.md`, "Footage". What we know: `docs/filming-lessons.md`; read it first, every time.

## Making a film

1. Record only a run meant to be seen: `record` is off by default. In a grid, `"record": [0]` tapes one seed.
2. `pnpm film <run> --plan` first: it costs seconds. Do the shots tell what the run was about? If not, `--from`, `--to`, `--who`.
3. Film it, then look at it yourself: a sheet of frames (`ffmpeg -i film.mp4 -vf "fps=1/3,scale=480:-1,tile=5x5" -frames:v 1 sheet.png`) and every line printed as `missed`. Fix what you would not want to watch.
4. Give it to Álvaro with one or two questions from "Not settled".

## When he has watched it

In the same turn, before anything else:

1. A row under "Films Álvaro has watched", in his own words. Silence is not approval: write only what he said.
2. Each thing he disliked or liked becomes a lesson, or rewrites one. If it settles an open question, take that out of "Not settled".
3. A lesson holds when code holds it. Change the code, name it under "Held by", and add a test where one can fail. His taste leads here; what is technical is yours to decide.

## When you change the cameras

1. `pnpm film check` before and after. It fails when people are seen less, or more shots are left out.
2. The scores do not see beauty, pace or meaning. Film one recording again and compare the two sheets.
3. Worse scores but better pictures: `pnpm film check --accept`, and say in the pull request why.
4. Change one thing at a time, or nobody learns which one helped.
