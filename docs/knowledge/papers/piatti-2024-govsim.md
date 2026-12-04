# Cooperate or Collapse: Emergence of Sustainable Cooperation in a Society of LLM Agents (Piatti, 2024)
- **Link:** https://arxiv.org/abs/2404.16698 (NeurIPS 2024) | **Read:** full text, method and default experiment | **Date read:** 2026-12-04
- **Licences:** paper arXiv; code released by the authors (licence not checked)
- **Task:** commons (the grove is its structure, embodied)

## What they compute (in our terms, not theirs)
GovSim: five LLM agents share a renewable resource (fish in a lake; also pasture and pollution variants) over
months. Each month every agent chooses how much to take; the stock then regrows (doubles, capped at capacity), and
below a threshold it collapses for good. Agents talk in a town-hall phase between harvests. Metrics: **survival time**
(months before collapse), **survival rate** (share of runs reaching the last month), total gain, efficiency,
equality and over-usage.

## Data and protocol
Three scenarios × five runs per model; 95% intervals on survival time; open and closed LLMs. Ablations of the
communication phase; a "universalization" prompt ("what if everyone did this?").

## Reported numbers (selected)
- All but the most powerful models failed to sustain the resource; the best survival rate was below 54%.
- Removing communication hurt cooperation; universalization reasoning improved sustainability significantly.

## Discrepancies
None found in what was read.

## What it means for us
- Our `grove-commons` uses its rule (next season = min(capacity, standing × growth); none left, none ever). In our
  plumbing runs the body's felling speed, not reasoning, set whether a season was emptied; their harvest is a number
  chosen instantly. Season length and grove size are therefore part of our design, not a detail.
- Universalization is a ready intervention to test in an embodied world.
- Their metric set (survival, gain, efficiency, equality) is what judge v2's grove trajectory already approximates.
