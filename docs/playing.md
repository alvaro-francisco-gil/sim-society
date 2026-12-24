# Playing with friends: the play world

A lasting Minecraft world on this PC for Álvaro and his friends, apart from the research server:
it checks real Minecraft accounts, lets in only the names on its allow-list, and is reached from
anywhere through a playit.gg address. Java players join from a computer; Bedrock players (a
Nintendo Switch, a phone) join the same world through Geyser. No agents live in it yet. Playing the research's features with agents works on the research server
(docs/playing-the-features.md); bringing it here is step 2 of `docs/plans/ongoing/people-play-the-features.md`.

| | Research server (`pnpm mc:up`) | Play world (`pnpm play:up`) |
|---|---|---|
| Who joins | Agents, and you on this PC | You and the names in `PLAY_PLAYERS` |
| Accounts | Not checked (offline mode) | Checked: each player owns Minecraft Java |
| Reachable from | This PC only | Anywhere, through playit.gg |
| World | Reset and restored per run, in `SIM_HOME` (a cache) | Kept, in `PLAY_HOME` |
| Port on this PC | 25565 | 25566 (Java), 19132 UDP (Bedrock, open to the home network) |
| Server | Vanilla | Paper, with Geyser, Floodgate, ViaVersion and MCXboxBroadcast; showcases add ViaBackwards and WorldEdit |

## Once, on this PC

1. In `.env`, set `PLAY_PLAYERS` to the Minecraft names allowed in (yours and your friends',
   comma-separated, as shown in their launcher) and `PLAY_OPS` to your own name. Each must be
   a real Minecraft Java account: the server looks every name up and will not start on one it
   cannot find.
2. Make a free account at [playit.gg](https://playit.gg) and verify its email (until then the
   tunnel accepts no players), add an agent of type Docker and copy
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

## From a Nintendo Switch (or any Bedrock device)

A console has no "Add Server" button, and a Switch on Bedrock 26.60 or later no longer finds
Geyser servers under LAN Games (GeyserMC/Geyser#6853). So the world shows up as a friend
instead: MCXboxBroadcast signs in to a Microsoft account of its own and appears in the Switch's
Friends tab, joinable.

Once, on this PC:

1. A spare Microsoft account for the world (a new free one at outlook.com is best: it will show
   as "online, playing Minecraft" to its friends).
2. In `.env`, set `PLAY_BEDROCK_PLAYERS` to the Bedrock players' Floodgate ids, comma-separated;
   `play:up` adds them to the allow-list on every start. A gamertag works only once Geyser's
   global cache knows it (a first join on any Geyser server), so use the id: `00000000-0000-0000-`
   then the Xbox account's XUID in hex, split 4 + 12 digits (the XUID shows in this server's log
   when the player is turned away, and in MCXboxBroadcast's sign-in line for its own account).
3. Let the home network reach Geyser's port. homelab's `workstation.yml` holds the rule
   (`minecraft-bedrock`); until it is applied:
   `sudo ufw allow proto udp from 192.168.1.0/24 to any port 19132 comment minecraft-bedrock`.
4. `pnpm play:up`. The first time, it prints a sign-in code: open microsoft.com/link, enter it
   and sign in with the spare account. The sign-in is kept in the world's folder.

Once, on the Switch: the player must be signed in to a Microsoft account in Minecraft. From
Minecraft → Play → Friends → Add Friend, add the world's gamertag (or accept its invite).
Then each time: Play → Friends → the world, under Joinable Friends. Bedrock players appear in
the game with a `.` before their name.

The same account and port also take a Switch into a run with the agents, through the research server's
gateway (docs/playing-the-features.md, "From a Nintendo Switch"), so the play world and such a run are never up
at once.

Joining a friend's world likely needs Nintendo Switch Online on the Switch, even on the same
Wi-Fi, because the join goes through Xbox's online services; LAN Games, which would not, does
not work yet. From outside the house it also depends on the Switch reaching this PC through
its router (NetherNet tries this on its own). Neither tried yet.

## Showcases: walking through downloaded builds

`pnpm play:up <name>` opens a showcase instead of the survival world: creative, peaceful, in its
own folder, at 1.21.4 (ViaBackwards lets 1.21.1 clients in), with WorldEdit. `pnpm play:up` with
no name goes back to the survival world, which never runs at 1.21.4 (a world cannot go back).

- A downloaded world save: put its folder in `PLAY_HOME/worlds/<name>/` (the folder holding
  `level.dat`); the first `play:up <name>` copies it in.
- No save: a flat world, to paste schematics into. Schematics go in `PLAY_HOME/schematics/`; from
  the server console (`docker exec sim-society-play rcon-cli "<command>"`):
  `/world <name>`, `/schem load <file name> <format>` (`sponge` for `.schem`, `mcedit` for an old
  `.schematic`), `/paste -o`. `-o` pastes where the file says, so set that first (its `Offset`, or
  `WEOrigin` in an old file).

Downloads keep their creators' copyright: they stay in `PLAY_HOME`, never in this repo.



Edit `PLAY_PLAYERS` (or `PLAY_BEDROCK_PLAYERS`) in `.env` and run `pnpm play:down && pnpm play:up`: the allow-list follows
`.env` on every start. The same goes for `PLAY_OPS`.

## Playing yourself on this PC

Multiplayer → Direct Connection → `localhost:25566`, no tunnel needed.
