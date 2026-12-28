# The open world

A scenario with `wild` puts people on natural land and leaves them to themselves: no rooms, timetable or tasks. Why, and what
comes next: `docs/plans/ongoing/open-world.md`. Minecraft only; the text twin has no land.

    pnpm sim run scenarios/alone.json --world base            # one person, three Minecraft days, up to an hour
    pnpm test:e2e tests/wild.e2e.test.ts                      # every action once, a death, a night slept through

It starts from a saved world (`--world`) or a fresh one (`--reset`), as people change the land for good.

    "wild": { "days": 3 }

The run ends at the sunrise after that many days, when nobody is left alive, or as `budget.seconds` are spent. A Minecraft day
lasts 20 minutes, about 11 when everyone sleeps through the night.

## Nature

`src/sim/wild.ts` sets it when the run starts and puts the server back when it ends, however it ends: difficulty hard, because
hunger kills only there; no monsters; days and weather that pass. Any other run finding the server not peaceful makes it so.

**A death is final.** It is logged with the server's own words (`"wild": "death"`, "Vera starved to death"), and the dead leave the
server: Minecraft would wait for them to lie down before it skips a night.

## What a person perceives

Besides what every body perceives (`src/agent/observation.ts`):

- `You feel:` hunger, wounds and tiredness in words, never what to do about them;
- `World:` the hour, the kind of land, the animals in sight, and the nearest of each landmark (water, trees, crops, a bed, a
  furnace) with how far and which way. Ore is seen only where a face of it is open.

## What a person can do

Offered only in an open-world scenario: `explore`, `hunt`, `plant`, `build`, `dig`, `sleep` (`src/agent/actions.ts`). The campus's
own actions reach further here: `collect` takes any block, with the best tool held, leaves unripe crops alone and says which
tool is missing; `smelt` also cooks, on coal, charcoal, logs or planks.

| File | |
|---|---|
| `src/sim/wild.ts` | The setting, nature, the days and the dead |
| `src/world/wild.ts` | Words and tables: feelings, hours, directions, what cooks, burns and grows |
| `src/world/minecraft/wild.ts` | The acting, on Mineflayer and its pathfinder: paths, digging, choice of tool, beds |
| `src/analysis/wild.ts` | Each life in numbers (`analysis.json`, `wild`; printed after the run) |

## Limits

- A walk goes only where feet can go. In a hole, any action that goes somewhere first cuts steps up through natural ground;
  what people made is never broken for it, so someone walled in must `dig` out.
- Doors are walls to a walk, as in the campus: a house needs an opening.
- No fishing, breeding, boats, shearing or armour yet.
- One person's prompt still says it lives "with other people" (`src/agent/mind.ts`), as every recorded run's does.
