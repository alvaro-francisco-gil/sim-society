# State of the art: academy

**The task.** A simulated residential academy: agents with differing profiles live, attend sessions and spend free
time over days, in rooms; the structure and practices of the academy are varied (flat or hierarchical, fixed or open
programme, who may talk where). Measured: learning (world-graded skill tests, from teach-skill) and signatures of
social energy (co-presence, shared focus, initiative, solidarity, neutral self-report probes). Last updated 2026-12-04.

## Method families

| Family | Setting | What is measured | Best reported numbers (protocol) | Digest |
|---|---|---|---|---|
| Believable agent societies | 25 agents, 2-D town, two days | Believability (human ranking), information diffusion by interview | Seeded news reached 32% and 52% of agents in two days (single run) | [Generative Agents](../papers/park-2023-generative-agents.md) |
| Large Minecraft societies | 25–500+ agents | Specialisation, rule-following and amendment, culture spread | About 20% of inventory paid as tax as the law required; frozen-law controls (single runs, closed models) | [Project Sid](../papers/altera-2024-project-sid.md) |
| Ecological Minecraft simulator | 64+ agents, limited senses, physical needs | Task success, collective behaviour | Not recorded | [MineLand](../papers/yu-2024-mineland.md) |
| Text simulation with a game master | Language-only worlds | Whatever the modeller defines; an LLM decides outcomes | Not applicable | [Concordia](../papers/vezhnevets-2023-concordia.md) |
| Simulated classroom | One human learner with LLM teacher, assistant, peers | FIAS talk coding, quizzes, CoI survey | Peers lengthened human talk; no control class | [SimClass](../papers/zhang-2024-simclass.md) |
| Theory: interaction rituals | Face-to-face groups | Ingredients (co-presence, barrier, mutual focus, shared mood) → solidarity, emotional energy, symbols | Not quantitative | [Collins](../papers/collins-2004-interaction-ritual-chains.md) |
| Theory: resonance | Relations to the world; the classroom as resonance space | Affect, self-efficacious answer, transformation | Not quantitative | [Rosa](../papers/rosa-2019-resonance.md) |

## Protocols worth copying
- Diffusion from one seeded holder (Generative Agents), graded by the world instead of by interview.
- FIAS coding of talk (SimClass) as a versioned judge addition: teacher-talk share, student initiation ratio.
- Limited hearing and seeing by distance (MineLand), so rooms and co-presence matter.
- Frozen-rule controls (Project Sid): every structural manipulation needs its "nothing changed" twin.

## Gaps (where we can contribute)
1. **No simulation links interaction-ritual ingredients to learning outcomes.** Collins' ingredients are measurable
   and manipulable in Minecraft; world-graded tests give the outcome. Nobody has connected the two.
2. **Structure as the manipulated variable.** Agent-society work varies agents or prompts; varying the institution
   (timetable, rooms, hierarchy) with everything else fixed is open, and is what observational field studies cannot do.
3. **Inequality of access**: does a setting's structure decide who learns, by profile? Testable with profiled agents
   and identical worlds.
4. **Embodied vs text**: no study runs the same society in an embodied world and as text with a model game master.
5. **Validity**: models have read the theories; every result needs prompts free of the theories' vocabulary, and two
   model families.
6. **Place as the manipulated variable.** The building the academy lives in, assigned at random with all else fixed: [place.md](place.md), D-place.
