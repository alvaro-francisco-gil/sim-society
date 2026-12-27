# Experiments reach Álvaro as videos, without his asking

**Priority:** high
**Gate:** none
**Next:** Álvaro watches "The wrong note" and says what to change in the style; then step 2.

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
4. **Minecraft footage.** A log cannot give back the world as it looked, and a Minecraft run cannot be played again
   exactly: the bodies move in real time, and only text runs keep `replies.jsonl`. So capture during the run what a
   client is sent (movements, blocks, chat), and choose the camera afterwards, once the director knows which moments
   matter. First a trial on one short scripted run: does the capture play back, and can a camera be placed and
   rendered without a person? If not, spectator cameras filming during the run, in the rooms the timetable uses.
