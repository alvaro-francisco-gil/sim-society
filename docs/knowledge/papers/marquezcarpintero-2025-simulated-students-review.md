# Simulating Students with Large Language Models: A Review of Architecture, Mechanisms, and Role Modelling in Education with Generative AI (Marquez-Carpintero, 2025)
- **Link:** https://arxiv.org/abs/2511.06078 | **Read:** full text, skimmed for mechanisms and evaluation | **Date read:** 2026-12-04
- **Licences:** paper arXiv perpetual non-exclusive
- **Task:** teach-skill and academy (how to build student agents)

## What they compute (in our terms, not theirs)
A thematic literature review (Scopus, WoS, IEEE, ACM, Google Scholar) of LLM-simulated students: how they model
knowledge (knowledge components marked mastered / confused / no evidence), memory and forgetting, personality and
motivation, and how studies validate them.

## Data and protocol
Qualitative synthesis; no meta-analysis. The authors warn of over-representation of positive results.

## Reported numbers (selected)
None of its own. It recalls a review of 2010–2019 simulated-learner work in which nearly half the studies gave
no formal validation of their simulation.

## Discrepancies
None found; it is a review.

## What it means for us
- The central risk for any teaching experiment with LLM students: they are **too competent and too uniform**
  ("overly idealised or homogenised behaviours"). A student agent that already knows the answer cannot learn. Our
  hidden-procedure skills avoid this by construction: the procedure is arbitrary and not in any training data.
- A student should acquire, **forget** and apply knowledge and make realistic mistakes; ours forget by bounded memory
  unless the notebook carries it, which is a knob, not an accident.
- Profiles by knowledge components (see `lu-2024-generative-students.md`) are the cheapest validated way to make
  students differ.
- Validation is the field's weak point: every student persona we use needs a check that it behaves as its profile says.
