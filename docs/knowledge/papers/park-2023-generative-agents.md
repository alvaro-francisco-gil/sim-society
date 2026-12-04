# Generative Agents: Interactive Simulacra of Human Behavior (Park, 2023)
- **Link:** https://arxiv.org/abs/2304.03442 (UIST 2023) | **Read:** full text, evaluation sections | **Date read:** 2026-12-04
- **Licences:** paper arXiv; code github.com/joonspk-research/generative_agents (Apache-2.0 per its repo; not re-checked)
- **Task:** academy (agent architecture, information diffusion)

## What they compute (in our terms, not theirs)
Twenty-five LLM agents live in a 2-D town ("Smallville") with a memory stream (every observation, scored by recency,
importance and relevance), periodic **reflection** that writes higher-level notes, and daily **plans**. Evaluation:
humans rank the believability of agents' interview answers under ablations of memory, reflection and planning; and
an end-to-end two-day run measured by **information diffusion** and relationship formation, read from interviews of
every agent afterwards.

## Data and protocol
One seeded intent per case (a mayoral candidacy, a party), two game days, then each agent is asked whether it knows;
answers labelled yes/no and checked against the memory stream for hallucination.

## Reported numbers (selected)
- Knowledge of the candidacy spread from 1 agent (4%) to 8 (32%) in two days; of the party, from 1 to 13 (52%).
- The full architecture was rated most believable; removing reflection, planning or observation memory lowered it.

## Discrepancies
Single runs of the society; no seeds or intervals for the diffusion numbers.

## What it means for us
- **Diffusion from one seeded holder** is exactly the measure for "does knowledge spread in the academy": seed the
  procedure in one agent and count, by world-graded tests, who can do it at the end, not who says they know.
- Reflection notes are the precedent for our per-agent notebook.
- Their evaluation interviews agents; ours should test them in the world, which avoids an agent claiming knowledge it
  cannot use.
