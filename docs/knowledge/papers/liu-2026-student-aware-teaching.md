# Teaching the Harness: Student-Aware Skill Transfer for LLM Agents (Liu, 2026)
- **Link:** https://arxiv.org/abs/2611.13144 (v1) | **Read:** main text; appendices not read | **Date read:** 2026-12-22
- **Licences:** paper arXiv non-exclusive; code not checked
- **Task:** teach-skill (does a teacher who studies its student teach better; how small a student can be taught)

## What they compute (in our terms, not theirs)
A teacher model writes short procedures for a fixed student agent. In the **aware** condition it keeps a written
model of the student (success rates, guesses about why it fails) and tests those guesses with small probes; in the
**agnostic** condition it learns from its own failed runs by the same loop, with no student model or probes. A
procedure is kept only if it raises success on matched tasks. Then the teacher leaves and the student is tested
alone on new tasks.

## Data and protocol
- Five generated task suites (shell, inventory restocking, arithmetic, Python, file workflows), each task with a
  programmatic verifier; at most ten tool turns.
- Main pair: Claude Sonnet 5 teaching DeepSeek-V4-Flash, four runs, 60 held-out tasks run twice. Smaller students
  (Qwen3-1.7B, Qwen3-8B, Qwen2.5-3B and 7B) with local teachers.

## Reported numbers (selected)
- Held-out success, mean of four runs: untaught 75.0%, agnostic 81.0%, aware 86.5%.
- Qwen3-8B taught by Qwen3-14B: 38.3% untaught, 33.3% agnostic, 53.3% aware; taught by Qwen3-32B: 38.3, 45.0, 50.0.
  **Qwen3-1.7B stayed at 11.7% in every condition** and kept no learned procedure; Qwen2.5-3B barely moved.
- Strong students (GPT-5.4-Mini, Gemini-3.8-Flash, near 88% untaught) gained at most 5 points, and aware teaching did
  not beat agnostic.
- A teacher given a false picture of its student: none of 48 procedures passed the admission test.
- Delivery mattered as much as content: Qwen3-8B never picked a procedure from a menu (gain 0) and gained 15 points
  when the same library was put in its prompt; Qwen2.5-7B lost 14.2 points when given the whole library at once.

## Discrepancies
- "Aware teaching wins every primary run" includes a margin of 0.8 points in one run; margins range from 0.8 to 10.
- Aware teaching also gets probes, which are extra evidence about the student, so "a model of the learner" and "more
  observations" are not separated. The authors say no single control isolates it. Ablations are one run each, with
  their own baselines.

## What it means for us
- There is a floor: below some model size, teaching changes nothing. Before comparing ways of teaching, check that
  the best one moves this student at all (told against taught, `docs/model-check.md`).
- A teacher that **sees the student's attempt** before speaking is a condition worth having, against one that only
  talks. Its control is a teacher shown another student's attempt.
- A note the student never uses looks the same as a lesson that failed: log whether the notebook held the rule
  separately from whether the pad was right.
