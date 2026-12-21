# Campus hunger: lunch that matters

**Priority:** high (Álvaro, 2026-12-21)
**Gate:** none
**Next:** none: every step is built (step 7 in PR #78); retire once Álvaro has eaten a lunch tray himself

**Goal.** Students eat at lunch because they get hungry, and being hungry costs them something. Álvaro,
2026-12-21: "make lunch matter, add hunger so they eat". In his run that day (Qwen, a test), only 16 of 27 lunch
periods found the agent in the canteen: many skipped lunch to keep working on the project, and nothing happened to
them.

Hunger is Minecraft's own food bar, so a person sees it where they always do (the drumsticks over the hotbar), and
agents already read it (`food` in the observation). In a run of a few minutes the bar hardly moves on its own, so
the run drains it.

## Steps

1. **Hunger drains by the clock.** A scenario setting, `hunger`. The food bar drops a fixed amount at each period
   change, so a student who skips lunch is hungry by the afternoon and very hungry the next morning. Campus-life:
   about 20 → 8 between one lunch and the next. Night does not drain (sleep). The plugin sets the food level of
   people and agents alike; the drain is logged.
2. **Lunch feeds.** In the canteen during lunch, a student can take a free meal (the `eat` action, or for a person
   a "Take a meal" button in the book or a right-click on a canteen counter), which fills the bar. The paid snack
   from the shop stays as a smaller top-up anywhere. One meal per lunch per student.
3. **Hunger costs.** When the bar is at or below 6 (the point where vanilla stops sprinting), the student is
   "hungry": walking is slower (Slowness I, for people too), and the agent's observation says so plainly ("You
   are hungry: you walk slowly. Eat at the canteen at lunch."). At 0 nothing worse happens (no damage), so no one
   dies in a test.
4. **Agents know.** Each agent's day plan and the lunch period's brief say that lunch is where you eat, and the
   observation shows the food bar in words (full, peckish, hungry). The rest is the model's choice.
5. **Check.** Unit tests (drain, meal, the hungry threshold, one meal per lunch). A Qwen campus day with the project:
   canteen arrivals against 16 of 27 (run of 2026-12-21), meals taken, time spent hungry, and whether the project
   still finishes as often. Tests only: no record, no finding.
6. **Docs.** `docs/playing-the-features.md` (the food bar, the meal), and the docs on institutions and the economy.

## Check (step 5), 2026-12-21

Qwen3-4B on this machine, campus-life, agents only (the baseline had Álvaro in team 1), vLLM shared with GPU
capacity tests, so model calls were slow and the runs got fewer steps than the baseline's.

| | baseline 20261220-233746 | after, run A (cut by a restart in project-3) | after, run B 20261221-093145 (budget ended in lunch-3) |
|---|---|---|---|
| canteen arrivals | 16/27 (3, 5, 8) | 17/18 (8, 9) | 18/27 (2, 9, 7) |
| meals taken | none to take | 8, 8 | 1, 9, 5 (+8 snacks) |
| minutes hungry per agent | - | - | 0.6 to 6, most about 5 |
| project rounds done | 4 of 9 team-days | 6 in 2⅓ days | 3 of 9 team-days (none on day 1) |

Run B's lunch-1: each agent got one step in 45 s (slow calls); five of them tried `eat` at once, outside the canteen.
Agents understand the meal; day 1 they are only peckish, so the pull is from day 2 on.
7. **Eating as Minecraft eats** (Álvaro, 2026-12-21: "I just bought a snack and then I think I ate it directly. But
   I would prefer that I need to eat it as in Minecraft happens"). The meal and the snack become food items in the
   inventory (the canteen's meal, e.g. a cooked dish or bread; the snack, e.g. a cookie), eaten the Minecraft way:
   hold it and keep the right button down. The bar rises by Minecraft's own food value, not by the engine. So the
   plugin stops holding the bar at a set level: it lets eating raise it, cancels only the peaceful server's free
   refill, and applies the drain per period as a decrease of the real bar; the engine reads the real bar. Agents
   eat the same way (Mineflayer's consume on the held item) through the existing `eat` action, which now needs food
   in the inventory. Food not eaten stays in the inventory for later. Check: unit tests, the kit e2e (a test bot
   buys a snack, holds it, eats it, the bar rises), and a Qwen day: meals eaten against meals taken.

## Check (step 7), 2026-12-21

Built in PR #78, with Álvaro's word of that morning: walking into the canteen at lunch hands the tray (two steaks),
nothing to click or type. Kit e2e `tests/hunger.e2e.test.ts` passes: a bought apple lands in the inventory, eating it
takes the bar 7 → 11, 8 s on the peaceful server leave it at 11, the lunch drain takes it to 8, the walk into the
canteen hands 2 steaks, one eaten takes it to 16. Qwen run 20261221-111545 (agents only, campus-life with the quest
ladder of PR #79, presentation day and three days):

| | baseline 20261220-233746 | run B 20261221-093145 (meal by action) | after, 20261221-111545 (tray on walking in) |
|---|---|---|---|
| canteen arrivals | 16/27 | 18/27 | 22/27 (7, 7, 8) |
| meals | none to take | 15 taken | 22 trays handed, 42 of their 44 steaks eaten |
| minutes hungry per agent | - | 0.6 to 6 | 0 for four, 1 for two, 4 to 7 for three, 12.4 for Elena (one lunch in three) |

Agents eat the tray: `eat cooked_beef` worked 42 times; 5 were refused ("you have no cooked_beef", asked outside the
canteen before any tray) and once `eat bread`. No hunger error in the log. Nobody bought the snack.

