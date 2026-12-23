# Buildings: where the agents are, as a variable

A scenario's `buildings` block puts parametric buildings on its zones, so the same society can live in an
open field, a plain small shed or a vast stone hall with everything else fixed (D-place,
`docs/knowledge/directions.md`); or a downloaded build, a schematic (below). Code: `src/world/buildings.ts`
(the spec, the plan, the Place line, zones in the world), `src/world/schematic.ts` (reading a schematic),
`src/world/rooms.ts` (its rooms and their names),
`src/world/minecraft/buildings.ts` (building in the world, and undoing it), `src/analysis/buildings.ts`.

## The block

```json
"zones": [{ "name": "building", "x1": -20, "z1": -15, "x2": 19, "z2": 14 }],
"buildings": {
  "build": true,
  "describe": true,
  "list": [
    { "zone": "building", "height": 24, "floor": "stone", "walls": "quartz_block", "roof": "stone",
      "windows": 4, "windowBlock": "glass", "columns": { "every": 8, "block": "stone_bricks" },
      "door": { "side": "south", "width": 3 } }
  ]
}
```

- **Footprint: the zone.** The walls stand on the zone's edge (so the 40 by 30 zone above is a 40 by 30
  building with a 38 by 28 room); at least 3 by 3, at most 64 a side. A building is its zone, so an
  institution's timetable opens and closes it like any zone (`docs/institutions.md`). Closing it is a
  rule, not a wall: walking in is refused, and the door stays open, so an agent inside when it closes
  can always walk out (Álvaro, 2026-12-09).
- **`height`**: blocks of air from the floor to the ceiling (2 to 64).
- **`floor`, `walls`, `roof`**: Minecraft block ids; the roof is the walls' block unless named.
- **`windows`**: a window of `windowBlock`, two blocks tall at eye level, every that many blocks along
  each wall; 0 (default) for none.
- **`columns`**: pillars from floor to ceiling on a grid every `every` blocks inside.
- **`door`**: an opening on one side (`north`, `south`, `east`, `west`), `width` wide, 3 high (less in a
  lower room), at the wall's middle, with a 3-block step of floor outside it.
- **`build`** (Minecraft only): `false` describes a building that is not there. **`describe`**: `false`
  builds it and tells nobody. The two switches separate the channels (D-place experiment 6).
- An empty `list` with `describe` on tells every agent it is outdoors: the open-field condition.

The name agents are told is the zone's name. "hall" or "temple" carry meaning of their own; experiments
name the zone neutrally (`building`) unless the name is the variable.

## What an agent is told

One line in every observation, `Place:`, computed by the runner from the spec and the agent's position,
so Minecraft and the text twin say the same words:

    Place: You are inside the building: 40 by 30 blocks, the ceiling 24 blocks above the floor; stone floor, quartz block walls, glass windows, stone bricks columns; the door is on the south side, at -1 65 14. 3 others are inside.
    Place: You are inside the building: 7 by 7 blocks, the ceiling 3 blocks above the floor; oak planks floor, oak planks walls, no windows, no columns; the door is on the south side, at 0 65 3. 3 others are inside.
    Place: You are outdoors: no building within 64 blocks of you, the open sky above you; grass block ground, no walls, no windows, no columns; you stand at 0 65 0. 3 others are within 16 blocks of you.
    Place: You are outdoors: the open sky above you; grass block ground, no walls, no windows, no columns; you stand at 0 65 40. Nobody else is within 16 blocks of you. The building (40 by 30 blocks, the ceiling 24 blocks above its floor) is 25 blocks to the north; the door is on the south side, at -1 65 14; 3 people are inside.

The first three are what the hall, the shed and the field tell their agents at the start: 219, 204 and 191
characters. The research asks for descriptions of equal length per condition (D-place), so the outdoors line
carries the same slots as the inside one (the space around, what is above, the ground and what stands on it,
where you are, who is near) and `tests/buildings.test.ts` holds the three example scenarios' lines within
10% of their mean length. The ground is the block under the agent's feet (the text twin's plane is grass);
"no building within 64 blocks" counts the scenario's buildings, not structures the world generated.

Physical facts only: sizes, heights, materials, the door, who is inside. Never an evaluative word
(grand, impressive, important, humble): models have read the sociology, and a result carried by such words
is the words' (knowledge README, "Project rules"; A-place-description-neutral). `tests/buildings.test.ts`
checks a list of such words is absent. Inside means in a room cell, not in the doorway or a wall.

## In Minecraft

After the agents are placed, each building is built with `fill` commands (split under the command's
32,768-block limit), its floor at the ground's height under the zone's middle on a 3-block foundation;
whatever stood in the footprint is cleared. Agents standing on a footprint are moved onto its floor, to
the nearest cell clear of columns. Walls are real: walking goes through the door, and `hearing.wallsBlock`
and beacons feel them. A building needs a placement centre (`spread`); a staged snapshot keeps the centre its
agents were placed around, so staged runs build too.

**No leaks into later runs.** Before building, every block the build will change is read from the world;
when the run ends (also on Ctrl-C) those blocks are put back with `fill` commands merged into boxes. The
commands are saved as `buildings-undo.txt` in the run folder; after a run that was killed outright,
`pnpm sim unbuild <run>` replays them. Every changed cell is first set to air, then what stood there is put
back from the bottom up (grass put back under a block of the building turns to dirt; a plant put back before
its ground falls off). What is not put back exactly: a block entity's contents (a chest's items, a sign's
text); water that flowed out of the box, and what it carried; sand or gravel that the world generated over water or air, which falls once touched (the 40 by 30 hall
beside a pond at the plains spawn lost a few such sand blocks, 2026-12-09); leaves of a tree the footprint cut, which may decay
during the run. Runs that must start identical use a saved world (below), as the e2e test does.

Cost, measured on the 40 by 30 hall over the one RCON connection: 52 fill commands to build (under 1 s), about
1,000 to put back (about 1 s).

## A saved starting world

Without one, each run builds on whatever earlier runs left (the sand, the cut trees), so field, shed and hall
runs would not start alike. Save the untouched world once, then start every place run from it:

    pnpm mc:reset                         # a fresh world from the seed
    pnpm mc:snapshot place                # the untouched world, no players
    pnpm sim run scenarios/place-field.json --backend openai --world place
    pnpm sim run scenarios/place-shed.json  --backend openai --world place
    pnpm sim run scenarios/place-hall.json  --backend openai --world place

Every run restores `place` first, so all three conditions start on the same blocks, the hall and the shed on
the same footprint centre (`locate biome` finds the same plains). What still varies is where `spreadplayers`
drops each agent within 2 blocks of the centre; inside a building each is then moved to the nearest free
floor cell. For repeat runs of one condition with the agents on the very same spots, stage it once from
`place` and run from the staged snapshot (it is tied to its scenario, so one per condition):

    pnpm sim stage scenarios/place-hall.json place-hall --world place
    pnpm sim run scenarios/place-hall.json --backend openai --world place-hall

The building is raised at run time, not staged: the snapshot keeps the world before it, and the run puts the
blocks back when it ends. A snapshot name is taken until it is dropped: `pnpm mc:drop <name>`.

## Markers only: a zone's fence

`zoneFence` plans a zone's edge with no building: an oak fence post on every other edge cell, on the ground
(or a water surface) under it, so anyone walks through the gaps, and a post of a given block two high at each
corner. It is raised and undone by the same code as a building (`raiseBoxes`). While people play, every zone
without a building is fenced, corners in the zone's wool colour (docs/playing-the-features.md); the fences'
undo goes first in `buildings-undo.txt`.

## In the text twin

Buildings are described, never built: the plane has no walls, so walking ignores them and the door is
only words. The floor is the plane (y 64), agents start around the centre as always (inside a building
on the centre). Same Place line, same log.

## In the log

- A `world` event `{ buildings: [{ name, sha256, spec, bounds, floorY, door, built }] }` before the run,
  and the same list in `manifest.json` under `world.buildings`. `sha256` is of the spec alone: the same
  building anywhere has the same hash. In Minecraft, `{ buildings: "removed", commands }` at the end.
- Every observation carries `place`, the line the agent read.
- `analysis.json` `buildings.seconds`: per agent, seconds inside each building and outdoors (from each
  observation to the next). Not the judge.

## Examples

`scenarios/place-field.json`, `place-shed.json` (7 by 7, 3 high, oak planks) and `place-hall.json` (40 by
30, 24 high, quartz walls, stone floor, windows, columns): four agents, identical but for zones and
buildings. `place-none.json` is the field with `describe` off, D-place's no-description control: no Place
line at all. All four are D-place experiment 1's society: 10 coins each and the `pay` action at any distance
(no radius, so a big room does not make paying harder), no earning rules, no timetable (free time), 600 s, with
steps enough (1,400 per agent) that the clock ends the run, not the step count. In the text twin every step costs at
least the model call's 450 ms, so 1,400 steps outlast 600 s whatever the agents do; at 1,000, two Qwen3-4B runs
whose agents only talked ran out of steps at 470 and 490 s (at 60, runs ended after 47 to 327 s). Those runs
spoke in no time; now speaking takes time (`docs/text-twin.md`), so a talker makes about 120 steps in 600 s,
but 1,400 stays: an agent whose replies are refused or fail, or who walks to where it stands, still steps
every 450 to 650 ms, and the bound is there for the worst agent, not the usual one. `tests/buildings.test.ts` holds them identical but for zones and buildings. Plumbing checks,
not experiments.

    pnpm sim run scenarios/place-hall.json --setting text --backend scripted

## Schematic buildings

The campus is the University Campus (abfielder.com, RadiantCityOfficial), chosen on 2026-12-19 for its many furnished rooms:
221 indoor spaces, about 190 beds and 378 lecterns. It stands alone, and its own `hall` is the hall: a second build beside it
(UNIHelios, one large galleried hall) was dropped as too hall-like (Álvaro, 2026-12-23).

A `list` entry may name a downloaded build instead of parameters:

```json
"zones": [{ "name": "campus", "x1": -48, "z1": -49, "x2": 48, "z2": 49 }],
"buildings": { "list": [{ "zone": "campus", "schematic": "campus.schem" }] }
```

- **The file**: a Sponge schematic (`.schem`, version 2 or 3, as WorldEdit saves it) in
  `SIM_HOME/schematics/`, never in the repo, and so is everything derived from its blocks (`<file>.rooms.json`):
  downloaded builds carry no open licence. Fine for tests; before a recorded experiment uses one, Álvaro decides
  whether to ask its authors (a message to a person: his). The `world` event and
  the manifest record the file's sha256 as the building's `sha256`, with its `size` and `ground`, so a run
  names the exact build. A legacy MCEdit `.schematic` is converted to `.schem` first.
- **The zone is its footprint**: the zone must be exactly the schematic's width (x) by length (z), checked
  when the scenario loads, so the file must be there. No side limit as for parametric buildings, but every
  block is read through the first agent before building, so a build beyond its loaded chunks fails (the
  server's view distance is 6 chunks around each agent).
- **Where it stands**: its corner at the zone's corner. A schematic often carries its own terrain (the
  campus has 5 layers of stone, water and dirt under its lawns); its **ground** is the most common height
  of its columns' top surface, and that layer is laid at the world's ground under the zone's middle, the
  layers below it underground. Every cell of the box is placed, air included (whatever stood there is
  cleared), except `structure_void`.
- **Blocks**: full block states kept, runs of equal blocks merged into `fill` commands under the
  32,768-block limit. Blocks that hang on a neighbour (torches, doors, beds, carpets, plants, lanterns) go
  up after everything else, from the bottom up, so none falls off for want of its support. A block id the
  server's version does not know becomes air, and a state it does not know is dropped from its block; both
  are counted in a `setup` event (`grass`, renamed `short_grass` in 1.20.3, is 220 cells of the campus).
  **Block entities' contents are not placed**: chests are empty, signs blank, banners plain. **Doors and
  fence gates are left out** (`forWalking`, src/world/schematic.ts): a doorway is an opening. Mineflayer's
  movement stalls in the doorway of an open door, a hand's breadth from its panel, and a placed door closes
  again when someone steps off a pressure plate beside it (each campus dorm has one) or when it was saved
  powered with no redstone left to power it. Rooms are still split where the file's doors stand.
- **Agents** standing on the footprint are moved to the nearest cell they can stand in, on the lowest floor
  at or above the ground.
- **Undo** as for any building: every changed block read first, put back at the end, `buildings-undo.txt`,
  `pnpm sim unbuild`.
- **The Place line** names the room the agent is in (below, "Rooms as places").
- **Text twin**: described only, as every building, but its rooms have floors (below).

## The rooms map

    pnpm sim rooms campus.schem        # a name in SIM_HOME/schematics, or a path

writes `campus.rooms.json` beside the file (never in the repo: it derives from the build) and prints a
summary. Code: `src/world/rooms.ts`. From the blocks alone:

- **Walkable**: a body fits (passable at the cell and the one above, or a door above), it stands on
  something solid, and something solid is overhead within 15 blocks (roofed, so indoors). Passable is
  air, plants, torches, carpets, signs and the like; stairs count as passable too, since indoors they
  are mostly seats and a row of them must not split a classroom.
- **Floor levels**: heights with at least 25 walkable cells and at least as many as the heights beside them.
- **Spaces**: on each level, the walkable cells joined side to side (4-connected), so walls and doors split
  them; at least 6 cells (smaller pockets under stairs or in niches are dropped).
- **Each space**: `id` (`<floor>-<n>`, stable for the same file), `name` (null until given), `floor`,
  `level` (the y a body's feet are at), `cells`, `ceiling` (clear blocks above the feet, the most common),
  `bounds`, `boxes` (`[x1, y1, z1, x2, y2, z2]` covering exactly its cells, from the feet to under the
  ceiling), `doors` (door lower halves and fence gates beside it), `furniture` (furniture blocks within one
  cell of it, at its level or the one above; a space with 3 or more is furnished) and `tally` (beds,
  lecterns, bookshelves, cooking, tables, seats, in blocks: a bed is 2).
- **`kind`**, a suggestion: the strongest of beds (dorm), lecterns (classroom), bookshelves (library),
  cooking blocks with at least 2 tables (canteen); with none of them, `corridor` if at most 3 wide and at
  least 8 long, else `room`.

Coordinates are the schematic's own, from its corner; in the world add the zone's corner and
`floorY - ground` (`ground` is in the run's `world` event). The file is for reading while naming spaces;
a run finds the spaces again from the blocks (0.5 s for the campus), so it never reads a stale map. The
campus, 2026-12-19: 12 levels, 221 spaces, 110 furnished (a Python prototype found 12, 221 and 107,
counting a furniture block for one space where this counts it for each it touches).

## Rooms as places

**Room names** are committed, the geometry is not: a schematic building names a file under `scenarios/`,

```json
"buildings": { "list": [{ "zone": "campus", "schematic": "campus.schem", "names": "rooms/campus.names.json" }] }
```

which maps space ids to names, each with its cell count, for the file of one sha256:

```json
{ "schematic": "campus.schem", "sha256": "15807dd6…", "rooms": { "6-9": { "name": "classroom-3", "cells": 67 } } }
```

Loading fails (the scenario does not parse) when the sha256 is not the file's, a space id is not in the
map, a space's cell count differs (the reader changed, so ids may have moved) or two spaces share a name.
Names are lowercase words and numbers joined by `-`; a numbered kind is `classroom-3`, a single room
`library`. The `world` event records each schematic building's `rooms`, how many are `named` and the
names file's `namesSha256`.

`scenarios/rooms/campus.names.json` names the 18 spaces a school day needs, from the suggested kind and
the furniture, checked by the counts of beds, lecterns, bookshelves and cooking blocks around each:
`hall` (6-8, 21 by 18, ceiling 11), `lecture-hall` (3-13, 34 stair seats, ceiling 9), `library` (9-7, 95
bookshelves), `canteen` (3-29, 3 cooking blocks and 5 tables on classroom 1's floor, chosen over the larger
4-13 across the campus so the day's rooms lie close together: docs/plans/ongoing/campus-wayfinding.md),
`classroom-1` to `-4` (8 to 11 lecterns each) and
`dorm-1` to `-10` (4 to 6 beds each, 46 beds). Corridors and the other 203 spaces stay unnamed.

**The Place line** in a schematic building, the same slots as a parametric building's:

    Place: You are in classroom 3, on floor 2: 8 by 11 blocks, the ceiling 3 blocks above the floor; 2 doorways; 1 other is here.
    Place: You are in the hall, on floor 2: 21 by 18 blocks, the ceiling 11 blocks above the floor; 4 doorways; nobody else is here.
    Place: You are in a corridor, on floor 1: 1 by 11 blocks, the ceiling 3 blocks above the floor; no doorways; nobody else is here.
    Place: You are in an unnamed space, below the ground: 8 by 6 blocks, the ceiling 2 blocks above the floor; no doorways; nobody else is here.
    Place: You are outdoors within the campus (97 by 99 blocks): the open sky above you; grass block ground; you stand at -48 65 -49. Nobody else is within 16 blocks of you.
    Place: You are within the campus, between rooms: 97 by 99 blocks, built 65 blocks above the ground. 3 others are within it.

- **In a room**: the agent's feet are in one of its boxes. The name is the setting, not the variable (in a
  campus the name says what the room is for; an experiment that varies names says so). Unnamed: `a
  corridor` when its suggested kind is, else `an unnamed space`. Size is its bounds, the ceiling the most
  common, doors the door blocks beside it; "here" counts others whose feet are in the same room, so the
  floor above does not count.
- **The floor**: 1 plus the floor levels above the ground found under at least a tenth of the room's
  cells (src/world/rooms.ts, `storeys`). A campus holds buildings of different storey heights, so a
  level's rank over the whole build is not the floor a person would name; a gallery inside a hall counts
  as a floor (the campus library, over the hall and its gallery, is on floor 4). At or below the ground:
  `below the ground`.
- **Elsewhere on the footprint**: outdoors under the open sky (nothing solid within 15 blocks overhead),
  or `between rooms` (a doorway, a stair, a pocket too small to be a space).

**The Rooms line.** With named rooms, every observation also lists them, numbered runs as ranges:

    Rooms: canteen, classroom-1 to classroom-4, dorm-1 to dorm-10, hall, lecture-hall, library

and `go_to_room` (`{"action":"go_to_room","room":"library"}`) is offered wherever `go_to` is. The runner
walks the body to the room's entry cell (its cell nearest the middle of its bounds) as a `go_to`, and the
action worked if the body's feet end in the room: `you are in the library`, or `you did not get into the
library: ...` with where the walk ended. A name is matched lowercased, spaces as `-`. An institution
refuses it as a `go_to` to the entry cell: by role where `go_to` is refused, by zone where the room is in
a closed zone. In Minecraft a `go_to` keeps the height it is given when a body can stand there (a floor
under a roof), instead of walking to the top of the column, so a room upstairs is reachable. A walk into a
room may take up to 90 s (`ROOM_WALK_SECONDS`, src/sim/run.ts) whatever the scenario's `actionTimeoutSeconds`,
since crossing the campus and its stairs takes longer than 20 s; the period's end still stops it, except
toward the room the passing bell announced (docs/institutions.md): that walk reports at the period's end and
the body walks on while its agent decides again, until another walk or a move home replaces it. A walk the
pathfinder gives up on part way starts again from where it stopped, up to 3 times (`ROOM_WALK_TRIES`), and a
walk that ends short says why: `(no way on from there)`, `(out of time)`, `(still walking there)`.

**Walks change nothing** (`walkingOnly`, src/world/minecraft/body.ts): the pathfinder neither digs (walks
dug through the campus's walls and doors before, 2026-12-19) nor builds up or across with what a body
carries, nor jumps gaps, nor cuts a corner (a diagonal step needs both cells beside it clear: a body steering
past a doorway's pillar catches on it, and Hugo stood a whole day in dorm 4's doorway, 2026-12-20). Glass panes and iron bars are walls, never floors: the pathfinder planned walks
along the top of a gallery's pane railing, where a body falls off. A door, open or closed, is a wall to it
(a schematic's are left out, above); one a person places stays in the way. Each body searches paths for
at most 4 ms a physics tick (`PATH_MS_PER_TICK`): every body of a run shares one event loop, and at the
pathfinder's default 40 ms nine agents walking at once starved one another's movement (canteen to hall, 28 s
alone, over 60 s among nine; 32 s among nine at 4 ms).

**Walking routes** (src/world/minecraft/routes.ts). The campus does not change during a run, so after the
build the runner works out, from the schematic file alone and under the same movement rules (`walkingOnly`
over the blocks as the server holds them), every spot a body can stand on and how far each is from each named
room's entry on foot. A walk to a room's entry (`go_to_room`, a person's trail) then searches with that
distance as its guide, so it goes almost straight there: on the campus, dorm 4 to the library visits 288 spots
instead of 17,967, and canteen to hall 175 instead of 4,956, with the same path. The search still runs live, so
a body in the way, or a block a person placed, is walked around. The table is cached in `SIM_HOME/routes/` by
the build's sha256, the server version and the rooms' entries (`ROUTES_VERSION` bumps it); the campus's takes
about a second the first time. The run log's `setup` line `routes` says how many spots, whether it came from the
cache, and the spots a walk gets into but not back out of to any room (pits, drops off a ledge): on the campus
162 of 22,346, none on the daily rooms' ways. A spot the pathfinder cannot reach at all is not in the table: a
person who jumps onto a stair counter under a low ceiling can still get stuck there (the campus, x 54 z 13 of the
schematic, floor 2, 2026-12-20).

**Zones of rooms.** A zone may be named rooms, `*` matching any run of characters, so the timetable opens
and closes them (docs/institutions.md):

```json
"zones": [{ "name": "campus", "x1": -48, "z1": -49, "x2": 48, "z2": 49 },
          { "name": "dorms", "rooms": ["dorm-*"] }, { "name": "teaching", "rooms": ["classroom-*", "lecture-hall"] }]
```

Each pattern must match a named room of the scenario's schematic buildings; such a zone holds no building
and gets no fence. A box zone may also take a height range, `y1` and `y2` in blocks above the ground under
its middle (a body's feet: 1 stands on the ground; a building's floor where one stands on the zone).
Beacons put a zone of rooms' room tag in its largest box.

**In the text twin** the rooms are the same: agents placed on a schematic's footprint stand on its
lowest floor (as in Minecraft), a `go_to` into a room keeps the room's floor height, and the Place line
reads the room from the height. What the plane still lacks: walls and stairs (a walk is a straight line
at walking speed), and distances, hearing and sight are measured across the plane, not between floors.

Measured with the campus (97 by 71 by 99, 681,813 cells, 164,592 not air) on the research server,
2026-12-19: reading the file 9 ms, planning 0.4 s (53,437 boxes), reading the world and building 8 to 11 s
(53,443 fill commands), putting it back 3.5 to 4.5 s (20,392 commands); a 40 s scripted run took 68 s in
all. Read back after building, 99.3% of cells held exactly the planned state; 3,989 the planned block in
another state (walls, fences, panes and stairs reconnected to their neighbours), 453 another block (water
flowing out of the river the build carries at its east edge, sand and gravel falling, concrete powder
hardening in water). After the run 252 cells of the box (of 720,225 read) differed from the snapshot, all
water and falling blocks, so campus runs start from a saved world (below).

## Not built

Vanilla generated structures (`place structure minecraft:village_plains`) and `.nbt` templates. A
village's extent is not known before it is placed, so it cannot be undone exactly, and it brings
vocabulary ("village") and variation the parameters do not control. A build that parameters cannot
describe comes in as a schematic (above).
