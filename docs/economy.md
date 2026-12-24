# Incentives and an economy

A scenario's `economy` block gives every agent a balance of a currency. Rules pay agents for what the world grades, agents can pay one another, and they can buy from the World. It is built for the question of how to incentivise a setup in which learning is fostered. For example:

- a teacher paid per hour, per student gain, or not at all;
- students paid for a test, or not at all;
- whether pay crowds out what agents did unpaid.

Code: `src/sim/economy.ts`. The economy lives in the engine, not in the world, so it works the same in Minecraft and the text twin. In Minecraft the money is not an item: nobody can drop it, and the server never sees it.

## The block

```json
"economy": {
  "currency": "coins",
  "start": { "Ana": 3, "Bruno": 3 },
  "earn": [
    { "kind": "wage", "agents": ["Tomas"], "phases": ["lesson"], "amount": 5, "perMinute": 0 },
    { "kind": "test", "agents": ["Ana", "Bruno"], "tests": ["post"], "perSlot": 1, "aboveChance": true, "exact": 5 },
    { "kind": "gain", "perSlot": 2 },
    { "kind": "project", "amount": 5 }
  ],
  "pay": { "radius": 6 },
  "shop": [{ "item": "hint", "price": 8, "text": "The village's rule: {skill}", "limit": 1 }]
}
```

- **`start`**: one amount for everyone, or an amount per agent (anyone not named starts at 0).
- **`wage`** pays for taking part in a phase. `amount` is per phase. `perMinute` is per minute of the phase's length, which makes it a wage per hour present. It is paid as the phase starts, to the agents who act in it. Without phases, the whole run is one phase. An exam (docs/exam.md) pays only a wage that names its phase.
- **`test`** pays for a test laid on a pad: the teach task's `pre` and `post` tests, or a diffusion's test.
  - `perSlot` pays for each slot right.
  - With `aboveChance`, it pays only for slots above what guessing gets: slots ÷ kinds.
  - `exact` is a bonus for a whole pattern right.
- **`gain`** pays a teacher `perSlot` for every slot a student gained from pre- to post-test. Losses count as nothing. It pays the task's teacher, unless `agents` names others.
- **`project`** pays `amount` to every member of a team when it finishes a quest of a team project (src/sim/project.ts, docs/institutions.md "A team project"): the same coins to each, whoever made the item.
- **`pay`** offers the `pay` action. With a `radius`, the payee must be within that many blocks; without one, at any distance.
- **`shop`** offers the `buy` action.
  - What is bought goes into the buyer's notebook, or into the reply when the buyer has none.
  - `{skill}` stands for the run's skill in words: the rule of the teach task or of a diffusion.
  - `limit` is how many times each agent may buy the item (once by default).
  - `food`: with hunger (docs/institutions.md, "Hunger"), the Minecraft food item it hands the buyer, eaten when they
    like as Minecraft eats (the campus's snack: an apple, 4 points, against the free meal's two steaks).

The scenario check refuses a block that cannot pay out: `gain` without a teach task, `test` without a pad, a rule that pays nothing, or an unknown agent.

## What agents see and do

- **Each step**, an agent sees one line: `Money: You have 7 coins. Ana paid you 4 coins. You earned 3 coins for your post-test (5 of 9 slots right). The World sells: hint for 8 (buy action).` What it was paid since its last step is told once.
- **The actions**:
  - `{"action":"pay","player":"Bruno","amount":3}`
  - `{"action":"buy","item":"hint"}`

  Each takes a second.
- **Where they are offered.** Both are added to whatever a scenario or a phase offers, including the teach task's tests and lessons. Without an economy they are never offered.

## Where payouts come from

Payouts are computed from the run's own events, never from what an agent says.

- **Test payouts.** The bank listens to the log. When the world writes a test (`{"type":"world","teach":"test",...}`, the pad as the world read it), the bank scores it against the pattern in the task's setup event. It uses the judge's own `scoreTest`; the judge itself is untouched.
- **Wages.** These follow the `phase` events.
- **A project's reward.** It follows the `world` event `project: "done"` the project writes.
- **What is logged.** Every change is logged as a `world` event with `economy` set to `start`, `earn`, `pay`, `buy` or `end`, with the balances it changed.
- **At the end.** The run writes `economy.json`: the balances, the total, their Gini, and what was earned, paid and bought.

A person in the run (`humans`) holds a balance too, and pays and buys from the student kit's menus or with chat commands: docs/playing-the-features.md.

## Where to read it

- **The runs page** (`pnpm sim runs`) has a *money* column: the total, and what was earned, paid and bought, with the Gini.
- **The replay page** (`pnpm sim view`):
  - shows earnings and the final balances on the timeline;
  - shows `pay` and `buy` as actions, with their results;
  - draws each balance, the total and its Gini, and what was earned, paid and bought, day by day or window by window (`docs/watching.md`).
- **`economyFromEvents`** in `src/sim/economy.ts` reads the same numbers back from a log.

**For Álvaro: the judge does not grade money.** `judge.json` has no economy section. Adding one is a judge change (a new `JUDGE_VERSION`), and it is yours to decide. Until then `economy.json` holds the numbers. The Gini there is of money, and the judge's `inequality` stays of items.

## Branches

A counterfactual branch (`docs/branches.md`) replays its parent. The economy follows the replayed events, so it reaches the same balances, and the checkpoint records each agent's balance. A branch's `--set` cannot change the economy part way through a run.

## Example

`scenarios/teach-skill-v2-paid.json`: teach-skill@2 with a teacher paid per student gain, students paid above chance on the post-test, and the rule for sale. It is a plumbing check, not an experiment.
