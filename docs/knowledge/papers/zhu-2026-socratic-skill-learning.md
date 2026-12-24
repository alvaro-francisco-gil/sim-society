# Socratic Skill Learning: Interleaving Teaching and Practice for Transferable Agent Skills (Zhu, 2026)
- **Link:** https://arxiv.org/abs/2610.17860 (v1) | **Read:** main text and limitations; appendices skimmed | **Date read:** 2026-12-22
- **Licences:** paper arXiv non-exclusive; code and benchmark at github.com/NJU-LINK/Socratic-Skill-Learning (licence not checked)
- **Task:** teach-skill (when a teacher speaks, and who writes the lesson down)

## What they compute (in our terms, not theirs)
A stronger model teaches a weaker one **while it practises**. Only the student acts in the environment and only the
student writes the notes (a "Skill" package: instructions and scripts). The teacher reads the student's recent work
and notes every 10 tool calls and explains, challenges, proposes a check or stays silent. What counts as learned is
what a **fresh session of the student model** does on unseen variants of the task with only that package. Their
controls differ in who writes and when advice comes: the teacher writes the package itself (expert authoring); the
student works alone and the teacher comments once at the end of each round (post-hoc).

## Data and protocol
- 35 task families, 408 executable cases (systems, services, data, science, finance, office); the main cohort
  is 22 families and 155 held-out cases, chosen to have room for improvement. Private
  programmatic checks score each case; utility is the share of checks passed, averaged by family.
- One case per family is practised on, with a public text saying what may vary; the rest are held out.
  Teaching and both controls run three rounds; a fresh session tests the package on the practice case after each.
- Qwen3.7 Plus student with Qwen3.7 Max teacher, 3 acquisition runs per family; DeepSeek and Kimi pairs on 10
  families, one run. 95% intervals resample families.

## Reported numbers (selected)
- Main cohort, utility on 0-100: no package 72.3; teacher writes it 72.8; comments afterwards 74.8; teaching during
  practice 80.1. During against afterwards: 5.3 points (interval 2.3 to 9.1), with 21% fewer acquisition tokens. The
  gains of the first two over no package have intervals that include zero.
- Cases passed in full: 32.5% with no package, 40.4% with either of those two, 49.5% teaching during practice.
- Gain over no package on the shared families (Qwen, DeepSeek, Kimi): during +4.1, +3.1, +8.2; teacher writes +1.1,
  +1.2, +5.8; afterwards -0.7, +0.5, +4.1.
- The share of reviews with a lesson fell from 73% in round one to 16% in round three. Reviewing only when an open
  question changed kept utility (80.5) with 62% fewer teacher tokens.

## Discrepancies
- "Teacher writes it" beats "comments afterwards" on the shared families but loses to it on the main cohort (72.8
  against 74.8), and every interval for that difference includes zero: the order is not settled. The interleaved
  protocol leads in both, but on the shared families its lead over "teacher writes it" also has intervals that
  include zero, in all three pairs.
- The limitations say the study compares whole protocols: the teacher's presence, the timing of reviews and the issue
  structure are not separated. The two extra model pairs have one run each.
- The untaught score is high (72.3) because it counts partial checks; only 32.5% of cases are passed in full. Still,
  much of each task is doable untaught, unlike an invented rule.

## What it means for us
- The closest published relative of teach-skill: a held-out, programmatically graded test by a fresh session that
  holds only what the student wrote. `sota/teach-skill.md` gaps 1 and 2 are narrowed accordingly.
- A package the teacher wrote was worth little on the main cohort (+0.5; +1.1 to +5.8 on the shared families), and the
  same expertise during practice was worth more. Test: the same teacher turns before, during or after the
  student's own tries on a practice pad.
- Large student models with tools: whether a 4B model gains the same way is open (see
  [Liu 2026](liu-2026-student-aware-teaching.md), where the smallest students gained nothing).
