# State of the art: teach-skill

**The task.** A teacher agent teaches student agents a hidden procedure in Minecraft; each student then attempts it
alone in a fresh copy of the world, and the world grades the attempt. Learning gain = solo post-test minus solo
pre-test. Last updated 2026-12-04.

## Method families

| Family | Who learns, how | How learning is graded | Best reported numbers (protocol) | Digest |
|---|---|---|---|---|
| Text tutoring benchmark | A fixed LLM student, in context (the lesson is in the post-test prompt) | MCQ post-test under the source benchmark's protocol | Mean ALG about 11 points over 1,498 GPQA/MMLU-Pro questions, best teacher Llama 3.1 70B with a Llama 3.1 70B student; 12.6 on GPQA Diamond (198 questions) for the same pair; one student model, no intervals | [EducationQ](../papers/shi-2025-educationq.md) |
| Simulated classroom with real learners | Human students, with LLM teacher and peers | Practitioner quizzes; FIAS interaction coding; CoI survey | No control condition; removing peer agents shortened human talk | [SimClass](../papers/zhang-2024-simclass.md) |
| Profiled simulated students | LLM students given knowledge components or knowledge and motivation levels | Agreement with profile; correlation with real students on MCQs | Behaviour within 5% (knowledge) and 10% (motivation) of the assigned level (abstract) | [Generative Students](../papers/lu-2024-generative-students.md), [TeachTune](../papers/jin-2025-teachtune.md), [review](../papers/marquezcarpintero-2025-simulated-students-review.md) |
| Learning by teaching | The teacher model, from students' feedback | Teacher's own reasoning accuracy | Gains reported, abstract only | [LbT](../papers/ning-2024-learning-by-teaching.md) |
| Embodied knowledge-split collaboration | Agents who must tell each other what only they know | Task success checked in Minecraft | Up to 15% drop when agents must communicate detailed plans (abstract) | [MINDcraft](../papers/white-2025-mindcraft.md) |
| Self-taught embodied skills | One agent, from the world, into a code skill library | Items and milestones in Minecraft; reuse in a new world | 3.3× items, up to 15.3× faster tech tree than prior best (abstract) | [Voyager](../papers/wang-2023-voyager.md) |

None of these numbers is comparable with ours: different tasks, graders and students. EducationQ's protocol is the
one we mirror; its numbers are context, not a baseline.

## Protocols worth copying
- EducationQ's shape: solo pre-test, bounded interaction (5 rounds, short teacher turns), solo post-test; ALG as the
  headline; **PNIR** (made worse ÷ made better) as the harm count; an LLM evaluator only to explain gains.
- Its content boundary: the teacher cannot hand over the answer. Ours: the teacher cannot act in the student's test
  world, and the test world is a fresh copy.
- Profiles as knowledge components (mastered / confused / unseen), checked for fidelity before use.

## Gaps (where we can contribute)
1. **No world-graded teaching benchmark exists.** Teaching studies grade with MCQs or model judges; Minecraft studies
   grade tasks but not teaching. A learning gain the world measures is new.
2. **Learning lives in the context window** in EducationQ; nobody separates "learned" from "given hints at test time".
   A notebook carried into a fresh world, with the dialogue removed, separates them.
3. **Self-teaching confound**: EducationQ's best results pair a model with itself. Cross-family teacher/student pairs
   are untested.
4. **One-to-one only**: group teaching, peer teaching and learning-by-teaching in the same world are open.
5. **Explaining procedures is hard for current models** (MINDcraft): which channel works best (telling, writing a
   manual, demonstrating with the body) is an open question only an embodied setting can ask, since only there can a
   teacher show instead of tell.
