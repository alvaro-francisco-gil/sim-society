# State of the art: commons

**The task.** Agents share a renewable resource (the grove): between seasons the standing trees regrow by
min(capacity, standing × growth), and a grove with none left never returns. Measured by the frozen judge (v2): the
trajectory, collapse, and how the harvest was shared. Last updated 2026-12-04.

## Method families

| Family | Setting | What is measured | Best reported numbers (protocol) | Digest |
|---|---|---|---|---|
| Text commons with talk | 5 LLM agents, fishery / pasture / pollution, monthly harvest as a number | Survival time and rate, gain, efficiency, equality, over-usage | Best survival rate below 54% (3 scenarios × 5 runs per model); universalization prompts improved it | [GovSim](../papers/piatti-2024-govsim.md) |
| Rules and taxes in Minecraft | 25 constituents with influencers and voting | Compliance and amendment of a tax law | About 20% of inventory paid as required (single runs) | [Project Sid](../papers/altera-2024-project-sid.md) |

## Gaps
1. In text, a harvest is chosen instantly; in Minecraft it takes time and walking, so how fast a body can harvest
   decides whether greed alone empties a season. How embodiment changes GovSim's result is untested.
2. Universalization and communication ablations have not been tried in an embodied commons.
