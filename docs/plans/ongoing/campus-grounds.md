# Campus grounds: gathering outside, and a library worth visiting

**Status:** ongoing (Álvaro, 2026-12-21: "gather only outside the buildings, and make study more useful"). Steps 4
and 5 added from Álvaro's play, 2026-12-21 ("there should be a revert option", "an overlay explaining how to craft...
in the blackboard of the class").
**Next:** steps 1–5 merged (PR #87); nightly refill and "nothing to gather near" as a wasted turn merged (PR #91).
Step 6 so far, text only: Qwen run 20261221-125750 (before the refill) reached 3, 6 and 2 quests, gathered 48 blocks and
had 494 collects refused for nothing near; Qwen run 20261221-135057 (with it) reached 2, 3 and 6 quests, gathered 120
blocks (none on a building), refilled 32 and 45 blocks on nights 1 and 2, finished 7 of 11 quests with a gathered piece,
and had 174 refused (11% of turns wasted, against 23%). The wood (32 logs) is still cut bare within each day, and 58 of
73 shelf reads taught nothing. To do: the Qwen Minecraft run.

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
