# Watching a run

## After the run: the replay

Every `pnpm sim run` ends by writing `view.html` into the run's folder and printing its address;
`pnpm sim view <run-id>` (or `last`) writes it again for any run. Open it in a browser, no server
needed. It shows:

- a top-down map of the agents over time, with a slider and a play button (1×, 4×, 10×), what each
  one just said beside it, and the grove or zones as dashed boxes. The map frames where the agents
  are: the run is cut into frames by where they stood (a village, then a far line of test pads, are
  two frames, eased between; *frame: the whole run* shows everything at once), with the outer 5% of
  a crowd left at the frame's edge. *Follow* picks one agent (or click its dot, or a line in the log).
  Past 16 agents the map shows agents on one spot as one dot with their count, an orange ring where
  someone just spoke, and names, trails and talk for the followed agent only; hover a dot for names;
- what happened, in order: talk, whispers, notes, actions with their results (failures in red),
  thoughts, world events, and what agents keep (`docs/memory.md`): insights from the memory stream's
  reflections, skills saved, waiting for their test, kept, refused and used, and each life's start and
  save; tick the kinds to show, click a line to jump the map there;
- what each agent keeps, with lives, a memory stream or skills: one row per agent (its life and age,
  whether the run was saved to it, its skills kept, waiting and refused, uses, insights); click a row,
  or follow an agent, for its life, every skill with its steps, verdict and grade (those its life
  brought from earlier runs included), and its insights in order;
- who was near whom: the beacons' contact network (line width = contact records), or the judge's
  co-presence for a run without beacons; past 16 agents names show on hover (which also lights that
  agent's links) and for the followed agent;
- the judge's numbers;
- how the population developed (below).

Everything comes from the run's own files (`events.jsonl`, `manifest.json`, `judge.json`,
`beacons.csv`), so a replay of an old run shows what it logged then.

## How a population developed

The replay's section *How the population developed* cuts the run into windows: its days when it has
nights, else about 20 equal spans of a round length (5 s, 30 s, 1 min…). For each window it draws one
small chart per measure, with dashed lines where phases start; hover for values, or open the table
under them:

- activity: agents acting, steps, failed actions;
- conversation and contact: messages, whispers, speakers, pairs who talked (a whisper, or a say the
  other heard; without hearing by distance a say reaches everyone), pairs who were near (within 5
  blocks, the judge's radius for co-presence);
- money, with an economy: the total and its Gini, earned, paid, bought;
- items held: the total and its Gini;
- knowledge: tests laid, their mean score (the judge's `scoreTest`) and exact ones; in a diffusion
  run, how many the rule had reached;
- each numeric probe's mean (mood and the rest), refusals by rule.

Under them, one per-agent measure (money, items, test score, reached, a probe, steps…) as a line per
agent, coloured up to 8 agents; with more, every agent in grey, their mean, and one agent you pick.
*Show* averages agents by group instead: their role (an institution) or a population trait. Last,
the two networks of a window (who talked, who was near), with a slider over the windows.

This is analysis (`src/analysis/development.ts`), not the judge: no experiment reports these numbers
until a judge version takes them in. `analysis.json` keeps the population-level part as
`development`.

## Every run at once: the dashboard

`pnpm sim runs` writes `index.html` in the runs folder (`~/.cache/sim-society/runs/`) and prints
its address. One row per run, newest first, with its headline numbers; click a column to sort,
type in the box to filter, tick "hide e2e tests" to see only scenario runs. A run's id opens its
replay.

Its *Series* panel sets runs side by side: tick them in the ✓ column, or pick a scenario (or, once
runs have lives, a lives id) in the filters. It draws a measure at the end of each run, oldest first,
for the population or for one agent by name, and each run's curve over its own time (by day when every
run has days, else by share of the run). `pnpm sim runs <scenario | lives id | run id>...` writes the
page and prints its address with those runs already chosen.

## During the run: a spectator

The server is vanilla Minecraft 1.21.1 on `127.0.0.1:25565`, offline mode, so a Minecraft Java
Edition client on this machine can join it (Multiplayer → Direct Connection → `localhost`).
You can join at any time: placement moves only the agents (they carry a tag), never you. Make
yourself invisible to them:

    docker exec sim-society-mc rcon-cli "gamemode spectator <your name>"

In spectator mode you fly through walls and can watch any agent; to see through an agent's eyes:

    docker exec sim-society-mc rcon-cli "spectate <agent> <your name>"
Agents do not see a spectator: it is left out of the players they observe and of the *Seen* line.

## Joining a run as a player

A person can live in a run instead of watching it: they are placed with the agents, the agents see
and hear them, and the log records them like an agent, marked `human: true`, so the judge grades
them too. Put their Minecraft name in the scenario:

    "humans": ["YourName"]

Then:

1. Open Minecraft Java Edition **1.21.1** on this machine (the server is offline mode on
   localhost, so any name works and no other machine can join).
2. Start the run (`pnpm sim run <scenario.json>`). It prints
   `waiting for YourName to join localhost:25565` and waits up to `humanJoinSeconds` (300 s).
3. Multiplayer → Direct Connection → `localhost` → Join Server, with the name in the scenario.
4. The run moves you to the agents, clears your inventory and puts you in survival. From there,
   play: talk in chat (`T`), whisper to an agent with `/msg <agent> <text>`, pick things up.

What is recorded about you: where you are and look every 2 s (while an agent can see you), what
you say and whisper to agents, what you pick up, your health, food and inventory. Not recorded:
whispers to another person, or items you give by dropping them. Not with `--world` (a staged
snapshot places agents only) or `--setting text`.

Under an economy or an institution, you have a balance, pay and buy, hold a role and are held to the
speech rules, zones and timetable as the agents are: docs/playing-the-features.md.

To get commands in game (`/gamemode`, `/tp`), make yourself an operator once:

    docker exec sim-society-mc rcon-cli "op YourName"

**Not built: a 3D view in the browser.** prismarine-viewer (MIT) supports 1.21.1, but its
viewer needs the native `canvas` package even in browser mode, and its install is about 900 MB
(textures for every Minecraft version). Not worth it while a client can spectate.

## Recording

The log already records every interaction: what each agent saw, said, thought and did, with
times. Video is a later step. The simplest route is a spectator client and a screen recorder
(OBS): no code. An automatic one would be a camera bot rendering frames headless
(prismarine-viewer's headless mode plus `node-canvas-webgl` and ffmpeg: native builds and a GPU
context), worth it only once recordings are needed for every run.
