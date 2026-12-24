# TeachBench: A Syllabus-Grounded Framework for Evaluating Teaching Ability in Large Language Models (Li, 2026)
- **Link:** https://arxiv.org/abs/2601.21375 (v1) | **Read:** main text; appendices not read | **Date read:** 2026-12-22
- **Licences:** paper CC BY 4.0; data built on C-Eval questions (terms not checked)
- **Task:** teach-skill (talk against talk with examples; teaching against reading)

## What they compute (in our terms, not theirs)
Gain of a fixed student model on exam questions after a dialogue with a teacher that sees the topic's knowledge
points but **never the test question**. The useful control: the student given the same knowledge points as text, with
no teacher.

## Data and protocol
1,089 Chinese university-entrance questions in seven subjects. Student: Qwen2.5-7B-Instruct. Twelve teacher
configurations, up to 30 turns, three teaching sessions, 64 answers a session. The dialogue stays in the
student's context at the test. All twelve taught maths only; three taught the other six subjects, and three were
tried with worked problems.

## Reported numbers (selected)
- Maths, first-answer accuracy: untaught 60.5; the text alone 64.9; after a teacher 66.5 to 68.2. The student's own
  model as teacher gave 66.5.
- **Worked problems given to the teacher lowered the gain**: GPT-5 from +7.1 to +4.1, Gemini 2.5 Pro from +7.6 to
  +3.3, Claude 4 Opus from +7.1 to +2.7. The authors read the dialogues as drifting from the topic to correcting one
  example.
- Physics and chemistry: students did worse after teaching (GPT-5 -3.1 and -5.7), and worse with the text alone
  (-5.2 in both). Biology and geography fell too, by less (GPT-5 -0.6 and -2.6); history and politics rose.

## Discrepancies
- "Substantially larger" gains from teaching are 1.6 to 3.3 points above the text alone, with no intervals.
- The abstract calls physics and chemistry "challenging"; the table shows harm.
- With the dialogue in context at the test, learning and hints cannot be told apart, as in
  [EducationQ](shi-2025-educationq.md).

## What it means for us
- **A manual is the control that matters**: a teacher must beat the same rule as text, not only beat nothing.
- Telling plus showing may be worse than telling alone, by pulling the talk to the example. In our task the example
  also cannot show the sand clause, since the practice pad is on stone.
- Count students made worse, not only the mean.
