# Generative Students: Using LLM-Simulated Student Profiles to Support Question Item Evaluation (Lu, 2024)
- **Link:** https://arxiv.org/abs/2405.11591 (Learning@Scale 2024) | **Read:** abstract only | **Date read:** 2026-12-04
- **Licences:** paper arXiv
- **Task:** teach-skill and academy (student profiles)

## What they compute (in our terms, not theirs)
Student agents defined by a **profile of knowledge components**: which concepts each has mastered, is confused
about, or shows no evidence of (after the KLI framework). 45 generative students (GPT-4) answered 20 multiple-choice
items on heuristic evaluation; their responses were compared with real students'.

## Data and protocol
Not read beyond the abstract.

## Reported numbers (selected)
Abstract: responses were consistent with the profiles and correlated highly with real students' responses; the two
groups largely agreed on which items were hard.

## Discrepancies
Not checked.

## What it means for us
- The simplest validated way to make students differ: give each agent a list of steps of the procedure it already
  knows, has wrong, or has never seen. Prior knowledge then varies by design, and the pre-test checks it.
