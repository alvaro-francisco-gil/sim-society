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
**Solved 2026-12-24:** the Switch (away from home, Bedrock 26.71) joined a run through the world's own friend bot
(Schoolyard6031, "Another Geyser server"); Geyser logged "Relayed bedrock client PowerVaro … to target server". What
changed: Geyser advertises the UDP address of a playit.gg "Minecraft Bedrock" tunnel to local 19132
(`SIM_GATEWAY_ADVERTISE`, written by `src/world/minecraft/gateway.ts`). Earlier joins looped on "connecting"
because Geyser advertised the house's addresses, which the router does not forward. The detour on the way, kept
only so nobody repeats it: consoles on 26.70 refuse plain-HTTP signaling servers (GeyserMC/Geyser#6973, closed
2026-12-23), but MCXboxBroadcast relays offers over Xbox signaling, so the friend route needs no HTTPS; BedrockConnect's
public BCMain bots are gone (Pugmatt/BedrockConnect#670); `mc.alvaro.md`, its Let's Encrypt certificate and its
`_acme-challenge.mc` TXT record at Netim are unused and can go. The gateway starts its playit tunnel itself (since
2026-12-24). Same-LAN Switch joins (UDP 7551) work only with an unmerged Cloudburst patch (GeyserMC/Geyser#6853). A run stopped with a signal while
waiting for a person left the gateway up and the allow-list on (twice, closed by hand); a signal now closes them
(`src/sim/on-stop.ts`). Also learnt on 2026-12-24 (fixed): a role's skin swaps its holder's UUID, which the
allow-list refused until the kit admitted it (#127); Paper's anti-fly check kicked the Switch, so the server allows
flight (#128). Built, untested on a console: a Bedrock pack that moves the sidebar top-right and keeps N chat messages top-left (Álvaro, 2026-12-24); check it at the next join. Next: try several Switches at once (docs/playing-the-features.md, "Several Switches").

## Logging people

Their events are logged as now (`human: true`), but play sessions are never research data unless
the people agree and Álvaro decides (AGENTS.md: no data about real people).
