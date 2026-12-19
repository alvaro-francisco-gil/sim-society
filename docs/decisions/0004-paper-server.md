# 0004 — The research server runs Paper, with our plugin for people

**Summary:** The research server is Paper 1.21.1 (build pinned), not vanilla, so our plugin can give people in a run a kit of items and menus; agents see the same world.
**Binds:** infra/minecraft/compose.yml
**Date:** 2026-12-19 · **Decided by:** Álvaro ("i may prefer to go b directly if its easier for humans",
2026-12-19), amending 0002's "vanilla"

**Context.** After his first campus run Álvaro found typing `!` commands in chat too hard for a person among
agents: "we should take inspiration from the popular minecraft servers ... a specialized tool that i can use".
Popular servers give players menus, items, a sidebar and boss bars through server plugins. Vanilla has no
plugins; a data pack could give items but no chest menus or per-player sidebars.

**Decision.** `infra/minecraft/compose.yml` runs `TYPE: PAPER`, Minecraft 1.21.1, Paper build 133 (the last
of 1.21.1, `MINECRAFT_PAPER_BUILD` to change it), still offline mode on 127.0.0.1. Our own plugin
(`infra/minecraft/plugin/`) acts only on the players the run names as people; the engine tells it who they
are and what to show over RCON, and every click becomes the same `!` command a person can type, handled by
`src/sim/people.ts`, so rules, refusals and logs have one code path (docs/playing-the-features.md).

**Why Paper.** It loads plugins and keeps vanilla's world generation, so the same seed gives the same
terrain and Mineflayer bodies join as before. Its patches to vanilla (performance, a few exploit fixes)
touch nothing the agents do: walking, chat, `tp`, `data get`, `fill` and `setblock` behave the same.
Spigot was the other choice; Paper is its faster fork and the one the play world already runs.

**What changed for the agents.** Nothing in the code they run. Paper keeps the nether and the end in their
own folders (`world_nether`, `world_the_end`); snapshots copy `world` only, as before, and the nether is off.
No recorded run existed on the vanilla server, so no number is compared across the change.
