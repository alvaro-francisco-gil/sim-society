# Experiments reach Álvaro as videos, without his asking

**Priority:** high
**Gate:** none
**Next:** Álvaro says whether the filmed scene is what he wants; then step 4's footage inside narrated videos, then step 2.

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
4. **Footage of the game**: `pnpm film`, `docs/videos.md`. Built 2026-12-27, when Álvaro asked for it ahead of the
   drawn scenes: "i want recordings of the game itself. i want to see the agents moving around and interacting". The log
   is acted out again, so any run can be filmed after the fact, text runs too, and nothing is captured during runs.
   Acting out rather than recording live, because the camera has to know what matters, which is known only after the
   run, and text runs have no bodies to record. For Minecraft runs the log has a position about once a second and the
   ways between are walked again: log positions several times a second there, so a film repeats the very steps.
   Next: a `footage` scene in a story, so a narrated video shows the game where it showed drawings; then the pads of
   courses and exams on the set.
