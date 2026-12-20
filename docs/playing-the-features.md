# Playing the features yourself

A person in a run (`"humans": ["YourName"]`, docs/watching.md) lives under the same bank and rules
as the agents: a balance, pay and the shop (docs/economy.md), a role, speech rules, closed zones and
the timetable (docs/institutions.md). It is the same engine code the agents go through: what you do in
your client becomes the action an agent would send, and is checked, refused and logged the same way
(`src/sim/people.ts`). On this PC only for now; friends come with step 2 of
`docs/plans/ongoing/people-play-the-features.md`.

You play with a **student kit**, as on the popular Minecraft servers: a book of menus, a compass and
signs on the screen. You never have to type a command. The kit comes from our own server plugin
(`infra/minecraft/plugin`, docs/decisions/0004-paper-server.md); agents never get it and never see it.

## Live on the campus

`scenarios/campus-life.json`: Tomas (the teacher) and eight students live three days on the university
campus (docs/buildings.md, "Rooms as places"; the file `campus.schem` must be in `SIM_HOME/schematics`).
A day is 6¾ minutes: class in classroom 1 (90 s, only the teacher speaks to everyone; 3 coins of wage),
lunch in the canteen (45 s), the assembly in the hall (90 s, the teacher speaks), study in the library
above it (90 s, whispers only) and free time (90 s, every room open); periods are long enough to cross the
campus between them (a walk from the canteen up to the library takes about 50 s). Then night falls and
everyone is moved into their dorm. You join as a student, with dorm 5 as your home. About 22 minutes in
all, building included.

Step by step, from a terminal (each command is one line; press Enter after it):

1. Go to the repo: `cd ~/githubs/sim-society`
2. Start the research server: `pnpm mc:up` (it builds the kit the first time, then says when the server
   is up; leave it running).
3. For agents that think, open a second terminal and run `pnpm model:serve`; wait until it says it is
   ready. Without it, use `--backend scripted` in the next step: the agents then only walk to each period's
   room, greet and wait.
4. Back in the first terminal, `pnpm mc:restore base` for the saved untouched world (a campus run leaves
   some water and sand behind), then start the run with you in it:

   `pnpm sim run scenarios/campus-life.json --backend openai --set 'humans=["POWERVARO"]' --set days.homes.POWERVARO=dorm-5`

   No `--world` here: a run with people refuses one ("a staged snapshot places only agents", 2026-12-19).
   The two `--set` add you to this run only; the file stays without you, so it also runs with no one
   joining. It prints `waiting for POWERVARO to join localhost:25565` and waits 5 minutes.
5. Prism Launcher → your 1.21.1 instance → Launch → Multiplayer → Direct Connection → `localhost` → Join
   Server.
6. The campus goes up around you (about 10 seconds), you are moved into dorm 5 and the kit appears in
   your hotbar (the row of slots at the bottom of the screen).
7. When it ends (or press `Ctrl+C` in the terminal to stop it early) the campus is taken down and the kit
   taken back. Then `pnpm mc:down` stops the server. The replay: `pnpm sim view last`.

## The kit

| What | Where | What it does |
|---|---|---|
| **Student book** | hotbar slot 1 (press `1`) | Right-click (hold it in your hand, then the right mouse button) opens its menu, below |
| **Campus compass** | hotbar slot 2 (press `2`) | Its needle points to where your period is held (classroom 1 in class, the canteen at lunch), and to your dorm at night and in free time. Right-click: where it points and how far |
| **Sidebar** | right edge of the screen | Your coins, the period now, the room you are in, where your compass points, your role |
| **Boss bar** | top of the screen | The period's name and the time left; it turns red in the last 10 seconds |
| **Title** | middle of the screen, a few seconds | Each period as it starts: "Lunch / Go to the canteen" |
| **Labels** | floating over each named room's door | "Classroom 1", "Canteen", "Dorm 5"... so you can find your way along the corridors |

The book's menu is a chest-like window: hover over an icon to read it, click it to choose. `Esc` closes it.

| Icon | Menu | |
|---|---|---|
| gold nugget | **Pay someone** | the people within the pay radius (6 blocks on the campus), nearest first; click one, then an amount (1, 2, 3, 5 or 10 coins). Quicker: hold the book and right-click the person |
| emerald | **Shop** | what the World sells and its price; click to buy. What you bought is told to you in chat |
| gold ingot | **My money** | your balance, in chat |
| name tag | **My role** | your role and what you may do now, in chat |
| clock | **Timetable** | the day's periods, how long each lasts and where; the one now glows. Click one to point your compass there |
| compass | **Where is…** | every named room, how far and which way, and its floor; click one and your compass points there until the next period |
| book and quill | **Help** | the rules and the fenced places, in chat |

Every click does exactly what typing the command below would: the plugin hands it to the engine, which
checks it against the rules, answers you in chat (`[World] ...`) and logs it. A payment refused (too far,
not enough coins, the rules of the period) is refused the same way.

Talking is still the chat: press `T`, type, press Enter; agents hear it if the rules allow. A whisper to
one person or agent: `/msg Ana hello`.

## Typing instead (no kit)

On a server without the plugin (the run's log says `no student kit, people type commands`), or if you
prefer, the same things are chat commands. Agents never hear a line that starts with `!`.

| Type in chat | What happens |
|---|---|
| `!help` | the commands, as buttons: click one and it is typed for you; press Enter |
| `!money` | your balance (without the kit it is also always on the bar above your hotbar, with your role and the period) |
| `!shop` | what the World sells, as buttons |
| `!buy notes` | buys it; what you bought is told to you in chat |
| `!pay Tomas 3` | pays 3 coins, if Tomas is within the scenario's radius |
| `!role` | your role and what it may do now |
| `!role teacher` | your answer, when the scenario lets people choose a role (60 s, buttons offered) |

## A smaller try: the village

`scenarios/play-features.json`: Tomas (teacher), Ana (student) and you, POWERVARO, a student.
Everyone starts with 10 coins. The day repeats a lecture (2.5 min: only the hall is open, only the
teacher speaks to everyone, students may only whisper and walk) and a market (2.5 min: only the yard
is open, anyone speaks, 2 coins of wage each). 15 minutes in all. To play under another name, change
`humans` and `assigned` in the file. It has no named rooms, so the compass and "Where is…" have nothing
to point to; the fences below show the places.

`pnpm mc:up`, then `pnpm sim run scenarios/play-features.json --backend openai` (or `--backend scripted`),
then join `localhost` as above.

## The rules, as they hold for you

- **Speech.** When the rules refuse what you say (a student speaking in public during the lecture), no
  agent hears it, you are told why (`[World] Not heard: ...`), and it is logged as a refusal. Other
  people still see it in their chat: the server does not hold a message back.
- **Zones.** Closed rooms push you back as they do agents, and your dorm stays yours at night even when the
  dorms are closed. Doors are left out of the build, so every doorway is an opening. Zones without a
  building have their edge fenced while you play: an oak fence post on every other block, so you and the
  agents walk through the gaps, and a wool post two blocks high at each corner in the zone's colour (hall
  red, yard lime; the order is the scenario's). `!help` repeats it with the periods each zone is open in,
  so you know when its fence means closed: `hall (red corners, open in lecture), yard (lime corners, open
  in market)` (Álvaro, 2026-12-09). Walk into a closed zone and you are moved back to where you stood a
  second before. If you were inside when it closed, you may stay, as an agent may. The fences come down
  when the run ends; they are put up and taken down with the buildings' code (`zoneFence`,
  docs/buildings.md), so a run killed outright is cleaned up by `pnpm sim unbuild <run>`.
- **What your role may do.** Pay, buy, speak and whisper are checked as an agent's. In a period where
  your role may neither mine nor place (the lecture, class), you are in adventure mode: you cannot break or
  place blocks. Walking, crafting and the kit are not restricted.
- **Money.** You earn as an agent does (a wage, a test), are told when you earn or are paid, and agents
  can pay you.

## What is logged

Everything a person in a run does, as docs/watching.md says, plus pay, buy, and every refusal, all
marked `human: true`, whether typed or clicked; `economy.json` and `institution.json` include you. Play
runs are not research data (AGENTS.md: no data about real people).

## How the kit works

The engine drives the plugin over RCON with `simkit` commands (`src/sim/kit.ts`): at the run's start it
names the people and gives the shop, the timetable, the named rooms and their door labels; at each period
the title and the boss bar; every 2 seconds each person's sidebar and compass. A click is queued in the
plugin as the `!` line it stands for; the engine collects the queue four times a second (`simkit poll`)
and hands each line to `PeopleRules.command`, as a typed one. At the end, `simkit clear` takes the kit,
the sidebar, the bar and the labels away. A run killed outright leaves them until the next run with
people, or `docker exec sim-society-mc rcon-cli simkit clear`; labels a server restart finds are removed
as their chunk loads.

A period is held in a room when the scenario says so (`"room": "canteen"` on a timetable period); the
compass and the title use it. To change the kit, edit `infra/minecraft/plugin` (Java 21, Maven, both from
`mise install`); `pnpm mc:up` rebuilds the jar when its sources are newer.
