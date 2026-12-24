# People play the features: the economy, institutions and the rest, for humans too

**Priority:** high (Álvaro's next step after the play world, 2026-12-08)
**Gate:** none
**Next:** step 2's Switch part is built and waits for Álvaro's try from the Switch; then Java friends through the tunnel

**Goal.** What we design for agents is playable by people with an ordinary Minecraft client:
a person has a balance, pays, buys, holds a role, is bound by a zone or a timetable, exactly as
an agent is. Álvaro: "i want the tools that i design for agents to be playable for normal users too."
Approved 2026-12-08 ("go", all picks below), with: "design in mind so in the future we could be able
also to interact with agents real time ideally".

## Design: one implementation, two kinds of player

People reach the same engine code, not a server plugin copy of it. A person in a run (`humans`) is
one more holder in the run's `Bank` and one more player under its `InstitutionRules`. What they do in
their own client is turned into the same `Action` an agent sends (`pay`, `buy`, `say`, `whisper`, a
`go_to` into a zone) and goes through the same checks, logs and refusals, marked `human: true`.

Built so live play grows from it: the person side is an action source beside the agents' loops,
reading the world as it happens (chat, positions), never a replay or a batch. A long-lived host,
voice or a web front end later feed the same actions in.

## Step 1: people in a run on this PC (decided and built 2026-12-08; how to play: docs/playing-the-features.md)

1. **Acting: chat commands.** `!pay Ana 3`, `!buy hint`, `!shop`, `!money`, `!role`, `!help`;
   `!shop` and `!help` print click-to-fill buttons. Agents never hear a line starting with `!`.
   (`/trigger` was dropped: it cannot name a payee.)
2. **Money shown privately.** Your own balance on the action bar, refreshed; a chat line when you
   earn or are paid. As an agent, you see only your own.
3. **Speech rules.** Vanilla cannot stop a message, so a refused one is not passed to any agent, the
   person is told what an agent is told, and the refusal is logged. Other people still see it.
4. **Zones.** Position read by server command each second; stepping into a closed zone teleports you
   back to your last spot outside, with the reason, logged as a zone refusal. Inside (or within 3 blocks) at
   closing: free to stay and walk out. Never pinned: pushed back 3 times in 10 s, moved to the period's room
   (`zone_pinned` in the log; `src/sim/zone-guard.ts`).
5. **Actions by role.** pay, buy, say, whisper checked exactly. A period whose role list has neither
   `collect` nor any place action puts the person in adventure mode; else survival. Walking and
   crafting are not restricted.
6. **Roles.** `assigned` may name people; `chosen` is asked in chat with clickable options, 60 s,
   then the default. People have no population traits.
7. **No notebook for people:** what they buy is told in chat, as to an agent without one.
8. **A session is a normal budgeted run**, logged like any run. The long-lived host waits for step 2.
9. **`scenarios/play-features.json`:** Tomas (teacher), Ana (student) and POWERVARO (student);
   10 coins each, pay within 6 blocks, a shop; a repeating lecture (hall, hierarchical) and market
   (yard, flat, a wage). A plumbing check, not an experiment.

Found building it: zones are invisible to a person, so the engine fences their edges while people play
(docs/playing-the-features.md, Zones).

## Step 2: friends (decided 2026-12-08, built after step 1 is tried)

Agents need offline mode, which the play world refuses. A Velocity proxy in online mode checks
every friend's account; the playit.gg tunnel points at it; the research server stays bound to
localhost behind it, and while a game is open the engine sets its allow-list to the scenario's
agents and people. Default skins (offline UUIDs). This rewrites the hard stop "the research server
stays on localhost" to "reached only through the account-checking proxy, during a game": Álvaro's
word on it is given with this plan's approval; AGENTS.md changes in step 2's PR.

**Built first, 2026-12-20: Álvaro's Switch at home** (his picks: the Switch before friends, the play world's
Xbox account shared, the village to test). The proxy carries Geyser, Floodgate and ViaVersion (the research
server stays untouched), and the run itself opens it: a person named with Floodgate's `.` prefix brings the
gateway up and the allow-list on for the run's names, and both go when the run ends. Its Java port is on
localhost only. Left for friends: the tunnel pointed at the gateway, and an allow-list check at the gateway
so a Java account named like an agent cannot take its place.

**First tries from the Switch, 2026-12-20/21: no join yet.** The gateway, the allow-list and the broadcaster
work (the world's own Xbox account, separate from Álvaro's PowerVaro, is a friend and shows as joinable, 1/100).
The Switch (Bedrock 1.26.71, NetherNet) fails with "Door", InitialConnection-115:
- On a network other than the PC's (the `varoxd` hotspot, 10.42.1.x) the first try reached the PC: the
  broadcaster logged "Relayed bedrock client PowerVaro", then the WebRTC connection failed. Later tries on
  `varoxd` never reached the broadcaster.
- On the PC's own LAN (`MiFibra-E8C2`, 192.168.1.x) the Switch stays on "Conectando" and nothing reaches the
  broadcaster, even after restarting Minecraft. Suspect: a same-LAN client tries NetherNet LAN discovery
  (UDP 7551), which Geyser does not serve yet (GeyserMC/Geyser#6853); the firewall would also drop it.
- The firewall logged no blocked unicast packet from the Switch during any try.
Found upstream the next day (2026-12-21): consoles on Bedrock 26.70 fail the same way against self-hosted Geyser,
with our exact setup (Geyser built-in HTTP signaling, MCXboxBroadcast build 167): a PS5 gets "Door",
InitialConnection-115 through MCXboxBroadcast and BedrockTogether alike, and its packet capture shows a parallel TLS
ClientHello that plain-HTTP signaling refuses (GeyserMC/Geyser#6973). Settled 2026-12-23: a Geyser maintainer closed
#6973 with "Mojang has updated the console versions of the game to block connections to HTTP (unsecure) signaling
servers"; consoles need HTTPS signaling with a trusted certificate (geysermc.org/wiki/geyser/nethernet-https). No
Geyser or MCXboxBroadcast build will undo that. Proven route for a Switch on 26.70 (Pugmatt/BedrockConnect#746,
2026-12-15, two reports): add the public BedrockConnect bot (BCMain) as a friend, join its world, type the server's
hostname and HTTPS port; the server is Geyser with HTTPS signaling and a public certificate for that hostname. For us
that needs a hostname pointing at the house's public IP, TCP 19132 (signaling) and UDP 19132 forwarded on the
Livebox 6 (Álvaro's logins), and a Let's Encrypt certificate. Servers already on HTTPS also broke with Door/83 and
no UDP from the console (GeyserMC/Geyser#6988, closed as not Geyser's), so it is likely, not sure. But the public
BCMain bots are gone: removed in May 2026, "not coming back until further notice" (Pugmatt/BedrockConnect#670); the
#746 reports used their own bot (MCXboxBroadcast Standalone) or a community instance (README table, e.g. HasanBC1).
Tried 2026-12-24: requests to BCMain/1/2/3 were never accepted. A playit.gg "Minecraft Bedrock" tunnel gives HTTPS
signaling with a valid `*.tun.ply.gg` certificate on port 19132 in front of Geyser's plain HTTP, with no port
forwarding (checked from the PC: `/v1/join` answers 200); `mc.alvaro.md` and its Let's Encrypt certificate are
unused, and its `_acme-challenge.mc` TXT record at Netim can go. MCXboxBroadcast
relays offers over Xbox signaling itself, so its friends route is not the one Mojang closed; why it fails is
unknown. Same-LAN Switch joins (UDP 7551) work only with an unmerged Cloudburst patch (GeyserMC/Geyser#6853). A run stopped with a signal while
waiting for a person left the gateway up and the allow-list on (closed by hand); the run must close them on
SIGINT too.

## Logging people

Their events are logged as now (`human: true`), but play sessions are never research data unless
the people agree and Álvaro decides (AGENTS.md: no data about real people).
