# Buildings: where the agents are, as a variable

A scenario's `buildings` block puts parametric buildings on its zones, so the same society can live in an
open field, a plain small shed or a vast stone hall with everything else fixed (D-place,
`docs/knowledge/directions.md`). Code: `src/world/buildings.ts` (the spec, the plan, the Place line),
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
  institution's timetable opens and closes it like any zone (`docs/institutions.md`).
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
    Place: You are outdoors, under the open sky; 1 other is within 16 blocks of you. The building (40 by 30 blocks, the ceiling 24 blocks above its floor) is 25 blocks to the north; the door is on the south side, at -1 65 14; 3 people are inside.

Physical facts only: sizes, heights, materials, the door, who is inside. Never an evaluative word
(grand, impressive, important, humble): models have read the sociology, and a result carried by such words
is the words' (knowledge README, "Project rules"; A-place-description-neutral). `tests/buildings.test.ts`
checks a list of such words is absent. Inside means in a room cell, not in the doorway or a wall.

## In Minecraft

After the agents are placed, each building is built with `fill` commands (split under the command's
32,768-block limit), its floor at the ground's height under the zone's middle on a 3-block foundation;
whatever stood in the footprint is cleared. Agents standing on a footprint are moved onto its floor, to
the nearest cell clear of columns. Walls are real: walking goes through the door, and `hearing.wallsBlock`
and beacons feel them. A building needs a placement centre (`spread`), so not a staged snapshot yet.

**No leaks into later runs.** Before building, every block the build will change is read from the world;
when the run ends (also on Ctrl-C) those blocks are put back with `fill` commands merged into boxes. The
commands are saved as `buildings-undo.txt` in the run folder; after a run that was killed outright,
`pnpm sim unbuild <run>` replays them. Every changed cell is first set to air, then what stood there is put
back from the bottom up (grass put back under a block of the building turns to dirt; a plant put back before
its ground falls off). What is not put back exactly: a block entity's contents (a chest's items, a sign's
text); sand or gravel that the world generated over water or air, which falls once touched (the 40 by 30 hall
beside a pond at the plains spawn lost a few such sand blocks, 2026-12-09); leaves of a tree the footprint cut, which may decay
during the run. Runs that must start identical still use a snapshot (`--world`), as the e2e test does.

Cost, measured on the 40 by 30 hall: 52 fill commands to build (2 s), about 1,000 to put back (40 s: each
command is one `docker exec`).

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
buildings. Plumbing checks, not experiments.

    pnpm sim run scenarios/place-hall.json --setting text --backend scripted

## Not built

Vanilla generated structures (`place structure minecraft:village_plains`) and `.nbt` templates. A
village's extent is not known before it is placed, so it cannot be undone exactly, and it brings
vocabulary ("village") and variation the parameters do not control. Templates are worth it when a
building cannot be described by parameters; it would live in a data pack under `infra/minecraft/`, our
own or permissively licensed, with its source and licence recorded.
