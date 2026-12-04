# Simulating Classroom Education with LLM-Empowered Agents (Zhang, 2024)
- **Link:** https://arxiv.org/abs/2406.19226 | **Read:** full text (arXiv HTML), appendices skimmed | **Date read:** 2026-12-04
- **Licences:** paper arXiv perpetual non-exclusive; code not checked
- **Task:** academy (classroom roles and interaction coding); teach-skill (group teaching)

## What they compute (in our terms, not theirs)
A text classroom (SimClass) where one **real student** sits with LLM agents in fixed roles: teacher (driven by
prepared slides and a script), assistant, and peer classmates with set personalities, under a "manager" agent that
decides who speaks next. They measure the classroom's interaction pattern, not a model's skill: each utterance is
labelled by GPT-4 into the nine Flanders (FIAS) categories (teacher praise, questions, lecturing, directions,
criticism; student response or initiation), and two-step transitions give teacher-talk share, an indirect/direct
ratio and a **student initiation ratio**. Learning is checked with practitioner-made quizzes and an exam; experience
with a Community of Inquiry survey (cognitive, teaching and social presence).

## Data and protocol
- Two university courses; over 400 students enrolled online, 118 finished all chapters.
- Ablations with 48 further students on the first chapter: systems without classmates, without the assistant, etc.
- Humans are the learners; agents are the classroom.

## Reported numbers (selected)
- Removing the classmate agents clearly shortened what real students said: peers draw learners into talk.
- FIAS matrices show active teacher–student and student–student exchanges; the authors report retained knowledge in
  the quizzes (exact effect sizes not copied here; no control group of human-taught students).

## Discrepancies
- No comparison with a human-taught class; learning gains are shown without a baseline condition.
- Interaction labels come from GPT-4 coding, validated on a sample (Appendix A), so the measure inherits a model judge.

## What it means for us
- FIAS gives a ready, published **coding scheme for classroom talk** we can apply to our logs (judge addition, to be
  versioned): teacher talk share, student initiation ratio.
- Their ablation is the kind of **structural manipulation** our academy task wants (remove peers, add an assistant),
  but we can measure learning by world-graded tests instead of quizzes.
- Peers mattered for engagement: include peer-only conditions, not only teacher→student.
