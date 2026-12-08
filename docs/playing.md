# Playing with friends: the play world

A lasting Minecraft world on this PC for Álvaro and his friends, apart from the research server:
it checks real Minecraft accounts, lets in only the names on its allow-list, and is reached from
anywhere through a playit.gg address. No agents live in it yet. Playing the research's features with agents works on the research server
(docs/playing-the-features.md); bringing it here is step 2 of `docs/plans/ongoing/people-play-the-features.md`.

| | Research server (`pnpm mc:up`) | Play world (`pnpm play:up`) |
|---|---|---|
| Who joins | Agents, and you on this PC | You and the names in `PLAY_PLAYERS` |
| Accounts | Not checked (offline mode) | Checked: each player owns Minecraft Java |
| Reachable from | This PC only | Anywhere, through playit.gg |
| World | Reset and restored per run, in `SIM_HOME` (a cache) | Kept, in `PLAY_HOME` |
| Port on this PC | 25565 | 25566 |

## Once, on this PC

1. In `.env`, set `PLAY_PLAYERS` to the Minecraft names allowed in (yours and your friends',
   comma-separated, as shown in their launcher) and `PLAY_OPS` to your own name. Each must be
   a real Minecraft Java account: the server looks every name up and will not start on one it
   cannot find.
2. Make a free account at [playit.gg](https://playit.gg), add an agent of type Docker and copy
   its secret key into `.env` as `PLAYIT_SECRET_KEY`.
3. `pnpm play:up`. On playit.gg, add a tunnel: type *Minecraft Java*, local address
   `127.0.0.1`, local port `25566`. playit.gg shows its public address (like `name.playit.gg`):
   that is what your friends type.

## Each game night

    pnpm play:up       # starts the world and the tunnel; first start downloads the server
    pnpm play:status   # who is on
    pnpm play:down     # stops both; the world is kept

The world is there only while this PC is on and `play:up` has run.

## Your friends, once

1. Own Minecraft Java Edition (minecraft.net). Each player needs their own copy, because the
   server checks every account.
2. In the launcher, Installations → New installation → version **1.21.1**, and play with it.
3. Multiplayer → Add Server → the playit.gg address → Done → join.

Nothing else to install. A name not on the list sees "You are not whitelisted on this server".

## Adding or removing a player

Edit `PLAY_PLAYERS` in `.env` and run `pnpm play:down && pnpm play:up`: the allow-list follows
`.env` on every start. The same goes for `PLAY_OPS`.

## Playing yourself on this PC

Multiplayer → Direct Connection → `localhost:25566`, no tunnel needed.
