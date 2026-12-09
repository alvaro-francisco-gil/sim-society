# Buildings: the built environment as a scenario variable

**Priority:** high (Álvaro, 2026-12-09)
**Gate:** none
**Next:** merged (#37); the examples carry D-place experiment 1's economy and free time; then retire this plan into docs/buildings.md

**Goal.** The same society can be put in an open field, a plain small shed or a vast stone hall with
everything else fixed, so D-place (`docs/knowledge/directions.md`) can be studied. Álvaro, 2026-12-09:
"where we are located also influences the people that we are". Approved 2026-12-09: "yes to all ... do
everything".

## Design

1. **A scenario `buildings` block.** Parametric buildings, built deterministically with `fill` commands:
   each occupies a named zone (its footprint is the zone's rectangle, walls on the zone's edge), with
   ceiling height, floor, wall and roof materials, windows, columns and the door's side and width as
   parameters: the experimental variables. Switches `build` (Minecraft: put the blocks up) and
   `describe` (tell agents where they are) separate the two channels (D-place experiment 6).
2. **Zones.** A building is its zone, so an institution's timetable opens and closes it as it does any zone.
3. **Perception.** One `Place:` line in the observation, computed by the runner from the spec and the
   agent's position, so Minecraft and the text twin say the same words. Physical facts only (size,
   ceiling height, materials, door, how many others are inside); never evaluative words.
4. **Log.** A `world` event and the manifest carry each building's spec, its world bounds and a hash.
   Time inside each building per agent goes in `analysis.json` (not the judge).
5. **No leaks between runs.** Before building, the blocks the build will change are read from the world;
   at the end of the run (also on Ctrl-C) they are put back with `fill` commands, merged into boxes. The
   commands are also saved in the run folder, and `pnpm sim unbuild <run>` replays them after a killed run.
6. **Examples** (plumbing checks, not experiments): `place-field`, `place-shed`, `place-hall`, and `place-none`
   (no description), with D-place experiment 1's economy (pay) and free time.
7. **Docs:** `docs/buildings.md`, the text-twin table, AGENTS.md layout.

## Not now

Vanilla generated structures (`place structure minecraft:village_plains`): their extent is not known
before they are placed, so they cannot be undone exactly, and they bring vocabulary ("village") with them.
Our own `.nbt` templates: worth it once a building cannot be described by parameters; none needs it yet.
