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
hunger kills only there; days and weather that pass; monsters only with `"monsters": true`. Without them Minecraft lets no animal be
born wild either (`herds`, below). Any other run finding the server not peaceful makes it so.

**Sitting still makes one hungry too**, with `"appetite": 12` (food points a day, of a bar of 20; a loaf gives 5). Minecraft spends
food on effort alone, so people who only talked were as full at sunset as at dawn.

**Herds have young by themselves**, with `"herds": 1`: two grown cows, sheep, pigs or chickens within 16 blocks of each other have one
young that many days apart, until ten of the kind live within 32 blocks (`Herds.java`). A kind hunted down to one is gone from
there. Only land with somebody near lives, as everything in Minecraft. **Crops grow faster**, with `"growth": 3`: a watered plant
ripens in about a day by Minecraft's odds, not three, as a day is a year here; saplings and grass too.

**Starving takes as long as the scenario says**: `"starving": 20`, the minutes from an empty stomach to death in full health, so a
day. Minecraft's own 80 seconds are about four turns of a mind, too few to ask for a loaf and be answered. The kit plugin keeps it
(`Food.java`), and a run that asks for it without the plugin stops.

**Whoever eats mends**: `"mending": 40`, the minutes from near death to full health with 7 food or more, so two days. Minecraft mends
only those with 18 food or more, which this appetite leaves almost nobody, and a wound lasted for good. The plugin keeps it too.

**A death is final**, but where people play ("Playing in it"). It is logged with the server's own words (`"wild": "death"`, "Vera starved to death"), and the dead leave the
server: Minecraft would wait for them to lie down before it skips a night.

## What a person perceives

Besides what every body perceives (`src/agent/observation.ts`):

- `You feel:` hunger, wounds and what has just caused them, want of air, tiredness and loneliness in words, never what to do about them;
- `World:` the hour, the kind of land or how deep underground one is, what one stands on, the way home from far off, what is slow to break and gives nothing with what one holds, the animals in sight (within 32 blocks, and to 64 where nothing stands between), and the nearest of each landmark (water, trees, crops, a bed, a
  furnace) with how far and which way. Ore is seen only where a face of it is open, and so are stone, gravel and clay.

People near are named with how far they are, and whether they lie asleep. What someone does with their hands is seen by whoever
is awake within 12 blocks with nothing solid between ("Joan took 4 bread, out of the chest at 5 64 0"): taking, storing, giving,
crafting, smelting, eating, planting, breeding, milking and combining (`SHOWS`, `src/sim/village-rules.ts`). One can only take unseen
alone, behind a wall or while the rest sleep. What a person playing the game does at a chest is not shown yet.

## Wants

Besides hunger and the rest, each person has two or three wants of its own (`wants` in the scenario; `src/sim/wants.ts`): making,
building, growing, roaming, finding, quiet, teaching, a child. One long unmet is felt ("your hands feel idle"), more strongly later, two at a
time at most, and rests once something is done that meets it. It is said as a feeling; what would meet it is not said. A child
born here takes some of each parent's.

Two more are everyone's: talk wears on one who has said six things and done nothing since, and whoever has not been seen for a day
is missed ("you have not seen Marc for 2 days"), alive or dead, except by those who know of the death (below). What two people last said
to each other about having a child stays with both of them, in their own words, until they have one.

One remembers what one did with one's hands, today and the day before, the last twelve things ("you remember what you did
yesterday: took 4 bread, out of the chest at 5 64 0"; `Villager.deeds`). A mind keeps only its last six turns and its notes: Pau
took four loaves in the night and, asked in the morning, no longer knew it.

## What a person can do

Offered only in an open-world scenario: `explore`, `hunt`, `breed`, `milk`, `plant`, `build`, `dig`, `look`, `sleep`, `hit`, `combine`,
`raise_child` (`src/agent/actions.ts`). The campus's own actions reach further here: `collect` takes any block, with the best
tool held, leaves unripe crops alone, digs steps down for rock that lies only under the ground, and says which tool is missing; `plant` sows up to 16 at a time; `smelt` also cooks, on coal, charcoal, logs or planks.
`look` names the block at a position within 32 blocks when nothing stands in the way, leaning over an edge if need be. A cow
gives `milk` into a bucket once a day, and drinking it feeds as Minecraft's does not (6 food; the kit plugin's `Food.java`).
`sleep` at dusk waits by the bed for the night. A `hit` is felt, seen or heard by whoever is near and judged by nobody (`docs/institutions.md`, "Hits"); a chest opens to anyone.

In deep water a body with nowhere to go treads water by itself, and one out of breath drops what it is at and swims to the
nearest air; paths keep off magma. One whose head a tree or a fall of ground closes in breaks out at once. `wait` ends when a monster comes in
sight; one struck by a monster while its mind is still thinking runs from it, and is told so. Whoever is by when someone dies
sees it and remembers it. It runs while it has more than 12 food,
and walks below that. Where a cave has no way on, a walk cuts steps up toward the sky.

## What nobody knows

Models know Minecraft, so nothing in it can be taught to them. `wild.secrets` draws invented facts from a seed: three common
things that, put together (`combine`), make a fourth worth having. Two right of three says so. `known` names who begins with
one: it is part of who that person is, as is whatever one finds out later. Notes are written only when one chooses to
(`mind.notes`: `action`); with one beside every turn, the last ten, all on bread, were all the notebook held. Who made each, and when, is in the log (`"village": "combine"`) and in `analysis.json`; who told whom is in the log too
(`"village": "told"`: words that name all three things).

## A village

    pnpm sim village scenarios/founders.json --id first --days 3 --world base   # founds it, and lives three days
    pnpm sim village scenarios/founders.json --id first --days 30               # goes on, saved every 3 days (--chapter)
    pnpm sim village scenarios/founders.json --id first                         # who lives there now
    pnpm sim village scenarios/founders.json --id first --copy with-teacher --from 4 --add scenarios/people/teacher.json --days 6

`wild.villages` says who settles where; each village finds one shelter, with a bed each and a chest of bread, that belongs to
nobody and can be taken down. `wild.loaves` is how many loaves it holds for each who settles there (8). Two entries make two villages, `x` and `z` blocks from the centre. The people of one are
strangers to the other until they meet: nobody misses whom they have not met here.

**A day is a year.** People are told their age and the day; a life past 55 may end at any sunrise, likelier each year. Two adults
who are not family raise a child when both choose it on the same day, with 20 points of food between them and a bed to spare. It
is born at the next sunrise, too small to walk until it is five (one of its parents has it with them, and is told so, as is whoever
has met that parent), and then lives as everyone does, smaller until sixteen: its
parents' temperaments mixed, and no memories.

**Chapters.** A chapter is one run, from a sunrise to a later one, at most `--chapter` days, and ends sooner when a child starts
walking. At its end three things are saved together: the land with everyone in it (snapshot `<id>-day-<n>`), what each remembers
(`docs/memory.md`, "Lives across runs"), and who lives (`SIM_HOME/villages/<id>.json`). A chapter that fails leaves the village at
its last sunrise.

**Stopped by itself.** A chapter ends at once, unsaved, when somebody fails to get anywhere six times in four minutes, or when ten
tries in a row to reach one person fail (`src/sim/stuck.ts`; log: `stuck`): twice such a fault of ours starved people while the
day went on. The world as it held them is saved as `<id>-stuck`. Once the fault is mended, the day is lived again from its
sunrise; where the world is not at fault, `--past-stuck` lives on and only logs it. With people in it a village never stops so ("Playing in it"). Read over the 57 village days lived until
30 Dec it stops nine, each of them one in which somebody was in a hole, a cave or a tree.

**Talk.** A message that says what everyone near has just heard, from the speaker or from another, is not said, and the
speaker is told so (`src/sim/talk.ts`): on small models an agreement turned into the same sentence passed round for minutes.
New words, or someone near who has not heard it, and it is said. Whispers count the same. Who does it twice in a row is
offered no talking, and no walking up to people, for a minute or until somebody says something new to them.

**The dead become known.** Whoever was by, or comes within 12 blocks of where it happened, knows. A body nobody has found comes
to light at the second sunrise: whoever lives nearest comes upon it, and it is theirs to tell. Who is told by one who knows,
knows too, and stops missing them (log: `found`, `told_death`). Whoever first comes by the dead takes up what is left of them, a
`skeleton_skull`, told as what it is: it can be carried, given and laid down, and those who see it laid down remember where
(`taken_up`, `laid_down`). What it means to them, and whether they do anything with it, is theirs.

**We do not meddle in a village; we copy it.** `--copy` makes one as it stood at a saved sunrise, and only a copy takes `--add`, a
person from elsewhere: `{ "name", "age", "description", "temperament", "notes" }`. Each such change is kept in the village's file.
An untouched copy beside it shows what would have happened anyway, and several of each what is chance.
A copy holds only what its people had done and seen by that sunrise. Chapters lived before 30 Dec 2026 did not keep that, so
those villages can be copied from their last sunrise alone.

### How many days

`pnpm sim village <scenario> --id <name>` without `--days` shows what each day brought that the village had not had before: things
held for the first time, the share of words never said there, and how many ended the day very hungry. Two days in a row with next
to nothing new and fewer than a third so hungry, and it says since when (`src/sim/village-days.ts`). It counts novelty, not
whether the days were good ones, and a village can be stuck and look settled.
New words mislead when somebody speaks another language: a child who took up Catalan made day 16 of `haiku-3` look new.
What the villages on Claude Haiku have shown so far, to be corrected as more are lived:

| To learn | Days | Why |
|---|---|---|
| Whether a change to the world works | 1 or 2 | faults of ours have shown within the first day or two |
| How a village feeds itself | 7 with three loaves a person (`--set wild.loaves=3`), 15 with eight | with three the bread is gone by day 6 or 7 and the hunger shows from day 4 or 5; with eight it lasted to about day 11. Of three such villages none fed itself, for eating meat raw; the pair begun with eight did on days 14 and 15 (`docs/test-log.md`, 31 Dec) |
| How a village settles | about 13 in the one that lived 15 (`haiku-two-d`: little new since day 13) | `haiku-two-b` lived by one round from day 4 to day 7 (count, hunt, store, tell, sleep; new words down to 3 %), and on day 8 it broke down over missing bread while five of eight went very hungry. Its herds could not grow back then (`herds`); with herds that do, five very hungry became two in one day (day 9). In `haiku-two-c`, with such herds from the start, three of seven were on day 9, one of them through a fault of ours. It has to be seen again |
| What a teacher, a rule or a newcomer changes | 3, from a copy of a village that feeds itself, at least three copies with it and three without | the one time a teacher was heeded, a pupil used it the same day, and the village tried it out the next; three is a guess until copies are compared |
| What a childhood changes | 8 to 10 from the birth | a child walks at 5 |
| What passes to the next generation | 20 or more from the birth | a child is grown at 16 |

So a long run is worth its calls once somebody is born, not before.

| File | |
|---|---|
| `src/sim/wild.ts` | The setting, nature, the days and the dead |
| `src/sim/wants.ts` | What people want, how long before it is felt, and what meets it |
| `src/world/wild.ts` | Words and tables: feelings, hours, directions, what cooks, burns and grows |
| `src/world/minecraft/wild.ts` | The acting, on Mineflayer and its pathfinder: paths, digging, choice of tool, beds |
| `src/sim/guests.ts`, `src/sim/company.ts` | Where people play: how agents treat them, and when they have all left |
| `src/sim/village.ts`, `village-rules.ts`, `village-run.ts` | Who lives, ages, is born; what the world answers while a run lasts; chapters and copies |
| `src/world/secrets.ts`, `src/world/shelter.ts` | The invented facts; the one building people find |
| `src/analysis/wild.ts` | Each life in numbers (`analysis.json`, `wild`; printed after the run) |

## Playing in it

    pnpm sim village scenarios/village-with-people.json --id ours --days 30 --set 'humans=[".YourGamertag","YourJavaName"]'

People join with their own Minecraft (`docs/watching.md`; from a Switch, `docs/playing-the-features.md`), and play it plain: no
kit, book or rules of ours. The world starts when the first of those named is in (within `humanJoinSeconds`); the others arrive
whenever they like, and anyone may leave and come back. Who comes for the first time appears at the shelter's door with nothing.
Agents hear what they type when near, and remember them.

A person gets hungry as agents do. A night passes once every agent sleeps, whoever stays up. Nobody can raise a child with them.
It is never research data, so it is run to be enjoyed: naming people in `humans` changes five things, and a world of agents
alone keeps its rules (Álvaro, 2027-01-01).

| | Agents alone | With people |
|---|---|---|
| The world holds somebody fast | the chapter stops, unsaved | they are taken to the shelter's door, and it goes on (log: `stuck`, `freed`) |
| An agent dies | for good; age kills too | away until the next sunrise, then at the door, hungry and with empty hands; they and the rest remember (`fell`, `returned`). Nobody dies of age |
| It ends | after `--days`, in chapters of `--chapter` | at the first sunrise after nobody has been in it for ten minutes, or the calls to Claude are spent, or a child starts walking; `--days` is the most it lasts |
| It is saved | when a chapter ends | at every sunrise, with everyone in it (`saved`): a crash costs the day it was in |
| How agents treat people | as any neighbour | one agent at a time is told to greet who comes, to answer who speaks to it before all else, and now and then to ask them along (`src/sim/guests.ts`) |

Run the command again and the village goes on, each person where they stood. The door is kept in the village's file (`door`); a
village founded before 2027-01-01 has none there, and whoever comes back appears beside another villager.

## Limits

- A long walk that sets out under the open sky keeps out of caves where any other way leads on. A cave is told by the ground overhead, not by the light, which a body is often told wrong. A walk goes only where feet can go, and where no way leads straight on, to the ground within reach that lies nearest to where
  one is going. Shut in there, under the ground or in a pit, one cuts steps up toward the sky. In a hole, any action that goes somewhere first cuts steps up through natural ground;
  what people made is never broken for it, so someone walled in must `dig` out. With a pickaxe, `collect` also digs its way to
  ore in sight within 20 blocks, never beside water or lava, nor within 6 blocks of a bed, chest or workplace. Nothing is dug while swimming: it takes
  twenty-five times as long and what falls floats off.
- Out of an open shaft, one without a pickaxe piles up the earth or stones one holds, when they reach; `place` puts a block under
  one's own feet where no side is free. `give` drops things down to whoever stands in a shaft or pit
  below. `give`, `go_to_player` and `dig` cut a way through natural ground to what is within 12 blocks where no walk leads, by hand if
  need be, and otherwise name the blocks between. `collect` digs down
  only through what gives something to what one holds, and stops after four steps that gave none of what was sought.
- `collect` reaches a tree's high logs from a pile of the earth or stones one holds, up to ten blocks, and takes the pile down.
- Doors are walls to a walk, as in the campus: a house needs an opening.
- No fishing, boats, shearing, armour or shields yet; against monsters there is only `hunt`, walking away and walls. Fought
  with bare hands a zombie wins: one breaks off when badly hurt.
- One person's prompt still says it lives "with other people" (`src/agent/mind.ts`), as every recorded run's does.
