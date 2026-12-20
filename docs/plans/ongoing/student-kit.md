# Student kit: playing among agents without typing

**Priority:** high (Álvaro, 2026-12-19)
**Gate:** none
**Next:** Álvaro tries the kit on the campus (docs/playing-the-features.md); then retire this plan

**Goal.** A person in a run acts through items and menus, as on popular servers, not by typing `!` commands
in chat. Álvaro, 2026-12-19, after his first campus run: "for human players it should be way easier. the chat
panel is not good enough ... a specialized tool that i can use and then do things. we should design some
objects for it". His picks the same day: a Paper server with our own plugin ("b directly if its easier for
humans"), all five pieces below, built as the campus was.

**For agents nothing important changes**, and step 1 shows it: the same Minecraft 1.21.1, the same seed and
terrain, the same Mineflayer bodies; the plugin acts only on people (`humans`). What can differ: Paper's
fixes of vanilla quirks and its world folders (nether and end apart), which snapshots must follow. No
recorded run exists on the vanilla server, so nothing is compared across the change.

## Steps

1. **The research server on Paper.** `infra/minecraft/compose.yml` runs `TYPE: PAPER`, 1.21.1, still
   offline mode on 127.0.0.1. Snapshots, restore, reset and `pnpm test:e2e` work as before; a scripted and a
   Qwen campus day give the same kind of results as on vanilla (walks in, refusals, homes). A decision
   record (`docs/decisions/0004-...`) amends 0002's "vanilla".
2. **Our plugin** (`infra/minecraft/plugin/`, Java 21, built in CI, the jar mounted into the server): only
   for players the run names as people, told by the engine over RCON. It turns a menu click into the same
   action a typed `!` command gives today (`src/sim/people.ts`), so rules, refusals and logs are unchanged.
3. **The kit**, handed out when a person joins:
   - **A student book** in the hotbar: right-click opens a chest-style menu: *Pay* (the people near you,
     then an amount), *Shop*, *My role*, *Timetable*, *Where is…* (each named room).
   - **A compass** pointing to the current period's room (the dorm at night).
   - **A sidebar**: coins, period, the room you are in.
   - **A boss bar** counting down the period, and a title when a period starts ("Lunch: go to the canteen").
   - **Floating labels** (text displays) over each named room's door. Agents do not see them; they have the
     Place line.
4. **Docs.** `docs/playing-the-features.md` rewritten around the kit, for someone new to Minecraft
   servers; the `!` commands stay as a fallback.
