# Voyager: An Open-Ended Embodied Agent with Large Language Models (Wang, 2023)
- **Link:** https://arxiv.org/abs/2305.16291 | **Read:** full text, method and results | **Date read:** 2026-12-04
- **Licences:** paper arXiv; code public (MIT per its repo; not re-checked)
- **Task:** teach-skill (what a learned skill is, and how to carry it)

## What they compute (in our terms, not theirs)
A single GPT-4 agent in Minecraft that learns without weight updates: an automatic curriculum proposes the next goal,
the agent writes JavaScript (Mineflayer) programs, refines them from game feedback and errors, verifies success, and
stores working programs in a **skill library** retrieved by description. Measures: distinct items found, distance
travelled, speed of reaching tech-tree levels, and reuse of the library in a new world.

## Data and protocol
Comparisons with ReAct, Reflexion and AutoGPT adapted to Minecraft; tech-tree milestones in prompting iterations.

## Reported numbers (selected)
- 63 unique items within 160 prompting iterations; per the abstract 3.3× more unique items, 2.3× longer distances and
  tech-tree milestones up to 15.3× faster than the prior best.
- The skill library transferred to a new world to solve novel tasks from scratch.

## Discrepancies
None found in what was read.

## What it means for us
- A **skill as a stored, inspectable artefact** that transfers to a fresh world is exactly our post-test design:
  learning is shown when the notebook (our analogue of the library) lets the agent succeed in a new copy of the world.
- In Voyager the agent teaches itself from the world; in teach-skill the knowledge comes from another agent. The
  "no teacher, only the world" control is Voyager's setting.
