# Collaborating Action by Action: A Multi-agent LLM Framework for Embodied Reasoning (White, 2025)
- **Link:** https://arxiv.org/abs/2504.17950 (MINDcraft and MineCollab) | **Read:** abstract and structure; body skimmed | **Date read:** 2026-12-04
- **Licences:** paper arXiv; MINDcraft code public (licence not checked)
- **Task:** teach-skill (communication of plans between embodied agents)

## What they compute (in our terms, not theirs)
MINDcraft: a platform for LLM agents playing Minecraft through Mineflayer commands. MineCollab: collaborative tasks
(cooking, crafting, construction) in which resources and knowledge are split across agents, so they must talk to
finish. Success rates are graded by the game state.

## Data and protocol
Tasks with knowledge or resources deliberately split between agents; agent counts varied; failure cases analysed
(coordination on resources, partial plans).

## Reported numbers (selected)
- The main bottleneck to collaboration was efficient natural-language communication: performance dropped by as much
  as 15% when agents had to communicate detailed task-completion plans (abstract).

## Discrepancies
Not checked beyond the abstract's claim.

## What it means for us
- Closest prior work to "teach a hidden procedure in Minecraft": knowledge split across agents, graded by the world.
  Their result predicts that **explaining a procedure in words is itself hard** for current models, which is the
  thing we want to measure, not a nuisance.
- Their construction tasks (blueprints checked against placed blocks) are a template for our secret build skills.
