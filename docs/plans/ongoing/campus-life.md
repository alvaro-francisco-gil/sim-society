# Campus life: agents living a daily rhythm in a real campus

**Priority:** high (Álvaro, 2026-12-19)
**Gate:** none for building; recorded experiments in it wait as AGENTS.md says
**Next:** the UNIHelios conversion (step 1's legacy `.schematic` to `.schem`, so the great hall stands beside
the campus), then retire this plan. Steps 1 to 5 are built and step 6's docs written with them
(`docs/buildings.md`, `docs/institutions.md` "A timetable within days", `docs/playing-the-features.md` "Live
on the campus", AGENTS.md); until UNIHelios comes, the hall is the campus's own `hall` (space 6-8).
Checked 2026-12-20 with plumbing runs (not experiments): walks into rooms succeed 108/108 in the text twin
(scripted, 3 days), 36/36 in Minecraft (scripted, 1 day, the library 9/9), 134/146 and 97/112 with Qwen3-4B
(text twin and Minecraft, 1 day each); every Qwen failure in Minecraft was a walk cut short by its period's end
(a cross-campus walk, canteen to library, takes about 50 s of a 60 s period). If that matters, lengthen the
periods or let a walk outlast its period; no room is unreachable (the library's failures were
mineflayer-pathfinder's `goto()` settling on an empty partial path, fixed in `src/world/minecraft/body.ts`)

**Goal.** Agents live on a downloaded university campus as their home: named rooms (classrooms, dorms, a
library, a hall), a day with a rhythm (class, meals, study, free time, sleep), and the interactions the engine
already has (speech, whispers, pay, mood, beacons). Álvaro can join a run and live among them. Álvaro,
2026-12-19, to "a world lived in, grown one layer at a time": "me gusta ... creo que es un buen lugar dulce
... the daily rhythm and the interactions between them, that is amazing ... pick whatever university you
think is better fitted".

**Which build.** The University Campus (abfielder.com, RadiantCityOfficial): 221 indoor spaces, 107
furnished, about 190 beds and 378 lecterns, 97 by 99 blocks, saved for 1.21.1. UNIHelios (Planet Minecraft,
HeliopolisCity), one large galleried hall, stands beside it as the great hall. Compared on 2026-12-19 by a
floor-plan reader (artifact "Which university for the agents"); the University of Architects tower is 30
levels of mostly empty offices, the Institute for Advanced Study an exterior.

**Licence.** Neither build has an open licence. The files stay in `SIM_HOME/schematics/`, never in the repo,
and so does everything derived from their blocks (the rooms map, `<file>.rooms.json`). The repo holds only
code, the scenario and the room names: `scenarios/rooms/campus.names.json`, space id to name and the
space's cell count, with the schematic's sha256; loading fails if the sha256 or a cell count does not
match the file. Each run's manifest records the schematic's sha256 and the names file's, so a run names
the exact build. Fine for tests and plumbing; before a recorded experiment uses it, Álvaro decides
whether to ask the authors (it is a message to a person: his).

## Steps

1. **Schematic buildings.** A `buildings` entry may name a Sponge `.schem` from `SIM_HOME/schematics/`
   instead of parameters: `{ "zone": "campus", "schematic": "campus.schem" }`. In Minecraft it is placed
   with `setblock`/`fill` over RCON (block states kept; runs of equal blocks merged into fills), its
   corner at the zone's corner, on the ground under it, and undone at the end like any building
   (`buildings-undo.txt`, `pnpm sim unbuild`). Block entities' contents (chest items, sign text) are not
   placed. The manifest records the file's sha256. Legacy MCEdit `.schematic` (UNIHelios) is converted
   once to `.schem` by a script, or the hall waits.
2. **The rooms map.** `pnpm sim rooms <file.schem>` reads the build and writes `<file>.rooms.json` next to
   it: every indoor space (walkable, roofed, split at walls and doors) as a 3D box list with its floor
   level, size, doors and the furniture touching it, and a suggested kind from that furniture (beds:
   dorm, lecterns: classroom, bookshelves: library, cauldrons or furnaces with tables: canteen; else
   corridor or room). Names are given once (an agent may propose them) in a committed file under
   `scenarios/rooms/` (step 3). A Python prototype of the reader (2026-12-19) found the counts above; it is
   ported to TypeScript beside `src/world/buildings.ts`.
3. **Rooms as places.** The Place line for a schematic building names the room: `Place: You are in
   classroom 3, on floor 2: 12 by 8 blocks, the ceiling 4 above the floor; 2 doorways; 3 others are here.`
   Same slots as today's line, physical facts plus the room's given name (in a campus the name is the
   setting, not the variable, so D-place's neutral naming does not apply; an experiment that varies it
   says so). Rooms can be grouped into zones (`"zone": "dorms", "rooms": ["dorm-*"]`) so the timetable
   opens and closes them; zones gain an optional y range. The text twin describes the same rooms and
   moves agents between them by name.
4. **A day with a rhythm.** Today a timetable cannot be combined with days. Allow it: each day runs the
   timetable once, then the night (reflection, forgetting) falls; agents are moved to their dorm bed at
   night in Minecraft. A day of the campus: morning class (classrooms open), lunch (canteen), study
   (library), free time (all open), assembly in the hall once a day.
5. **The scenario.** `scenarios/campus-life.json`: one teacher and eight students (roles), the economy
   (a wage for attending, a shop), mood, beacons, three days, and `humans` so Álvaro can join as a
   student. Text twin first with the scripted backend, then Minecraft with Qwen3-4B as plumbing.
6. **Docs.** `docs/buildings.md` (schematic buildings, rooms), `docs/institutions.md` (timetable within
   days), `docs/playing-the-features.md` (the campus), AGENTS.md layout.

## Not now

Hunger, tiredness and belongings: added only when a test shows a layer changes what agents do. Friends
joining from elsewhere: step 2 of `people-play-the-features.md` (the research server stays on localhost).
