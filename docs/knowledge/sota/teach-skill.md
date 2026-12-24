# State of the art: teach-skill

**The task.** A teacher agent teaches student agents a hidden procedure in Minecraft; each student then attempts it
alone in a fresh copy of the world, and the world grades the attempt. Learning gain = solo post-test minus solo
pre-test. Last updated 2026-12-22.

## Method families

| Family | Who learns, how | How learning is graded | Best reported numbers (protocol) | Digest |
|---|---|---|---|---|
| Text tutoring benchmark | A fixed LLM student, in context (the lesson is in the post-test prompt) | MCQ post-test under the source benchmark's protocol | Mean ALG about 11 points over 1,498 GPQA/MMLU-Pro questions, best teacher Llama 3.1 70B with a Llama 3.1 70B student; 12.6 on GPQA Diamond (198 questions) for the same pair; one student model, no intervals | [EducationQ](../papers/shi-2025-educationq.md) |
| Simulated classroom with real learners | Human students, with LLM teacher and peers | Practitioner quizzes; FIAS interaction coding; CoI survey | No control condition; removing peer agents shortened human talk | [SimClass](../papers/zhang-2024-simclass.md) |
| Profiled simulated students | LLM students given knowledge components or knowledge and motivation levels | Agreement with profile; correlation with real students on MCQs | Behaviour within 5% (knowledge) and 10% (motivation) of the assigned level (abstract) | [Generative Students](../papers/lu-2024-generative-students.md), [TeachTune](../papers/jin-2025-teachtune.md), [review](../papers/marquezcarpintero-2025-simulated-students-review.md) |
| Teaching during practice, tested by a fresh session | A student agent writes its own notes while a stronger model comments every few actions | Programmatic checks on unseen variants, by a new session holding only the notes | Utility 80.1 of 100, against 72.8 when the teacher writes the notes, 74.8 when it comments afterwards, 72.3 untaught (22 families, 155 cases, Qwen3.7 pair) | [Socratic Skill Learning](../papers/zhu-2026-socratic-skill-learning.md) |
| Teacher with a model of its student | A fixed student agent given short written procedures | Programmatic checks on held-out tasks, teacher gone | 86.5% against 81.0% for a teacher without the student model and 75.0% untaught (four runs); Qwen3-1.7B gained nothing from any teacher | [Student-Aware Teaching](../papers/liu-2026-student-aware-teaching.md) |
| Teaching against reading | Qwen2.5-7B, in context | Exam questions the teacher never saw | Maths: untaught 60.5, the text alone 64.9, taught 66.5-68.2; giving the teacher worked problems cut its gain | [TeachBench](../papers/li-2026-teachbench.md) |
| Split information in a group | Each member votes alone, on the same question and with the whole talk in view | Multiple choice solvable only with every member's fact | 30.1% after discussion against 80.7% for one agent with all the facts (65 tasks, 15 models) | [HiddenBench](../papers/li-2025-hiddenbench.md) |
| Learning by teaching | The teacher model, from students' feedback | Teacher's own reasoning accuracy | Gains reported, abstract only | [LbT](../papers/ning-2024-learning-by-teaching.md) |
| Embodied knowledge-split collaboration | Agents who must tell each other what only they know | Task success checked in Minecraft | Up to 15% drop when agents must communicate detailed plans (abstract) | [MINDcraft](../papers/white-2025-mindcraft.md) |
| Self-taught embodied skills | One agent, from the world, into a code skill library | Items and milestones in Minecraft; reuse in a new world | 3.3× items, up to 15.3× faster tech tree than prior best (abstract) | [Voyager](../papers/wang-2023-voyager.md) |

None of these numbers is comparable with ours: different tasks, graders and students. EducationQ's protocol is the
one we mirror; its numbers are context, not a baseline.

## What the field suggests about each way of teaching

Hypotheses for our tests, not findings. "People" are effect sizes from meta-analyses in classrooms and laboratories: they
say what to try, never what an agent will do.

| Factor | Models | People |
|---|---|---|
| Rule told at once, or over a conversation | The same instruction cut into turns: 39% lower on average, mostly less reliable; restating it all at the end recovers part ([Laban](../papers/laban-2025-lost-in-conversation.md)) | - |
| Rule told, or examples to infer it from | The true rule beats examples alone on invented functions (GPT-4-turbo 96% against 30%); stating a rule and applying it come apart ([Liu 2024](https://arxiv.org/abs/2404.03028), main text read) | Worked examples g = 0.48 in maths; asking for self-explanations as well lowered it ([Barbieri 2023](https://doi.org/10.1007/s10648-023-09745-1), abstract read) |
| Finding the rule by trying | Qwen3-8B without thinking finds 6% of hidden rules in 45 tries ([Jhaveri](../papers/jhaveri-2026-failing-to-falsify.md)) | - |
| Feedback on tries | Qwen3-4B corrects itself as often after irrelevant comments as after aimed ones, on maths it already knows ([Do](../papers/do-2026-misconception-faithfulness.md)); in maths prompts, a wrong answer beside the right one worked better without an explanation than with one in 88% of cases, models of 35B and up ([Alazraki 2025](https://arxiv.org/abs/2502.08550), to section 4 read); no reliable gain from a model's own feedback in general tasks, gains with reliable outside feedback ([Kamoi 2024](https://arxiv.org/abs/2406.01297), introduction read) | Reward or punishment d = 0.24, right/wrong 0.46, information-rich 0.99 ([Wisniewski 2020](https://doi.org/10.3389/fpsyg.2019.03087), results read) |
| Tests during learning | - | g = 0.50 overall, 0.095 against other elaborative activities, not clearly above zero (p = .062) ([Yang](../papers/yang-2021-classroom-quizzing.md)) |
| Questions before teaching | - | g = 0.54 for what was asked, 0.04 for the rest ([St. Hilaire 2024](https://doi.org/10.3758/s13423-023-02353-8), abstract read) |
| Parts split among peers | Groups fail to say what only they know; made to state it first, GPT-4.1 goes from 4% to 93% and Gemini 2.5 Flash from 17% to 98% on 18 tasks ([HiddenBench](../papers/li-2025-hiddenbench.md)) | Jigsaw g = 0.77, but 0.33 (interval includes 0) in samples over 102 ([Cochon Drouet 2023](https://doi.org/10.3389/fpsyg.2023.1216437), results read); five randomised experiments found no benefit ([Stanczak 2022](https://doi.org/10.1037/edu0000730), abstract read) |
| Peers | - | Peer interaction g = 0.40; 0.61 when told to agree on an answer, 0.17 when not ([Tenenbaum 2019](https://kclpure.kcl.ac.uk/ws/files/118571156/How_Effective_is_Peer_TENENBAUM_Publishedonline19October2019_GREEN_AAM.pdf), results read) |
| Students per teacher | - | Tutoring 0.43, 0.41, 0.30 and 0.34 SD at 1, 2, 3 and 4 students, differences not significant ([Kraft 2024](https://doi.org/10.26300/zygj-m525), ratio section read) |
| Stakes | Tips and threats: no general effect on benchmarks ([Meincke 2025](https://arxiv.org/abs/2508.00614), abstract read) | High 0.44, low 0.48, not different ([Yang](../papers/yang-2021-classroom-quizzing.md)) |

## Protocols worth copying
- EducationQ's shape: solo pre-test, bounded interaction (5 rounds, short teacher turns), solo post-test; ALG as the
  headline; **PNIR** (made worse ÷ made better) as the harm count; an LLM evaluator only to explain gains.
- Its content boundary: the teacher cannot hand over the answer. Ours: the teacher cannot act in the student's test
  world, and the test world is a fresh copy.
- Profiles as knowledge components (mastered / confused / unseen), checked for fidelity before use.
- The rule as text, with no teacher, as the control a teacher must beat (TeachBench), and a practice control that spends
  the same turns on something else useful (Yang).
- Feedback conditions carry a misaimed-comment control (Do), so a second try is not mistaken for a lesson.

## Gaps (where we can contribute)
1. **No teaching benchmark graded by an embodied world, and none on an invented rule.** Two 2026 studies already grade
   taught agents with programmatic checks on held-out tasks (Socratic Skill Learning, Student-Aware Teaching), so
   "graded by outcome" alone is no longer new. Their tasks are partly solvable untaught (32.5% of cases passed in full in one, 75% success in the other); a rule no model
   can know starts at chance.
2. **Learning lives in the context window** in EducationQ and TeachBench, where the dialogue is still there at the test.
   The two studies above separate them with a fresh session that holds only written notes, as our notebook does; what
   is open is **which way of teaching puts the right thing in the notes**, with everything else fixed.
3. **Self-teaching confound**: EducationQ's best results pair a model with itself. Cross-family pairs now exist, always
   a stronger model teaching a weaker one; equals teaching equals, as in an academy, is untested.
4. **One-to-one only**: group teaching, peer teaching and learning-by-teaching in the same world are open. HiddenBench
   grades each member's own vote, but on the same question and with the talk in view, not what each can do alone afterwards.
5. **Explaining procedures is hard for current models** (MINDcraft): which channel works best (telling, writing a
   manual, demonstrating with the body) is an open question only an embodied setting can ask, since only there can a
   teacher show instead of tell.
