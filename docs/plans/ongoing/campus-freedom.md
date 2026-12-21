# Campus freedom: a timetable that suggests, and hits that are seen

**Status:** ready (Álvaro, 2026-12-21: "all looks good", with point 4 changed to his own wording below).
**Next:** all six steps built (PR #81) and checked; retire this plan once Álvaro has played a free afternoon and a hit on a real screen (the rationale worth keeping is in docs/institutions.md, "Hits" and "A timetable that suggests").

Álvaro felt the campus pushes agents down one path: every period's brief is an order ("Go to the library") and zones
close outside their period, so the timetable is a wall, nobody chooses between working and resting, and study has no
purpose. He also hit the teacher and nothing happened: the server is peaceful and no body reports a hit.

## What the last walking run taught (20261221-102655, a test, 9 agents + Álvaro, 3 days)

- 1,475 agent actions: 37 % `go_to_room` (assembly alone 136, mostly re-issuing a walk already under way) and 25 %
  `note` (study 109, tour 98, Tomas 39 of his 151): the turns go to walking orders and rewriting notes, not to people.
- 129 zone refusals and 16 speech refusals: the walls of step 1 are what agents hit most.
- Hunger works for agents (45 `eat`, 24 of 27 meals); Álvaro ate none: the tray must come by itself (campus-hunger step 7).
- The project works: 27 gives, 14 crafts, 5 pickaxes; Álvaro's team finished day 1 and agents named him 15 times.

## Steps

1. **The timetable suggests.** No zone closes during the day on the campus (dorms of others may stay private). Briefs
   say what the timetable says ("The timetable says: class in classroom-1"), never "Go to". Consequences are natural:
   class is where the teacher explains the next quest; the project is the team's; lunch is the meal. People keep the
   panels, compass, trail and bell as guides.
2. **The day:** class 90 s, project 120 s (team rooms), lunch 75 s (canteen), free afternoon 150 s, night. Assembly is
   dropped; study and free time merge into the free afternoon. Update `budget.seconds` from a measured day.
3. **The free afternoon:** each one chooses. The library holds a shelf of books with the quests' recipes (readable by
   agents and people), so studying there teaches the next recipe without the teacher; the team can keep working; anyone
   can talk anywhere; a dorm is for resting. A team learns a teacher-only recipe when it is actually told it (Tomas's
   say or whisper to a member names the item's ingredients) or a member reads it on the shelf, not from any whisper to
   Tomas whatever it says (the stand-in of campus-project step 8). No tiredness meter yet: first see what they choose.
4. **Hits are seen, not judged.** No rule, fine or automatic verdict: as in life there is no certain record of what
   happened. A hit is perceived:
   - the one hit: "POWERVARO hit you";
   - anyone who could see it (within about 12 blocks, line of sight, roughly facing it): "You saw POWERVARO hit Tomas";
   - anyone close who could not see it (within about 8 blocks): "You heard a hit nearby", with no names.
   What follows is social: they may react, tell others or tell the teacher, who knows only what he saw or was told.
   Agents get no hit action for now. Health stays as on peaceful.
5. **Fewer wasted turns.** A `go_to_room` to the room the body is already walking to is answered "already on your way"
   without a new walk and nudges the next prompt; a `note` that repeats one already in the notebook is refused as
   "already written". Count both in `pnpm sim arrivals` (wasted turns per agent).
6. **The check:** a Qwen run (test, not experiment) with a scripted person who hits the teacher in front of two
   students and once out of sight; report who perceived what, what they said about it, and how agents spent the free
   afternoon (rooms, quest progress, library reads, rest).

## What the check showed (20261221-114811, Qwen3-4B, 9 agents + a scripted person Ivo, 3 days, a test)

- **Hits.** Three hits on Tomas, all logged: in project-1 and project-2 nobody but Tomas noticed; in class-2, with two
  students within 8 blocks, Diego heard it (4.4 blocks, facing away) and nobody saw it. Tomas got "Ivo hit you" each
  time and Diego "You heard a hit nearby"; neither said or noted anything about it: they went on teaching and crafting.
  `tests/hits.e2e.test.ts` shows the seen case: an onlooker 6 blocks off facing the hit sees it, one turned away hears it.
- **The free afternoon.** Agents stayed with the work: 31 `study` reads over the run (team 3 learned the lantern's
  recipe on the shelf), observations split between the library and the team rooms, crafts and gives in every
  afternoon; nobody went to a dorm to rest.
- **Quests:** team 3 on quest 4 (3 done), team 1 on quest 3 (2 done), team 2 on quest 2 (1 done), against every team
  on quest 2 with 1 done in 20261221-105614.
- **Turns:** 1,307 actions, go_to_room 32 % and note 21 % (from 37 % and 25 % in 20261221-102655); 196 wasted turns
  answered at once (150 notes already written, 45 walks into the room one is in, 1 walk already under way). Notes
  refused as already written stay the biggest waste: agents keep trying to rewrite their Project line.
- **Zones:** none close on the campus now, so the live check of the zone fix (#77) is moot here; 2 speech refusals.
- Measured: 1,584 s from run start to end, so `budget.seconds` 1800; a scripted text run reaches day 3 with
  `stepsPerAgent` 1000 (at most 754 steps).

