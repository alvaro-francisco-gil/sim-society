# Playing the features yourself

A person in a run (`"humans": ["YourName"]`, docs/watching.md) lives under the same bank and rules
as the agents: a balance, pay and the shop (docs/economy.md), a role, speech rules, closed zones and
the timetable (docs/institutions.md). It is the same engine code the agents go through, not a copy in
a server plugin: what you do in your client becomes the action an agent would send, and is checked,
refused and logged the same way (`src/sim/people.ts`). On this PC only for now; friends come with
step 2 of `docs/plans/ongoing/people-play-the-features.md`.

## Try it

`scenarios/play-features.json`: Tomas (teacher), Ana (student) and you, POWERVARO, a student.
Everyone starts with 10 coins. The day repeats a lecture (2.5 min: only the hall is open, only the
teacher speaks to everyone, students may only whisper and walk) and a market (2.5 min: only the yard
is open, anyone speaks, 2 coins of wage each). 15 minutes in all. To play under another name, change
`humans` and `assigned` in the file.

1. `pnpm mc:up` (the research server), and in a second terminal `pnpm model:serve` for agents that
   think (wait for it to say it is ready). Without a model: `--backend scripted` below, and the agents
   only wait.
2. `pnpm sim run scenarios/play-features.json --backend openai`. It prints
   `waiting for POWERVARO to join localhost:25565` and waits 5 minutes.
3. Prism Launcher → your 1.21.1 instance → Launch → Multiplayer → Direct Connection → `localhost`
   → Join Server.
4. The run moves you to the agents. Press `T` to chat.

## Live on the campus

`scenarios/campus-life.json`: Tomas (the teacher) and eight students live three days on the university
campus (docs/buildings.md, "Rooms as places"; the file `campus.schem` must be in `SIM_HOME/schematics`).
A day is five minutes: class in classroom 1 (75 s, only the teacher speaks to everyone; 3 coins of wage),
lunch in the canteen (45 s), the assembly in the hall (60 s, the teacher speaks), study in the library
above it (60 s, whispers only) and free time (60 s, every room open). Then night falls and everyone is moved into their dorm. You join
as a student, with dorm 5 as your home. About 17 minutes in all, building included.

Step by step, from a terminal (each command is one line; press Enter after it):

1. Go to the repo: `cd ~/githubs/sim-society`
2. Start the research server: `pnpm mc:up` (it says when it is up; leave it running).
3. For agents that think, open a second terminal and run `pnpm model:serve`; wait until it says it is
   ready. Without it, use `--backend scripted` in the next step: the agents then only walk to each period's
   room, greet and wait.
4. Back in the first terminal, start the run with you in it:

   `pnpm mc:restore base` first, for the saved untouched world (a campus run leaves some water and sand
   behind), then:

   `pnpm sim run scenarios/campus-life.json --backend openai --set 'humans=["POWERVARO"]' --set days.homes.POWERVARO=dorm-5`

   No `--world` here: a run with people refuses one ("a staged snapshot places only agents", 2026-12-19).
   The two `--set` add you to this run only; the file stays without you, so it also runs with no one
   joining. It prints `waiting for POWERVARO to join localhost:25565` and waits 5 minutes.
5. Prism Launcher → your 1.21.1 instance → Launch → Multiplayer → Direct Connection → `localhost` → Join
   Server.
6. The campus goes up around you (about 10 seconds) and you are moved into dorm 5. The World tells you each
   period in chat; type `!help` for what you can do, `!money` for your coins.
7. When it ends (or press `Ctrl+C` in the terminal to stop it early) the campus is taken down. Then
   `pnpm mc:down` stops the server. The replay: `pnpm sim view last`.

Closed rooms push you back as they do agents, and your dorm stays yours at night even when the dorms are
closed. Doors are left out of the build, so every doorway is an opening.

## What you can do

| Type in chat | What happens |
|---|---|
| `!help` | the commands, as buttons: click one and it is typed for you; press Enter |
| `!money` | your balance (it is also always on the bar above your hotbar, with your role and the period) |
| `!shop` | what the World sells, as buttons |
| `!buy hint` | buys it; what you bought is told to you in chat |
| `!pay Tomas 3` | pays 3 coins, if Tomas is within the scenario's radius (6 blocks) |
| `!role` | your role and what it may do now |
| `!role teacher` | your answer, when the scenario lets people choose a role (60 s, buttons offered) |
| anything else | public chat, heard by the agents if the rules allow it |
| `/msg Ana hello` | a whisper to Ana, if the rules allow it |

Agents never hear a line that starts with `!`.

## The rules, as they hold for you

- **Speech.** When the rules refuse what you say (a student speaking in public during the lecture), no
  agent hears it, you are told why (`[World] Not heard: ...`), and it is logged as a refusal. Other
  people still see it in their chat: vanilla Minecraft cannot hold a message back.
- **Zones.** Each zone's edge is fenced while you play: an oak fence post on every other block, so
  you and the agents walk through the gaps, and a wool post two blocks high at each corner in the
  zone's colour (hall red, yard lime; the order is the scenario's). `!help` repeats it with the periods
  each zone is open in, so you know when its fence means closed: `hall (red corners, open in lecture),
  yard (lime corners, open in market)` (Álvaro, 2026-12-09). A zone with a
  building has no fence: its walls are its edge. Walk into a closed zone and you are moved back to
  where you stood a second before. If you were inside when it closed, you may stay, as an agent may.
  The fences come down when the run ends; they are put up and taken down with the buildings' code
  (`zoneFence`, docs/buildings.md), so a run killed outright is cleaned up by `pnpm sim unbuild <run>`.
- **What your role may do.** Pay, buy, speak and whisper are checked as an agent's. In a period where
  your role may neither mine nor place (the lecture), you are in adventure mode: you cannot break or
  place blocks. Walking and crafting are not restricted.
- **Money.** You earn as an agent does (a wage, a test), are told when you earn or are paid, and agents
  can pay you.

## What is logged

Everything a person in a run does, as docs/watching.md says, plus pay, buy, and every refusal, all
marked `human: true`; `economy.json` and `institution.json` include you. Play runs are not research
data (AGENTS.md: no data about real people).
