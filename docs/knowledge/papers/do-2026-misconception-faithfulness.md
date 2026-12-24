# Simulating Students or Sycophantic Problem Solving? On Misconception Faithfulness of LLM Simulators (Do, 2026)
- **Link:** https://arxiv.org/abs/2605.12748 (v1) | **Read:** full text, appendices included | **Date read:** 2026-12-22
- **Licences:** paper CC BY 4.0; code and data not checked
- **Task:** teach-skill (validity of LLM students; what feedback does to them)

## What they compute (in our terms, not theirs)
Whether a model playing a student with a specific wrong idea changes its answer **because of what the feedback says**.
The same wrong answer gets one of three comments: aimed at its real error, aimed at another plausible error, or only
"that is wrong". The score is how much more often the student corrects itself after the aimed comment than after
the other two; near zero means the comment's content did no work.

## Data and protocol
Arithmetic problems with labelled error patterns and real multiple-choice maths questions with labelled
misconceptions; about 1,000 problems each, of which 210 and 200 are held out to test the trained models. Seven models,
Qwen3-4B to GPT-OSS-120B; two prompts. A model (GPT-OSS-120B) writes the aimed and misaimed comments; "that is wrong" is one
fixed sentence that also asks for another try. A model also sorts the replies.

## Reported numbers (selected)
- **Qwen3-4B** on the arithmetic set corrected itself after 94% of aimed, 93% of misaimed and 92% of "that is wrong"
  comments (score +0.01). All seven models scored between 0 and +0.14.
- The more a model corrected itself after "that is wrong" alone, the less selective it was (r = -0.94 over the seven). The
  paper calls that capability, but it is not size: Qwen3-4B, the smallest, is among the least selective.
- Having the student first explain its wrong answer did not help.
- Fine-tuning on selective behaviour raised Qwen3-4B's score by 0.555 on the arithmetic set, from 0.03 to 0.58, and by
  0.250 on the multiple-choice set.

## Discrepancies
- The paper does not say how many problems the seven-model table uses, or whether they are the held-out ones.
- The student is told only its wrong answer, not the misconception behind it, so a strict reader could say it was
  never given a wrong belief to hold.
- These are maths items the models can solve, so any signal to look again is enough. The high rates measure prior
  knowledge as much as compliance.

## What it means for us
- An **invented rule** removes this leak: the student cannot re-solve it from what it already knows. On our task,
  "that is wrong" alone should do far less than here. If it does as much as a full correction, suspect a leak or a
  copied example.
- Feedback conditions need a **misaimed** control (a true-sounding comment about another student's pad). Without it,
  a gain after feedback may be only a second try.
- Do not read a profile ("you find this hard") as a learner's state: keep differences between students in what they
  were given, not in how they are described.
