# People play the features: the economy, institutions and the rest, for humans too

**Priority:** high (Álvaro's next step after the play world, 2026-12-08)
**Gate:** none

**Goal.** What we design for agents is playable by people with an ordinary Minecraft client:
a person has a balance, pays, buys, holds a role, is bound by a zone or a timetable, exactly as
an agent is. Álvaro: "i want the tools that i design for agents to be playable for normal users too."

## Why it is not so today

The features live in the engine (`src/sim/economy.ts`, `institution.ts`, …), not in the server, so
they behave the same in Minecraft and the text twin and are logged per run. People in a run
(`humans`, `src/sim/humans.ts`) are observed, but no feature gives them a balance, a role or a
way to act on one; and the engine runs only during a run, while a play world lasts.

## Direction (to decide before `ready/`)

1. **One implementation, two kinds of player.** People reach the same engine code, not a server
   plugin copy of it. The engine runs as a long-lived host beside the play world, reads people's
   commands and applies the scenario's rules to them as to agents.
2. **How a person acts.** Vanilla `/trigger` objectives (any player may use them, the engine reads
   them over RCON), or chat commands (`!pay Ana 3`), with the balance on the sidebar scoreboard.
   Zones and timetables enforced by teleport and adventure mode.
3. **Agents in the play world.** They need offline mode, which the play world refuses: a Velocity
   proxy in online mode for people in front of an offline backend that only this PC reaches.
4. **Logging people.** Their events are logged as now (`human: true`), but play sessions are
   never research data unless the people agree and Álvaro decides (AGENTS.md: no data about real
   people).
