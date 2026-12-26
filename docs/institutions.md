# Institutions: rules on roles, speech, places and time

A scenario's `institution` block sets the rules a group lives under. Each rule is a switch, off
unless named, so a setting can be changed one rule at a time (a flat group against a hierarchical
one, a hall open all day against open only in class). Code: `src/sim/institution.ts`. It works the
same in the text twin and in Minecraft. The judge does not read it.

## The switches

```json
"institution": {
  "roles": {
    "assigned": { "Tomas": "teacher" },
    "trait": "job",
    "chosen": { "question": "Will you teach or learn today?", "options": ["teacher", "student"] },
    "default": "student",
    "describe": { "teacher": "You teach the others.", "student": "You are here to learn." }
  },
  "lead": "teacher",
  "outfits": { "teacher": { "chest": 5978665, "legs": 3026486, "feet": 1973019 } },
  "speech": "flat",
  "actions": { "student": ["say", "whisper", "wait"], "*": ["say", "whisper", "go_to", "wait"] },
  "timetable": [
    { "name": "lecture", "seconds": 60, "open": ["hall"], "speech": "hierarchical",
      "actions": { "teacher": ["say", "wait"] }, "brief": { "student": "Listen." } },
    { "name": "free-time", "seconds": 60, "open": ["yard"] }
  ],
  "repeat": false
}
```

- **Roles.** An agent's role is, in order: `assigned` by name; the value of a `population` trait
  named by `trait` (src/sim/population.ts); its own answer to `chosen`, asked of every agent still
  without one before anyone acts; else `default`. Each agent is told its role and the role's
  `describe` line in its prompt.
- **Outfits by role** (`outfits`, Minecraft only): leather armour dyed these colours (0xRRGGBB as a number;
  `head`, `chest`, `legs`, `feet`, each optional), put on everyone of the role once roles are set and taken off
  as the run ends, so people tell the teacher at a glance. An agent's observed inventory never lists armour.
- **Skins by role** (`skins`, Minecraft only, with people and the kit): `{ "teacher": "teacher.png" }`, a 64x64
  classic-arm picture in `SIM_HOME/skins`, downloaded by hand and never committed (no licence comes with most).
  Those `assigned` the role log in under a UUID whose default skin no one else in the run has, and the kit's pack
  draws that default as the picture (`src/world/minecraft/skins.ts`); nothing is uploaded or signed elsewhere. A
  client without the pack sees a default skin. A missing picture leaves a default skin and a line in the log.
  Campus-life's `teacher.png` is "Old Professor in Brown Suit Jacket", picked by Álvaro on 2026-12-21: on a new
  machine, `curl -L -o "$SIM_HOME/skins/teacher.png" https://skinsmc.s3.us-east-2.amazonaws.com/be77bcdd8b20469085b62ece0202d799`
  (the picture at skinsmc.org/skin/587569; sha256 `72e850c74ed66cc7b766f03f2c52bee480fccbd795c29a987024d989efd1bdd0`).
- **Actions by role.** `actions` maps a role (or `"*"` for the others) to the actions it is offered.
  A period's own `actions` win while it lasts; a period without them goes back to the institution's,
  then to the scenario's. An action outside the list is refused if the model answers with it anyway.
- **Who may speak to whom** (`speech`, run-wide or per period):
  - `"flat"`: anyone to anyone.
  - `"hierarchical"`: only the `lead` role says things to everyone; the others whisper to the lead only.
  - `{ "whitelist": { "role": ["other-role", "all"] } }`: whom each role may whisper to; `"all"` lets
    it speak in public too. A role not listed may not speak.
- **Timetable.** Named periods in order become the run's phases. At each the World announces the
  period ("Now: lecture, for 60 seconds. Open: hall; every other place is closed. Only the teacher
  speaks to everyone."), or the period's own `announce`. `open` lists the zones open in it; a zone
  not listed is closed (absent `open`: all open). Zones can overlap: a point is closed if any closed zone
  holds it, so a period that opens rooms of a building must open the building's own zone too (`"open":
  ["campus", "teaching"]`). `repeat` runs the timetable again until the budget ends. A timetable is not
  combined with teach-skill, diffusion or a chain, which have phases of their own: an `exam` (docs/exam.md) teaches and tests teach-skill's rule inside one, in both settings.
- **The passing bell** (`"passing": 25`, seconds; 0 or absent: none). That long before a period ends, the
  World says `The bell rings: lunch starts in 25 seconds, in the canteen.`, the next period's
  zones open beside the current ones until it starts (an `institution` event `bell`), and people hear a bell
  and see the next period's title. The day's last period rings nothing: the night moves everyone home. With a
  bell, every agent's observation also carries a `Timetable:` line: `now class in classroom 1, 42 s left;
  next: lunch in the canteen`, and after the bell `the bell has rung: lunch in the canteen starts in 18 s`. The bell
  and the line say what comes and where, never "go" (campus freedom, 2026-12-21). Before the bell (2026-12-20) periods started the moment the last one ended, and 9 Qwen
  students reached the library in 10 of 27 study periods. A bell as long as a period is refused.
- **Convening** (`"convene": ["teacher"]`, roles; `["*"]` everyone; default none). As a period with a room starts, the
  agents of these roles are moved there at once (an `institution` event `convened`); people never are. Without it each walks,
  or does not: Qwen teachers often lectured from their dorm to nobody (`docs/test-log.md`, 26 Dec), which lowers what a class
  learns whatever else a test varies.
- **Places to choose** (`"places": { "library": "a shelf of books with every quest's recipe" }` on a period): rooms
  one may spend the period in, with what each offers. They close nothing and order nothing; the presentation day's
  tour shows them after the periods' rooms ("Here is a shelf of books with every quest's recipe, for free-afternoon").
- **A timetable that suggests** (campus-life since 2026-12-21, Álvaro: "i feel we are guiding and forcing the agents
  too much into a single path"): no period has `open`, so no room closes during the day, and every brief says what
  the timetable says ("The timetable says: class in classroom-1, where the teacher explains how to make the next
  quest's item"), never "Go to". What follows from skipping a period is natural: class is where the teacher tells
  the next recipe, the project is the team's time with its crafting table, lunch is the meal. People keep the
  compass, trail, panels and bell as guides. Zones, `open` and the zone guard stay for scenarios that close places.
- **Travel** (scenario-wide, `"travel": "walk"` by default, or `"teleport"`): with `teleport`, `go_to_room`
  moves a body into the room's entry cell at once instead of walking (refused, as a walk is, when the room is
  closed), and people's "Where is…" does the same for them. It holds for everyone in the run, never for people
  alone (Álvaro, 2026-12-20).

## A timetable within days

With `days` (src/sim/days.ts) a day is the timetable once, then night falls (reflection, forgetting) and
the next day starts the timetable from the top:

```json
"days": { "count": 3, "dayMinutes": 4.5, "homes": { "Ana": "dorm-1", "POWERVARO": "dorm-9" } },
"institution": { "timetable": [{ "name": "class", "seconds": 90 }, { "name": "lunch", "seconds": 60 }, { "name": "free", "seconds": 120 }] }
```

- **The day is the timetable**: its periods' seconds together must equal `dayMinutes` × 60 (the scenario
  does not load otherwise, and the message gives the right `dayMinutes`), and `repeat` is not allowed. One
  rule, no remainder: a day never ends part way through a period, and never has a stretch no period rules.
- **Phases** are named `<period>-<day>` (`class-1`, `lunch-1`, `night-1`, `class-2`), as `repeat` names
  rounds, so an economy's wage or a probe names one day's period. The first period of each day opens
  with `Day 2 of 3 begins.` before its own announcement. Within a day recent steps are kept; across a night
  only the notebook carries over, unless `days.keepMemory`.
- **Homes** (`days.homes`): each agent's or person's home, a named room of the scenario's schematic
  buildings (docs/buildings.md, "Rooms as places"). Everyone with a home starts the run in it and is moved
  into it as each night falls: in Minecraft a `tp` to the room's entry cell, in the text twin the position
  becomes that cell. A `home` event logs each move (`agent`, `room`, `when`: `start` or `night-1`...), the
  replay shows it, and the agent's Rooms line ends with `your home: dorm-1`. A person moved home is told so
  and may stay there when the dorms close, as anyone inside a zone as it closes may. A name that is no one
  in the run, or a room the buildings do not name, stops the scenario from loading; a home the world cannot
  find (rooms not described: `buildings.describe: false`) stops the run before anyone acts.
- **A presentation day** (`days.presentation: true`, src/sim/presentation.ts): a day 0 before day 1, as a
  university holds one. The lead role leads everyone room by room through the rooms the timetable is held in
  (`room` on a period), in the order a day first uses them, 60 s a stop (`tour-classroom-1`, `tour-canteen`...).
  Every agent's brief says where the tour goes; at each stop the World names the room, its floor and the room
  under it or next to it (`This is the library: floor 4, above the hall. Study is held here.`, a `tour` event),
  and the same line is written in every agent's notebook (a `note` event), so it lasts across the nights. A
  night (`night-0`) follows, everyone is moved home, then day 1. The budget must hold the tour: 60 s for each
  room.

## A team project

A scenario's `project` (src/sim/project.ts) makes students need each other: the jigsaw classroom, where each
member of a team holds one piece and the team succeeds only by putting the pieces together (Álvaro, 2026-12-20:
"right now i think any ai has talked to me cause there is no incentive"). It is a ladder of quests, each harder
than the last, so a run shows how far each team climbs (Álvaro, 2026-12-21: "so we don't stop at the first quest
but see how far they can progress").

```json
"project": {
  "period": "project", "rooms": ["classroom-2", "classroom-3", "classroom-4"],
  "quests": [
    { "name": "a stone pickaxe", "make": "stone_pickaxe", "steps": [{ "item": "stone_pickaxe", "count": 1 }],
      "pieces": [{ "name": "the cobblestone", "items": { "cobblestone": 3 } }, { "name": "the sticks", "items": { "stick": 2 } }, { "name": "the recipe", "maker": true }] },
    { "name": "an iron pickaxe", "make": "iron_pickaxe", "ask": true,
      "steps": [{ "item": "iron_ingot", "count": 3 }, { "item": "oak_planks", "count": 4 }, { "item": "stick", "count": 4 }, { "item": "iron_pickaxe", "count": 1 }],
      "pieces": [{ "name": "raw iron", "items": { "raw_iron": 2 } }, { "name": "raw iron", "items": { "raw_iron": 1 } }, { "name": "the coal", "items": { "coal": 1 } }, { "name": "a log", "items": { "oak_log": 1 } }, { "name": "the making", "maker": true }] }
  ]
}
```

campus-life climbs seven: a stone pickaxe; a wooden pickaxe from 2 logs (planks, sticks, pickaxe); a shield (4
pieces); a lantern (5 steps: planks, sticks, a torch, nuggets, the lantern); an iron pickaxe (smelting); a piston
(6 pieces); a map (smelt 4 iron, a compass, 9 paper from sugar cane, the map: 7 pieces). The last four are `ask`.

- **Recipes.** A quest's `steps` are made in order from its pieces' items and the steps before; each is a recipe
  of src/world/recipes.ts, Minecraft 1.21.1's (tests/recipes.test.ts checks them against minecraft-data): crafted
  in the hand, at a crafting table, or smelted in a furnace with coal (one per 8 items, 10 s each). A scenario
  is refused when a quest's pieces do not make its item (`questProblems`).
- **Teams.** Everyone of the `role` (default `student`) is dealt into teams, one per room, in order: people
  first, then agents as the scenario lists them, so a person joining campus-life is in team 1 with two agents.
  Teams are of near-equal size and never of one (eight students make 3, 3 and 2; nine, three of 3). A `world`
  event `project: "teams"` logs them.
- **Pieces.** A team's first quest is dealt as the `period` first starts, and each next quest the moment the last
  is shown: every item of the old quest is taken back, and each piece goes to a member in turn, moving on one
  member each quest, so the maker changes. The holder of the `maker` piece makes the item; the others hold `items`,
  handed to them by the world. A `world` event `project: "deal"` logs the quest and who holds what.
- **Dealt whole** (`"dealing": "whole"`; `"split"`, a piece to each, by default): every member is handed every piece and
  knows the recipe, on an `ask` quest too, so nobody needs anyone: a control for what needing each other adds. The
  teams, quests and coins are the same, one item shown finishes the quest for the team, and `restart_quest` starts over
  only one's own set. The project period's own brief should say so too (docs/exam.md has the line).
- **Know-how.** On a quest without `ask` the maker knows the recipe (its steps in words). On an `ask` quest only
  the `showTo` role knows it, and the books on the `shelf`. The team learns it in one of two ways, and everyone in
  it then sees it ("Tomas told your team the recipe: ...", "Ana read the recipe on the library's shelf: ..."), a
  `world` event `project: "learned"` with `how`:
  - `told`: someone of the `showTo` role says or whispers a line that a member hears (a whisper to them, or a say
    whose result lists them as heard) and that names every ingredient of the item's last step, by the last word of
    each item, singular or plural ("8 iron nuggets around a torch" tells a lantern: `tellsRecipe`). Asking him
    alone teaches nothing; in class, a teacher telling the quest most teams are on teaches every team in earshot on it.
  - `read`: a member `study`s in the shelf's room (`"shelf": "library"`), 5 s of reading (`STUDY_MS`); refused
    elsewhere, with where the shelf is. People study with `!study`, the book's "Study at the shelf", or a right-click
    on a bookshelf or lectern (the plugin sends `!study`; the engine says whether it is the shelf's room).
  - `read ahead`: a read gives the recipe of the team's quest **and the next one** (Álvaro, 2026-12-21: "make study
    more useful"). A next quest that only the teacher knows is known the moment it is dealt ("Ana read it ahead on
    the library's shelf: ...").
- **The shelf.** Besides the recipes, with `grounds` the shelf holds a **field guide**: each patch of the grounds,
  where it lies and around which spot ("the quarry, north of the campus around x 0 z -62: stone (gives
  cobblestone), coal_ore ..."). It is the only place that says so; others learn it by being told or by walking
  there. Whoever read it sees it at the end of their Project line from then on. Every read is a `project: "read"`
  event with what it `taught` (`recipe 4`, `recipe 5`, `guide`); a read that teaches nothing new (the team has
  read both recipes and the reader the guide) answers "nothing new in the books for your team" and counts as a
  wasted turn (`wasted: "nothing new"`, `pnpm sim arrivals`).
  The `showTo` role sees every recipe, every team's quest, and the quest most teams are on, to teach in class.
- **The period.** As it starts each member is told where the team works ("Your team (team 1: you, Ana and Bruno)
  works in classroom-2, where its crafting table is"), and in
  Minecraft each team room has a crafting table, and a furnace when a quest smelts, put there at setup. The
  period is the team's working time; a quest goes on from one day to the next. Agents see a `Project:` line every
  step: their team, the quest ("Quest 2 of 7: a wooden pickaxe"), who holds which piece, and the next thing to do
  ("Bruno needs your 2 raw_iron: give it to Bruno", "Ask Tomas how to make a lantern: whisper to Tomas (ask the
  teacher), or read it on the library's shelf (study)", "Next:
  craft 8 oak_planks (craft)", "Next: smelt 3 iron_ingot at the furnace in classroom-2 (smelt)"). The maker's next
  step is the last step whose inputs they hold and whose result is still wanted, read from their inventory.
- **Done.** A team finishes a quest when one of its members holds the item within `showRadius` blocks (default
  6) of someone of the `showTo` role, at any time of the day: a `world` event `project: "done"` with the quest's
  number. An economy's `project` rule pays every member then (docs/economy.md). `project.json` in the run folder
  holds each quest finished, each team's highest quest `reached` and quests `done`; `pnpm sim arrivals` prints them.
- **Missing pieces.** A piece the team no longer holds (lost, given away, spent on a wasted craft) is worked out
  from what the maker still needs and what each member holds, and the Project line says so with where it comes
  from: "Your team no longer holds 3 cobblestone (mine stone in the quarry): gather and make it (where: the field
  guide on the library's shelf), or start the quest over (restart_quest)". An item made from others names its
  way down to the grounds ("iron_ingot (smelt it from raw_iron: mine iron_ore in the quarry, coal as fuel)").
- **Starting over.** `restart_quest` (people: My project > "Start this quest over", `!restart`) takes back what the
  team made from the quest's pieces (every step's item, and the pieces' own items up to what was dealt: a
  member's gathered surplus stays) and deals the pieces again as at the deal. Once per quest each period; a
  `project: "restart"` event logs who and what was taken.
- **The blackboard and the recipe book** (people only). Over each team room's crafting table floats a blackboard:
  the quest, the next step, and that step's crafting grid as letters (`[C][C][C] / [ ][S][ ] / [ ][S][ ]`, `C =
  cobblestone, S = stick`: `gridWords`, from src/world/recipes.ts, whose grids tests/recipes.test.ts checks against
  minecraft-data). Each recipe the person's team knows (quests done, dealt with their recipe, learned, read) is
  unlocked in their own Minecraft recipe book (`recipe give`), which starts empty each run, so a click lays it out.
- **Giving.** In a scenario with a project, a Minecraft `give` hands the items over at once (the server's clear and
  give, once the giver has walked within reach) instead of tossing them: in a team room a toss went to whoever
  stood nearest, the giver too, and a maker waited for pieces that never came (scripted campus day, 2026-12-20).
- **People** in a team see it on the kit and give their pieces from the book (docs/playing-the-features.md).

The text twin crafts the item without a crafting table (docs/text-twin.md). The judge does not read the project.

What each student can do alone afterwards is measured by exams, not by quests: docs/exam.md.

## Gathering in the grounds

A scenario's `grounds` (src/world/grounds.ts) lays patches outside the buildings, where students gather what a
quest is made of (Álvaro, 2026-12-21: "gather only outside the buildings"):

```json
"grounds": [
  { "kind": "wood", "name": "the wood", "where": "just north of the main building, by its north door", "x": -12, "z": -60 },
  { "kind": "quarry", "name": "the quarry", "where": "north of the main building, east of the wood", "x": 6, "z": -55 },
  { "kind": "reeds", "name": "the pond", "where": "north of the main building, west of the wood", "x": -30, "z": -54 }
]
```

- **Patches.** `x`, `z` are from the placement centre, as zones are; a patch on a zone is refused. A wood is 16
  oaks of 4 logs (64); a quarry a stone mound 8 by 6 and 2 high studded with 12 iron, 6 coal and 4 redstone ore;
  reeds a pond in a ring of sand with 30 sugar cane. In Minecraft they are raised with the campus and undone with
  it (their undo in `buildings-undo.txt`, so `pnpm sim unbuild` and `pnpm mc:restore base` clear them too); a
  `world` event `grounds` logs each patch, its pad, its spot and its blocks.
- **Within reach.** In Minecraft each patch stands on a levelled pad (grass on 8 blocks of dirt, 20 cleared above)
  at the floor height of the building nearest it, 2 blocks round the patch and stretched to that building's edge
  when the gap is at most 16 blocks, so the walk out of a door is short and flat. The field guide's "around x z" is
  the patch's spot: the middle of its side facing the building, a step out. On the campus all three stand north
  of the main building, the wood's spot at the edge cell nearest a room by walking (schematic x 37, worked out
  with the route table of src/world/minecraft/routes.ts): before, the wood stood in a dip 8 blocks under the
  campus floor and walks there ran out of time 15 to 70 blocks short (run 20261221-151250, 3 blocks gathered in
  three days). The text twin has no terrain and no pads.
- **Refilled each night.** As each night falls every patch is put back to its full contents: only blocks that are
  gone, never one where someone stands (in Minecraft, per cell `execute if entity @a[…]` and then `setblock …
  keep`, with the patches' chunks held loaded). A `world` event `grounds: "refill"` logs the night, the blocks
  `placed`, by block, and how many were left out `onPlayer`. Two commands, not one `execute unless entity … run
  setblock`: a setblock failing under `execute` answers nothing over RCON, as a player in the way does, so every
  standing block was counted under someone (164 of 174 each night of run 20261221-151250). A run of 32 logs had
  all of them cut by day 2 and 494 collects refused after (run 20261221-125750).
- **The smoke check.** Before a Minecraft run with grounds starts, its last agent is handed the meal (hunger's give)
  and a piece of the first quest (the project's hand), walks from where it stands to each patch's spot and collects
  one block, an action's time each; then it is put (`tp`) in the first team room with the inputs of the first quest
  crafted both in the hand and at a table and smelting nothing (the campus's quest 2: two logs for a wooden pickaxe),
  and makes it step by step (src/sim/smoke.ts; on the campus the longest walk 11 s, the pickaxe about 4 s). Each step is a `setup` event `smoke …`; then the
  grounds are refilled and the body emptied and put back. Anything that failed is named and the run does not start:
  a give the kit's `/give` shadowed (#88 until #93), a craft that never goes through (below) or a patch no walk reaches.
- **Crafting in Minecraft.** A body crafts one click at a time, each waited on until the server has sent the window
  back and gone quiet, and every click carries its own window's state id (src/world/minecraft/body.ts, `craftAt`,
  `stateIdPerWindow`). Mineflayer's own craft clicked ahead of the server's answers on Paper: at a table it made
  nothing, and in the hand it left the body's copy of its inventory out of step, so every team of run
  20261221-170102 stopped at quest 2 with the planks and sticks in hand. A craft that makes nothing now says so
  ("the craft of wooden_pickaxe did not go through"), never "you crafted 0". Every quest of campus-life was made
  live from its pieces' inputs alone, smelting included (2026-12-21).
- **By hand.** A grounds block breaks at the first hit and its item goes straight into the breaker's inventory
  (at their feet when it is full), tool or none, so no drop is chased: stone gives cobblestone, iron_ore raw_iron,
  coal_ore coal, redstone_ore redstone (the kit plugin's Grounds.java, for every player; without the plugin a run
  with grounds stops). A tool would itself be a quest's item, so none is handed.
- **Never a building.** No block on a schematic building's footprint (walls, floors, furniture, roof) breaks: an
  agent's `collect` skips them and, when every block of the kind within 32 blocks is a building's, is refused
  with the reason; a person's break is cancelled by the plugin with an action-bar line. No block is placed while
  the grounds are on.
- **Who.** Gathering is an action like any: campus-life offers `collect` to students in the project and the free
  afternoon, and people are in survival mode exactly when their role may `collect` (adventure otherwise). An
  agent's `collect` names a block or the item it drops ("cobblestone" mines stone), takes in Minecraft only blocks
  with a face open to the air (the stone under the pad is no one's to reach), and counts what came into its hands
  within 2 s (a drop outside the grounds, vanilla's, it steps to). Until the smoke check, "collect cobblestone"
  broke nothing, the block's name not being the word asked for, and a cut log's drop, popped out beside the trunk,
  was often left lying: the plugin now hands it. Each result lists the blocks
  `gathered` and where, and `pnpm sim arrivals` sums them by block and patch, with how many stood on a building,
  and each night's refill. A collect refused because none of what it names is within 32 blocks ("no oak_log within
  32 blocks") is a wasted turn there, "nothing to gather near".
- **Text twin.** The same patches, their gatherable blocks kept as cells; a collect takes the nearest within 32
  blocks, and Around you counts those within 16.

## Hunger

A scenario's `hunger` (src/sim/hunger.ts) makes a meal period matter: Álvaro, 2026-12-21, "make lunch matter, add
hunger so they eat", after a Qwen campus run in which 16 of 27 lunch periods found the agent in the canteen.

```json
"hunger": { "drain": 3, "meal": "lunch", "dish": { "cooked_beef": 2 } }
```

- **The bar** is Minecraft's food bar, 0 to 20, for agents and people alike (`start`, default 20). It drops
  `drain` (default 3) as each period of the timetable starts, the meal period too; a night drains nothing. On the
  campus a student who eats every lunch is at about 5 when the next lunch starts, and one who skips it is hungry by
  the free afternoon and at 0 the next morning. It never drops below 0, and 0 does no harm.
- **The meal.** Walking into the `meal` period's room during that period (the scenario check wants it to have
  one) hands each one the meal once: the `dish`'s food items (default two steaks, 8 points each) into the
  inventory, with nothing to type (Álvaro, 2026-12-21: "if you simply enter the canteen you get food directly
  without typing"). A person sees "Lunch tray" as a title; an agent's Hunger line says it holds food and to eat it.
  `!eat`, "Take a meal" in the book and an agent's `{"action":"eat","item":"meal"}` take it too, should the walk in
  have missed it. A shop item with `food` hands that food item, anywhere (docs/economy.md).
- **Eating is Minecraft's** (Álvaro, 2026-12-21: "I would prefer that I need to eat it as in Minecraft happens"):
  a person holds the food and keeps the right button down, an agent's `eat` consumes a food item it holds (refused
  when it holds none, or is full), and the bar rises by Minecraft's own value (src/world/food.ts, which the text
  twin eats by). `eat meal` eats the meal's food when the agent holds some, else takes the meal and eats one. Food
  not eaten stays in the inventory.
- **Hungry** is `hungryAt` (default 6, where vanilla stops sprinting) or less: one walks slowly, Slowness I in
  Minecraft (15% slower) and the same in the text twin's walks.
- **What agents see.** `eat` is offered in every period. Every step a `Hunger:` line: `peckish (food 11/20); you
  eat at the canteen at lunch.`, or `You are hungry (food 5/20): you walk slowly. Eat at the canteen at lunch.`,
  and with food in hand `You hold food (2 cooked_beef): eat it now, {"action":"eat","item":"cooked_beef"}.` The meal
  period's brief says where the meal is, how to eat it and what skipping it costs; `food` in the observation is the
  body's own bar.
- **In Minecraft** the plugin keeps each bar where it is but for eating (`simkit food <name> <level>`): it cancels
  walking's drain, turns off natural regeneration while any bar is held (peaceful's refill fires no event, so the bar
  flickered; the plugin heals one half-heart a second instead, as peaceful does), keeps saturation at 5 (no shaking
  drumsticks but on an empty bar), lets eating through, and lowers the bar by the drain
  (`simkit food <name> drain <n>`, answering the new level). What a person eats is queued on the poll channel as
  `<name> ate <item> <level>`; an agent's body reports its own. It lets go when the run ends or the player leaves.
- **In the log**: `world` events `hunger: "drain"` (every level, at each period), `"meal"` (handed out), `"ate"`
  (item and the bar after) and `"snack"`. `hunger.json` in the run folder: meals handed and food eaten per person,
  snacks, minutes spent hungry, the levels at the end. `pnpm sim arrivals <run>` prints meals handed and food
  eaten per lunch and each one's minutes hungry.

## Hits

A hit is seen, not judged (src/world/hits.ts; Álvaro, 2026-12-21: "in reality you dont have a clear 100% verifier of
whether something has really happened"). No rule, fine or verdict follows; who noticed it, and how, is all the world
gives, at the head of each one's next observation, apart from what it saw others do (the same hit again counted):

- the one hit: `Just now: POWERVARO hit you. It hurt: your health is 19 of 20.` (a fist costs half a heart; the
  peaceful server heals it);
- anyone within 12 blocks (`SEE_BLOCKS`) facing within 60° of it (`FACING_DEGREES`) with nothing solid between
  their eyes and it: `Just now: you saw POWERVARO hit Tomas.`;
- anyone else within 8 blocks (`HEAR_BLOCKS`): `Just now: you heard a hit nearby.`, with no names.

With `mind.people` (on in campus-life) each agent also keeps it of the hitter, `POWERVARO hit me twice (day 1,
lunch)`, `I saw POWERVARO hit Tomas (day 3, project)`, shown whenever one of them is near or named, through the nights
(docs/memory.md, "Memories of people"). And each campus agent has a temperament of its own, one line in the scenario
(`temperament`: confronts, avoids, tells the teacher, lets it go, jokes…), shown in its system prompt; it shapes
more than hits.

What follows is social: they may react, tell others or tell the teacher, who knows only what he saw or was told.
Agents have no hit action; the hits are people's, read in Minecraft from the server's damage event that every body
near it receives (src/world/minecraft/hits.ts; Mineflayer's `entityHurt` with its source), one hit however many
bodies are told; each observation carries what its body noticed as `hits`. The text twin has no people, so no hits. A `hit` event logs
who hit whom, where, and who felt, saw or heard it; `pnpm sim arrivals <run>` lists them.

## What a refusal does

The action does not happen; the agent is told why ("only the teacher speaks to everyone now; nobody
heard you. You may whisper to the teacher (Tomas)": the lead role is named with who holds it, since Qwen3-4B
students whispered to "teacher" when told only the role), and being told no costs a second (`REFUSED_MS`), so a
refused agent does not retry at once. A closed zone refuses `go_to` with a destination inside it, `go_to_room`
into a room inside it, and `go_to_player` or `give` toward someone inside it. An agent already inside when a zone closes is not
moved out and may walk within it or out (a destination in the zone it stands in is not refused), and a path that crosses a closed zone on the way elsewhere is not refused. A zone can hold a
building (`docs/buildings.md`); closing it closes the building by rule, and its door stays open.

Zones are three-dimensional where they need to be: a zone may be named rooms of a schematic building
(`{ "name": "dorms", "rooms": ["dorm-*"] }`), or a box with a height range (`y1`, `y2` above the ground),
so closing the dorms upstairs leaves the classrooms below them open (docs/buildings.md, "Rooms as
places"). A point is in a zone by the block its feet are in.

People in the run (`humans`) may be `assigned` a role and are held to the same rules: docs/playing-the-features.md.

## In the log

- `institution` events: `choice` (an agent's answer to `chosen`), `roles` (every agent's role),
  `period` (each period as it starts, with its open zones and speech rule), `refused` (agent, rule:
  `actions`, `speech` or `zone`, the action, the period, the message).
- `institution.json` in the run folder: roles, periods with their start times, refusals by agent and
  rule, and the total. `pnpm sim runs` shows the total as the `refused` column; `pnpm sim view` shows
  the roles and periods, each refusal as its action's failed result, refusals by rule over time, and any
  per-agent measure averaged by role.

Branches (`docs/branches.md`) replay the role questions in the same order, so a branched run keeps
its roles.

## Example

`scenarios/institution-lecture.json`: a teacher and three students; a lecture in the hall under a
hierarchy, then free time in the yard with the hall closed. `scenarios/campus-life.json`: a timetable within
three days on the campus, with homes in the dorms, a team project each day, and a free afternoon each spends as they
choose (docs/playing-the-features.md, "Live on the campus").
