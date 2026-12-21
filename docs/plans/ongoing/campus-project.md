# Campus project: students who need each other

**Priority:** high (Álvaro, 2026-12-20)
**Gate:** none
**Next:** step 8 is built; makers crafting in the wrong room is what holds teams back (below)

**Goal.** On the campus, students talk to each other and to a person playing among them, because the work needs
it. Álvaro, 2026-12-20, playing a campus run: "it would be nice to force a bit the collaboration between
students like doing a project or something. right now i think any ai has talked to me cause there is no
incentive". In that run (20261220 ~19:50, a test) every student line went to Tomas, and none to POWERVARO: a
student's only goal was to learn from the teacher.

The method is the jigsaw classroom: each member of a team holds one piece, and the team succeeds only by putting
the pieces together. Álvaro's picks, 2026-12-20 ("go"): a jigsaw on the stone pickaxe, teams of three with him in
one, coins for the whole team, a project period, and his team and project shown in the kit.

## Steps

1. **Teams and pieces.** A scenario setting for teams: three teams of three in campus-life. A person named in
   `humans` takes a student's place in a team. Each member gets one piece of the stone pickaxe: the recipe (a
   note), the cobblestone (items), or the sticks (the know-how, or planks). No member can finish alone. Each
   agent is told its team, what it holds, and what the team still needs from whom, the person included ("your
   team: POWERVARO and Ana; POWERVARO holds the cobblestone").
2. **The project period.** Each day gets a 90 s `project` period, taken from free time so the day gets no longer.
   Each team works in its own room (classroom-2, -3, -4), and speech is open within the team.
3. **Done, and the reward.** A team is done when one member holds a stone pickaxe and shows it to Tomas (near him,
   or an action). Every member then gets the same coins (campus-life: 5), logged like any payment. The judge
   reads it from the log as it reads the rest; the judge itself does not change.
4. **The person's kit.** The right panel gets a `Team:` line. The book gets a "My project" page: what the team
   needs, who holds which piece, and what is done. Giving an item to a teammate is a book action, if the kit
   cannot do it yet.
5. **Readable labels.** Álvaro, 2026-12-20: the place names floating in the middle of the university "is not easy
   to read". Make the room labels and signs readable at a walking distance: bigger, facing the viewer,
   strong contrast, short text, no overlap where doorways sit close together.
6. **Check.** Unit tests. A scripted campus day in which all three teams finish. A Qwen campus day: how many
   teams finish, how many lines go between students rather than to Tomas, and lines to a stand-in person (a test
   bot in the person's place). Tests only: no record, no finding.
7. **Docs.** `docs/playing-the-features.md` (teams, the project page, giving items) and the docs describing
   institutions and the economy.

## Done

Steps 1–5 and 7 are built (`src/sim/project.ts`, docs/institutions.md "A team project"); step 6's unit tests and a
text-twin campus day with the scripted policy (all three teams finished) pass. Choices made while building:

- Teams are dealt from the students in order, people first; never a team of one (8 students: 3, 3, 2).
- The pieces move round each day, so a person holds the recipe (and makes the pickaxe) on day 2.
- The project replaces free time (90 s), right after class; its speech is flat, so anyone may talk.
- Done any time of day: a member holding the pickaxe within 6 blocks of Tomas. Tomas waits in classroom 1.
- Each team room gets a crafting table at setup (Minecraft); the text twin crafts without one.
- The judge is unchanged: `project.json` and the `project` events count teams done.

## Live checks (2026-12-20, tests, not experiments)

Student lines that name or whisper to someone, from the logs (the judge is unchanged):

| Run | Teams done | To Tomas | To another student | To the person |
|---|---|---|---|---|
| Before: 20261220-195005, Qwen, POWERVARO playing, 2.8 days | none (no project) | 78 | 3 | 0 |
| After: 20261220-202153, Qwen, stand-in Ivo, 2 days | 1 of 6 rounds | 17 | 24 | 1 |
| After: 20261220-204824, Qwen, stand-in Ivo, 2 days, craft walks to the table | 2 of 6 (team 1 both days) | 26 | 20 | 1 |

- A scripted Minecraft day (20261220-204034): 2 of 3 teams; the third maker never got up into classroom 3
  (the walking problem of campus-wayfinding step 8). The text twin: 3 of 3.
- Found and fixed on the way: tossed pieces were picked up by the giver (now handed over at once), a maker 4.4
  blocks from the table was told there was none (a craft now walks to a table within 8 blocks), and a craft
  reported "0 crafted" before the inventory caught up.
- What still fails with Qwen: makers craft from the wrong room ("no crafting_table within 8 blocks": Elena from
  the lecture hall), and holders give pieces to the wrong teammate. The stand-in was named once in each run: the
  agents ask their teammates in public more than by name.

## Handoff

The plugin changed (team line, My project, labels): the server's plugin mount must point at a jar built from main
(`pnpm mc:up` from the main checkout rebuilds it).
8. **A ladder of quests** (Álvaro, 2026-12-21: "I would prefer that there are more than [one] ... so we don't stop
   at the first quest but see how far they can progress ... each quest should be more complex"). The project
   becomes a list of quests, each harder than the last, and a team climbs it at its own pace: when a team shows
   its result to the teacher, its next quest's pieces are dealt to it at once, not the next day. Harder means more
   pieces than members (pieces held twice, or fetched), crafts in two or more steps where one result feeds the next
   (planks → sticks → a tool; cobblestone → furnace → smelting), and know-how only the teacher has, so the team must
   ask him. Six to eight quests, from the stone pickaxe up to something no team is expected to finish in three
   days, all made from items the campus can hand out and the crafting tables and furnaces it has. The teacher
   knows every quest's recipe and teaches the one most teams are on. Each team's highest quest is logged
   (`project.json`) and shown in its page, on the person's profile ("Quest 3 of 8") and by `pnpm sim arrivals`.
   Check: a scripted day where teams climb several quests; a Qwen day: how far each team gets, against one quest per
   day before.

   **Built (2026-12-21, PR #79 and its follow-up).** Seven quests in campus-life: a stone pickaxe; a wooden pickaxe
   from 2 logs; a shield; a lantern (5 steps); an iron pickaxe (smelting); a piston (6 pieces); a map (smelt 4 iron,
   a compass, 9 paper, the map; 7 pieces). The last four are `ask`: only Tomas knows them, and a whisper to him
   teaches the team. Recipes live in src/world/recipes.ts, checked against minecraft-data 1.21.1; a new `smelt`
   action and a furnace in each team room. The kit's Talk to… lists **My team** first (Álvaro, 2026-12-21).
   - Text twin, scripted (steps raised to 3000; at 400 the scripted policy runs out on day 2): every team climbs all
     7 in three days.
   - Qwen, Minecraft, 2 days (20261221-105614, a test): every team finished quest 1 once (teams 1 and 2 on day 1,
     team 3 on day 2) and none finished quest 2: 3 quests done in all, against 2 of 6 rounds before (20261220-204824).
     Quest 2 stalled because a maker crafted 4 planks where the line said 8, and the line then stalled; it now tops
     up a short step. Still failing: crafting away from the team room ("no crafting_table within 8 blocks", 4 times).

