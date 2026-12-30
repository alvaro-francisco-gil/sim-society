# The open world: a village that lives on its own, and what a school does to it

**Priority:** high (Álvaro, 2026-12-28)
**Status:** ongoing. He asked for "a real minecraft setup in which the agents are left fully on their own", then "as close as
human life", and approved the picks below with "go, dont overwrite what has been done in the repo so far. and reuse some of
the code or library that may be useful to standardize".
**Next:** until 29 Dec every sunrise refilled the food bars, so what villages did about food, and how many days a run needs, is
being learnt again with real hunger (`docs/test-log.md`, "a day and a half round a hole"). The village that had settled by day 5 broke down on day 8, hungry, on land
where no animal was ever born. On land with herds that have young, `haiku-two-b` has lived nine
days and a new pair of villages, `haiku-two-c`, nine: neither feeds itself yet, and in the pair one person starved and one nearly did through faults of
ours, since mended. Reviewed with Álvaro on 30 Dec; he approved, within the spending check on Haiku: (1) the pair again from the sunrise of
day 8, as a copy (`haiku-two-d`), with the mending in; (2) three new villages with three loaves a person (`wild.loaves`), to see sooner whether
a village feeds itself (the question, written down first: `docs/test-log.md`, end). A teacher or newcomer, in three copies each of a
village that feeds itself, is asked of him again with its cost once there is one. Thirty days wait for his yes.

## The idea

Until now the university was the whole world. Here the world comes first and a school, a teacher or a rule is something
added to it, so that what it changes can be seen against the same village without it. **We design nature, and they design
society.**

| We decide | They decide |
|---|---|
| Land, seasons, hunger, ageing, invented facts | Jobs, homes, leaders, rules, trade, schools |

## Decided (Álvaro, 2026-12-28)

1. **Start:** eight adults in a few families, one shared shelter, some food. No ready-made homes; the game does not enforce
   ownership, so "this is mine" has to be said, respected or disputed.
2. **What they are told:** name, age, temperament, family ties, a few memories. No job, no goal.
3. **Needs:** hunger, tiredness, loneliness, safety, and wants that differ by person; told as feelings, never instructions.
4. **Death** is real and permanent, from hunger or old age. What someone taught or wrote remains.
5. **Violence and theft** are possible, never suggested, with no automatic punishment.
6. **Nature:** real hunger and nights, no monsters at first. Monsters come later (Álvaro, 2026-12-28: "at some point it may be
   interesting to include monsters"): a setting of `wild`, off by default, tried once the founders live through their days
   without them, so that the same village can be compared with and without a shared danger. It needs a body that can fight,
   flee and shelter, and nights that are dangerous outdoors.
7. **Invented facts**, a few: models already know Minecraft, so only what is not in it has to be found out or taught.
8. **Our interventions** happen only in copies of the main world, and are always logged.
9. **Time:** one Minecraft day is one year once births begin.
10. **The university** is paused as a world, and kept whole as something to place in this one.

## Steps, each begun once the one before works

1. **One person survives alone for a few days.** Built (`scenarios/alone.json`).
2. **Eight founders, three days.** Built (`scenarios/founders.json`): the shelter, families, loneliness, talk by distance,
   hits, chests open to anyone, invented facts of which one founder knows one.
3. **The same people, thirty days.** Built: chapters saved at sunrise, and copies to change (`pnpm sim village`).
4. **Births, ageing, death.** Built: a day is a year. A child has a mixed temperament, no memories and none of the invented
   facts: a real learner.
5. **More families, then a second village.** The founders in two places a walk apart
   (`scenarios/two-villages.json`); never run.
6. **Monsters:** a setting (`monsters`), off by default; the founders with it are `scenarios/founders-monsters.json`, never run.

"Built" means it works in Minecraft with scripted people (`tests/wild.e2e.test.ts`, `tests/village.e2e.test.ts`, `tests/wild-people.e2e.test.ts`). What people
make of it with a model is in `docs/test-log.md`.

Then the questions: a generous teacher, one who sells what it knows, one who is wrong; a teacher who leaves; a school one may
skip; newcomers; books against people. Several copies with and without the change, never one story.

These are tests, not recorded experiments, until a stronger model is in place (AGENTS.md, "Hard stops").

## What others found (read in part, 2026-12-28)

- [Emergence World](https://arxiv.org/html/2606.08367v1): 10 agents, 15 days. One model's world stayed peaceful, another's died
  out in about four days: compare models before saying anything about the society.
- [Survival instinct in a Sugarscape](https://arxiv.org/pdf/2508.12920): agents shared and reproduced untold; under extreme
  scarcity some models attacked in over 80 % of cases. How harsh nature is decides much.
- [Artificial Leviathan](https://arxiv.org/abs/2406.14373): robbery at first, then a ruler accepted.
- [Desire-driven autonomy](https://arxiv.org/html/2412.06435v2): needs that fade over time, told in words, gave more
  human-like days than three other methods.
- [80 simulated societies](https://arxiv.org/html/2612.23033): most fell outside the range of real human ones. No claim here is
  about people.
