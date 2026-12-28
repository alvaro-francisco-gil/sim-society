# Experiments reach Álvaro as videos, without his asking

**Priority:** high
**Gate:** none
**Next:** Álvaro watches "The wrong note" with its scenes in the game, and the campus day; then step 2, once he likes the style.

**Goal.** Every finished question becomes a narrated video that shows the result and the interactions that explain
it, made by agents on their own.

Approved by Álvaro 2026-12-27 ("yes, love it"), with these picks: one video per question; drawn scenes first,
Minecraft footage second; about 3 minutes, answer first; English, captions, an open voice on this PC; up to 3 videos a
day and a Sunday recap; a library page on this PC and a copy in his personal Drive.

1. **The engine and the first video**: `docs/videos.md`, `video/stories/wrong-note.json`. Built.
2. **The director.** A finished grid (`pnpm probe`) queues its question. A Claude session, capped per video, reads the
   table and the logs, writes the story, corrects it until check and review pass, looks at the sheet, renders and
   delivers. At most 3 a day; the rest go to the Sunday recap. It waits while memory is short. A failure is told to
   him, never silent. On only once he likes the style. Its method becomes a skill in `.agents/skills/`.
3. **Scenes for what the course does not have**: conversations among several, the campus map, chains, a measure over
   time. Each with the first grid that needs it.
4. **Footage of the game**: runs recorded live, `docs/videos.md`, "Footage". Built 2026-12-28. Álvaro, 2026-12-27: "i
   want recordings of the game itself. i want to see the agents moving around and interacting"; 2026-12-28, after two films
   of a text run acted out: "i dont like the replaying cause it doesnt feel real many times", "i prefer to recrod live
   interactions, we can have a growing mindset to understand better and better how to record and place cameras to not use
   too much of compute. also, not all of the experiments need recording, that should be a config param". So acting out is
   gone, `record` is a setting, off by default, and what we learn goes in `docs/filming-lessons.md`.
   A story shows it with a `footage` scene (the wrong note, 2026-12-28); a grid tapes the seeds it names; the library lists
   the films.
