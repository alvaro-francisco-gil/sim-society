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

## During the run: a spectator

The server is vanilla Minecraft 1.21.1 on `127.0.0.1:25565`, offline mode, so a Minecraft Java
Edition client on this machine can join it (Multiplayer → Direct Connection → `localhost`).
You can join at any time: placement moves only the agents (they carry a tag), never you. Make
yourself invisible to them:

    docker exec sim-society-mc rcon-cli "gamemode spectator <your name>"

In spectator mode you fly through walls and can watch any agent; to see through an agent's eyes:

    docker exec sim-society-mc rcon-cli "spectate <agent> <your name>"
Agents do not see a spectator: it is left out of the players they observe and of the *Seen* line.

**Not built: a 3D view in the browser.** prismarine-viewer (MIT) supports 1.21.1, but its
viewer needs the native `canvas` package even in browser mode, and its install is about 900 MB
(textures for every Minecraft version). Not worth it while a client can spectate.

## Recording

The log already records every interaction: what each agent saw, said, thought and did, with
times. Video is a later step. The simplest route is a spectator client and a screen recorder
(OBS): no code. An automatic one would be a camera bot rendering frames headless
(prismarine-viewer's headless mode plus `node-canvas-webgl` and ffmpeg: native builds and a GPU
context), worth it only once recordings are needed for every run.
