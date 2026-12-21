# Campus grounds: gathering outside, and a library worth visiting

**Status:** ongoing (Álvaro, 2026-12-21: "gather only outside the buildings, and make study more useful"). Steps 4
and 5 added from Álvaro's play, 2026-12-21 ("there should be a revert option", "an overlay explaining how to craft...
in the blackboard of the class").
**Next:** steps 1–5 merged (PR #87); nightly refill and "nothing to gather near" as a wasted turn merged (PR #91).
Step 6 so far, text only: Qwen run 20261221-125750 (before the refill) reached 3, 6 and 2 quests, gathered 48 blocks and
had 494 collects refused for nothing near; Qwen run 20261221-135057 (with it) reached 2, 3 and 6 quests, gathered 120
blocks (none on a building), refilled 32 and 45 blocks on nights 1 and 2, finished 7 of 11 quests with a gathered piece,
and had 174 refused (11% of turns wasted, against 23%). The wood (32 logs) is still cut bare within each day, and 58 of
73 shelf reads taught nothing. Qwen Minecraft run 20261221-151250 (after #93, every engine `give` had been refused by the kit's /give since #88):
everyone ate (27 items), each team finished quest 1 and stalled on quest 2, but agents gathered 3 blocks in three days:
the wood stood in a dip (ground y 55, the campus floor 63) and walks there ran out of time 15 to 70 blocks short; the
refill logged 164 cells "under someone" each night, when everyone was in a dorm. Steps 7–9 merged (Álvaro, 2026-12-21,
"go"): the three patches on pads at the campus floor north of the main building (the wood, 64 logs, at its nearest way
in), the refill asks whether a player is in a cell before setting it (a failed setblock under `execute` answers
nothing over RCON, as a player in the way does), and a smoke check before every Minecraft run with grounds (23 s: a
meal, a quest piece, a walk to each patch and one block from each). Its first runs caught two bugs in `collect`:
"cobblestone" broke nothing (the block is stone) and buried stone was the nearest target; both fixed, and a block broken in the grounds
now goes straight into the hand (Grounds.java), its drop no longer left lying. Qwen run 20261221-170102: every team
stalled on quest 2 holding planks and sticks by its table, as Mineflayer's craft clicked ahead of Paper's answers (at a
table it made nothing; in the hand it left the body's inventory out of step). Bodies now craft one settled click at a
time, every quest of campus-life was made live from its pieces' inputs, and the smoke check makes quest 2's wooden
pickaxe in a team room before a run starts (docs/institutions.md, "Crafting in Minecraft"). Next: the iteration below,
starting with a Qwen campus-life run in Minecraft.

While playing he could not break a block: students' actions have no `collect`/`place`, so people are put in adventure
mode (`PeopleRules.applyMode`) and agents cannot gather either. He chose gathering outside the buildings only. And study
at the library shelf (`ProjectRules.study`) only teaches something on quests 4–7; on 1–3 it repeats what the team
already knows, so most of the 31 reads in run 20261221-114811 were wasted turns.

## Steps

1. **Gathering in the grounds.** Students may `collect` (agents) and break blocks (people, survival mode) during the
   project and the free afternoon, but never inside a building: no block within a schematic building's footprint
   (walls, floors, furniture, roof) breaks, for agents (refused, with the reason) or people (cancelled by the plugin,
   with a short action-bar line). Placing stays off. Make sure the grounds hold what the quests use (trees for logs,
   stone, sand or sugar cane, an iron and coal outcrop): if the base world near the campus lacks them, add a small
   wood and a quarry beside the campus at staging, recorded like the campus build and undone by `mc:restore base`.
   The text twin gets the same: collect only outside buildings, from the grounds' resources.
2. **Two ways to finish a quest.** A team's missing piece can also be gathered and crafted, not only handed over by a
   teammate: the Project line says what is still missing and where in the grounds it is found.
3. **A library worth visiting.** The shelf holds, besides each quest's recipe:
   - **reading ahead:** the current quest's recipe and the next one's, so a team prepares before it is dealt;
   - **a field guide:** where in the grounds each material is found (the wood to the east, the quarry to the north…),
     which is the only place that says so; others learn it by being told or by walking;
   - quests 4–7 stay teacher-or-shelf only.
   A read that teaches nothing new is answered "nothing new in the books for your team" and counted as a wasted turn.
4. **Start the quest over.** A wasted craft (logs all turned into sticks) can block a team. Anyone on the team, person
   (My project > "Start this quest over") or agent (`restart_quest`), takes back what the team made from the quest's
   pieces and hands the dealt pieces out again as at the deal; logged as `project: "restart"`, at most once per quest
   per period so it is not a loop. Gathered materials are not touched.
5. **Seeing how to craft.** In each team's room a blackboard (a text display on a wall, people only) shows the team's
   quest, the next step and that step's crafting grid as a 3 by 3 picture in words; and once the team knows a recipe,
   the person's own Minecraft recipe book has it unlocked (`recipe give`), so a click fills the crafting grid. Agents
   keep their Project line, which already says the next step.
6. **The check (tests only):** unit tests; a scripted text run; a Qwen Minecraft run. Report: blocks gathered by agents
   and where (none inside a building), quests finished with a gathered piece, shelf reads that taught something vs
   nothing, field-guide reads followed by a walk to that material, quests per team against run 20261221-114811.
7. **Grounds within reach.** Each patch stands on a levelled pad at the campus floor's height, beside the main
   building, with a short path from a door, so an agent's walk and a person's are short and flat (no dips, water or
   cliffs on the way); the wood holds 64 logs, refilled each night as now. Placed and undone like the campus build.
8. **An honest refill count.** `onPlayer` counts only cells a player actually stands in; a test pins it.
9. **A smoke check before a long run.** A two-minute check in Minecraft that a bot is handed a meal and a quest piece
   and walks to each patch and collects one block; `pnpm sim run` of campus-life refuses to start (or a `pnpm smoke`
   that the run calls first) when it fails, naming what failed.

Then the iteration (Álvaro, 2026-12-21: "keep iterating this experiment until we understand how to make the best use
of the model tokens and also we make it easier for humans ... go to a richer world"): Qwen Minecraft runs, each read
with `pnpm sim arrivals` for tokens per useful action, wasted turns, quests and meals; each lesson becomes a step here or
in campus-people. Tests only: no experiment record.

