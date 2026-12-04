# Project Sid: Many-agent simulations toward AI civilization (Altera.AL, 2024)
- **Link:** https://arxiv.org/abs/2411.00114 | **Read:** full text (technical report), results sections | **Date read:** 2026-12-04
- **Licences:** paper arXiv; architecture and models not released
- **Task:** academy (large Minecraft societies, rules, culture spread)

## What they compute (in our terms, not theirs)
10 to 1000+ agents in Minecraft with the PIANO architecture (parallel modules for talk, action, memory, kept coherent
by a central decision step). Benchmarks of "civilizational progress": distinct items collected, **specialisation**
into roles, obeying and amending collective rules (a tax law with democratic amendments), and spread of cultural
memes and a parody religion across towns.

## Data and protocol
Tax study: 25 constituents, 3 pro- or anti-tax influencers, 1 election-manager agent; constitution amended by vote;
control runs with the constitution frozen and with modules removed. Culture study: one 500-agent world, 6 towns and
rural areas, with priests seeded to spread a religion. Runs over 1000 agents overloaded their server.

## Reported numbers (selected)
- Before any amendment agents paid about 20% of inventory as the law required; after amendments, payments moved in
  the direction the influencers pushed; frozen-constitution controls kept rates constant.
- Specialisation and meme spread were shown in single large runs.

## Discrepancies
Closed models and architecture; mostly single runs; not reproducible by others. Several results are shown as
figures from one run.

## What it means for us
- Precedent that rules, roles and culture can be studied in Minecraft at scale; our edge is pinned open weights and
  rerunnable worlds.
- "Distinct items collected" is their progression measure; ours for learning is a world-graded skill test.
- Their 1000-agent limit was the Minecraft server, not the model: plan server capacity before scaling the academy.
