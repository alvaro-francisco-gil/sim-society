# Goals

What the research is for, in Álvaro's words where they exist. Read this first: a piece of work that serves none of it
is not started. Only Álvaro changes this page.

## Two questions, one of them the last word

1. **How can a setting foster learning?** The ultimate concern (Álvaro, 2026-12-03: "how to enhance education. that could
   mean how to incentivate a setup in which learning is fostered"). Learning is what an agent can do alone in the world
   afterwards, graded by the world.
2. **How does a society of agents move?** Social energy, who talks to whom, and how an action, a habit or a piece of
   knowledge spreads from one to many (Álvaro, 2026-12-29: "although my ultimate concern is learning, i think tangentially
   im also really interested in societal dynamics, and how certain actions disseminate"). A question in its own right,
   and the ground learning happens on: who is in the room, who is listened to, what is passed on.

When the two pull apart, the first decides. Societies of people and agents together are part of the second question, and
stay an idea until Álvaro says so (`docs/plans/ideas/learning-games.md`): no data about real people.

## This stage: a research factory

Recorded experiments wait for a stronger model (`AGENTS.md`, "Hard stops"). Until then a session's product is **a tool
another experiment can plug in, shown working**, not a result (Álvaro, 2026-12-29: "more interested into developing tools
that can be plugged to experiments, than jsut to do ablation experiments, i want to create a research factory"). What a
tool is, and the ones that exist: [../toolbox.md](../toolbox.md).

## Lines

Every tool belongs to one. The ids are read by `pnpm research:roll` and the toolbox check.

| Line | What | Serves |
|---|---|---|
| `village` | A society that lives on its own: land, needs, days, lives, births and deaths | both |
| `interventions` | What can be placed in a society: a teacher, a school, a rule, pay, a building | learning first |
| `measures` | What is read from a run's log: learning, talk, contact, mood, spread | both |
| `minds` | Minds good enough to learn and to teach: model checks, memory, generations, and mechanisms after the brain (../minds.md) | learning first |
| `tasks` | Things the world can grade: rules to find, teach, hand on, agree on | learning first |

## The dial

**Dial: medium.**

How adventurous a research session is (`low`, `medium`, `high`). It sets how often a session goes on with a line, builds
beside an existing tool, or tries a wild card: a number out of a hundred for each, in `scripts/research-roll.ts`.
