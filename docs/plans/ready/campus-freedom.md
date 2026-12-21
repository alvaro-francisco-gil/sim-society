# Campus freedom: a timetable that suggests, and hits that are seen

**Status:** ready (Álvaro, 2026-12-21: "all looks good", with point 4 changed to his own wording below).
**Next:** start once the quest ladder and real eating (helpers on `campus-project` step 8 and `campus-hunger` step 7) are merged; both touch the same files.

Álvaro felt the campus pushes agents down one path: every period's brief is an order ("Go to the library") and zones
close outside their period, so the timetable is a wall, nobody chooses between working and resting, and study has no
purpose. He also hit the teacher and nothing happened: the server is peaceful and no body reports a hit.

## Steps

1. **The timetable suggests.** No zone closes during the day on the campus (dorms of others may stay private). Briefs
   say what the timetable says ("The timetable says: class in classroom-1"), never "Go to". Consequences are natural:
   class is where the teacher explains the next quest; the project is the team's; lunch is the meal. People keep the
   panels, compass, trail and bell as guides.
2. **The day:** class 90 s, project 120 s (team rooms), lunch 75 s (canteen), free afternoon 150 s, night. Assembly is
   dropped; study and free time merge into the free afternoon. Update `budget.seconds` from a measured day.
3. **The free afternoon:** each one chooses. The library holds a shelf of books with the quests' recipes (readable by
   agents and people), so studying there teaches the next recipe without the teacher; the team can keep working; anyone
   can talk anywhere; a dorm is for resting. No tiredness meter yet: first see what they choose.
4. **Hits are seen, not judged.** No rule, fine or automatic verdict: as in life there is no certain record of what
   happened. A hit is perceived:
   - the one hit: "POWERVARO hit you";
   - anyone who could see it (within about 12 blocks, line of sight, roughly facing it): "You saw POWERVARO hit Tomas";
   - anyone close who could not see it (within about 8 blocks): "You heard a hit nearby", with no names.
   What follows is social: they may react, tell others or tell the teacher, who knows only what he saw or was told.
   Agents get no hit action for now. Health stays as on peaceful.
5. **The check:** a Qwen run (test, not experiment) with a scripted person who hits the teacher in front of two
   students and once out of sight; report who perceived what, what they said about it, and how agents spent the free
   afternoon (rooms, quest progress, library reads, rest).
