# LLMs Get Lost In Multi-Turn Conversation (Laban, 2025)
- **Link:** https://arxiv.org/abs/2505.06120 (v1; later an ICLR 2026 oral) | **Read:** main text; of the appendices, the log analyses, the repeat experiment and the user prompt | **Date read:** 2026-12-22
- **Licences:** paper CC BY 4.0; code not checked
- **Task:** teach-skill (why a rule told in conversation is worth less than the same rule told at once)

## What they compute (in our terms, not theirs)
The same instruction given whole, or cut into pieces that arrive one per turn. Same information, same grader; only
the delivery differs. A control gives all the pieces in one message, which separates the cutting from the turns.

## Data and protocol
Six generation tasks (code, database queries, API calls, maths, data-to-text, summary), 15 models from
Llama 3.1 8B to Gemini 2.5 Pro, 600 instructions, 10 runs of each per model and
delivery, over 200,000 simulated conversations. A model (GPT-4o-mini) plays the user.

## Reported numbers (selected)
- Pieces over turns: 39% below the whole instruction on average. All the pieces in one message: 95.1% of the whole
  (86-92% for the smaller models).
- The loss is mostly **unreliability** (up 112%) rather than best-case ability (down 16%, which they call not significant).
- It appears from two turns on (tested on GPT-4o and GPT-4o-mini, 31 instructions). The named causes: answering too early;
  leaning on the early wrong answer; more weight on the first and last turns than on the middle; answers that are too long.
- Repeating everything at the end recovered part of it: GPT-4o went from 59.1 to 76.6, against 93.0 whole;
  GPT-4o-mini from 50.4 to 66.5, against 86.8. Repeating everything so far at every turn recovered less (65.3 and 61.8).
  Lower temperature did not fix the multi-turn case.

## Discrepancies
- The simulated user reveals at most one piece a turn and is not told to correct a wrong attempt: harsher than a teacher.
  The authors still expect real conversations to go worse than their simulation.
- The causes come from sorting logs, not from experiments, and on few tasks: answering early from code and maths, the
  neglected middle from citations in the summary task.
- The repeat-at-the-end results are for two models and four tasks.

## What it means for us
- A candidate reason for told 1.00 against taught 0.26 at level 3 (`docs/model-check.md`), besides the teacher simply
  not saying the rule right. A condition that ends the lesson with **the whole rule restated in one message** tests it.
- Variance is the main symptom: more seeds and the spread between runs, not only means.
- An early wrong note may do what an early wrong answer does here. Compare notes taken during the talk with one note
  written at the end.
