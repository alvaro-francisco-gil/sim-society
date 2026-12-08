# Watching a run

## After the run: the replay

Every `pnpm sim run` ends by writing `view.html` into the run's folder and printing its address;
`pnpm sim view <run-id>` (or `last`) writes it again for any run. Open it in a browser, no server
needed. It shows:

- a top-down map of the agents over time, with a slider and a play button (1×, 4×, 10×), what each
  one just said beside it, and the grove or zones as dashed boxes;
- what happened, in order: talk, whispers, notes, actions with their results (failures in red),
  thoughts, world events; tick the kinds to show, click a line to jump the map there;
- who was near whom: the beacons' contact network (line width = contact records), or the judge's
  co-presence for a run without beacons;
- the judge's numbers.

Everything comes from the run's own files (`events.jsonl`, `manifest.json`, `judge.json`,
`beacons.csv`), so a replay of an old run shows what it logged then.

## Every run at once: the dashboard

`pnpm sim runs` writes `index.html` in the runs folder (`~/.cache/sim-society/runs/`) and prints
its address. One row per run, newest first, with its headline numbers; click a column to sort,
type in the box to filter, tick "hide e2e tests" to see only scenario runs. A run's id opens its
replay.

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
