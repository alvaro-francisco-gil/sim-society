# The toolbox: what an experiment can plug in

One row per tool. An experiment is a scenario that switches some of them on.

**A tool is** a part that is switched on by a setting and off by default, leaves every existing scenario as it was, has a
test that runs without a model, and a page that says what it is. A new one is shown working before it is listed: a short
run beside a floor (the same run without it) and, where there is one, a ceiling, with what they showed in
`docs/test-log.md`.

`pnpm research:toolbox` (in CI) fails when a scenario setting has no row here, when a row's page or test is missing, or
when its line is not one of `docs/knowledge/goals.md`. The mind's settings count too, written `mind.<name>`. `-` in Line is plumbing every line uses; `-` in Setting is a tool
that reads runs or makes minds, switched on by its own command.

| Tool | Line | Setting | Page | Test |
|---|---|---|---|---|
| The open world: natural land, hunger, nights, a final death | village | `wild` | docs/wild.md | tests/wild.test.ts |
| Lives that go on across runs | village | `lives` | docs/memory.md | tests/lives.test.ts |
| Days and nights with reflection | village | `days` | docs/institutions.md | tests/days-probes.test.ts |
| Hunger and meals | village | `hunger` | docs/institutions.md | tests/hunger.test.ts |
| Grounds to gather from by hand | village | `grounds` | docs/institutions.md | tests/grounds.test.ts |
| A population drawn from traits | village | `population` | docs/institutions.md | tests/population.test.ts |
| Institutions: roles, speech rules, a timetable, closed zones | interventions | `institution` | docs/institutions.md | tests/institution.test.ts |
| An economy: money, pay, gifts, a shop | interventions | `economy` | docs/economy.md | tests/economy.test.ts |
| A team project, the jigsaw classroom | interventions | `project` | docs/institutions.md | tests/project.test.ts |
| A course: a lesson plan as configuration | interventions | `course` | docs/course.md | tests/course.test.ts |
| Buildings, parametric or from a schematic | interventions | `buildings` | docs/buildings.md | tests/buildings.test.ts |
| Beacons: who was near whom, and in which room | measures | `beacons` | docs/plans/ongoing/engine.md | tests/beacons.test.ts |
| Mood, asked and tracked | measures | `mood` | docs/mood.md | tests/chain-mood.test.ts |
| Survey probes | measures | `probes` | docs/plans/ongoing/engine.md | tests/days-probes.test.ts |
| Spread of knowledge from one holder | measures | `diffusion` | docs/plans/ongoing/engine.md | tests/diffusion.test.ts |
| Spread of an act: who began it, and what they had seen and heard of it before | measures | - | docs/watching.md | tests/spread.test.ts |
| Whether an act lasts: who did it each day, and whether one day makes the next likelier | measures | - | docs/watching.md | tests/habit.test.ts |
| Who is followed: whose doing others take up in the minutes after | measures | - | docs/watching.md | tests/lead.test.ts |
| What came back: the memories each mind had in front of it at each decision | measures | `mind.stream` | docs/memory.md | tests/recalled.test.ts |
| On whom an act rests: how few people make up half of it, and whether by chance | measures | - | docs/watching.md | tests/keepers.test.ts |
| Who is echoed: whose small words come back in the answers to them | measures | - | docs/watching.md | tests/echo.test.ts |
| Transmission chains | measures | `chain` | docs/chains.md | tests/chain-mood.test.ts |
| Attention, rhythm and how a population develops | measures | - | docs/plans/ongoing/engine.md | tests/analysis.test.ts |
| Counterfactual branches of a run | measures | - | docs/branches.md | tests/branch.test.ts |
| Every run of a series on one page | measures | - | docs/watching.md | tests/runs.test.ts |
| A memory stream: memories stored, weighed (also by surprise) and recalled, one's own ideas marked, echoes left out, instructions kept as told, what is not used forgotten | minds | `mind.stream` | docs/memory.md | tests/memory-stream.test.ts |
| Sleep: the day replayed, recombined and kept as insights; which memories it makes fresh | minds | `mind.sleep` | docs/minds.md | tests/sleep.test.ts |
| A skill library: what worked, saved and reused | minds | `mind.skills` | docs/memory.md | tests/skills.test.ts |
| Memories of people | minds | `mind.people` | docs/memory.md | tests/people-memory.test.ts |
| Thinking before each reply | minds | `mind.think` | docs/memory.md | tests/thinking.test.ts |
| The model check and its grid of test runs | minds | - | docs/model-check.md | tests/probe-grid.test.ts |
| Generations: learning in the weights | minds | - | docs/generations.md | tests/generations.test.ts |
| Claude as a mind, on spare use only | minds | - | docs/model-check.md | tests/claude-account.test.ts |
| Teach-skill: a hidden rule, a solo test before and after | tasks | `teach` | docs/model-check.md | tests/teach-stats.test.ts |
| Exams: each student alone on an invented rule | tasks | `exam` | docs/exam.md | tests/exam.test.ts |
| The battery: tests from one person alone to a society | tasks | `battery` | docs/battery.md | tests/battery.test.ts |
| A commons that regrows | tasks | `commons` | docs/plans/ongoing/engine.md | tests/grove.e2e.test.ts |
| The text twin | - | `twin` | docs/text-twin.md | tests/twin.e2e.test.ts |
| Hearing by distance | - | `hearing` | docs/text-twin.md | tests/hearing.test.ts |
| Zones | - | `zones` | docs/buildings.md | tests/zone-guard.test.ts |
