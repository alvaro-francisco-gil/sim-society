# EducationQ: Evaluating LLMs' Teaching Capabilities Through Multi-Agent Dialogue Framework (Shi, 2025)
- **Link:** https://aclanthology.org/2025.acl-long.1576 (arXiv 2504.14928) | **Read:** full text (arXiv HTML v2/v3) | **Date read:** 2026-12-04
- **Licences:** paper CC BY-SA 4.0; code at github.com/SunriserFuture/EducationQ (licence not checked); questions from GPQA and MMLU-Pro under their own terms
- **Task:** teach-skill (the protocol we mirror); academy (as the one-to-one baseline it says it cannot model)

## What they compute (in our terms, not theirs)
A teaching benchmark with three LLM roles. A fixed **student** model sits a multiple-choice **pre-test**; a **teacher**
model (the one under test) then holds a five-round dialogue with the student about each question, seeing the question,
the student's reasoning and whether the student was right, but never the answer options; the student then sits a
**post-test** with its own pre-test reasoning and the dialogue in context. The score is the teacher's effect on the
student: **Absolute Learning Gain (ALG)** = post-test accuracy minus pre-test accuracy. Three secondary numbers:
**PNIR** (questions the teacher made worse ÷ questions it made better; lower is steadier), **CSS** (spread of gains
across subjects), **UIC** (questions only this teacher improved). A separate **evaluator** model (GPT-4o) rates
dialogues on 1–10 scales over 17 pedagogical dimensions and picks the better of two teachers; those ratings are used to
explain gains, not to score them.

Learning here is **in-context**: the post-test answer is produced with the lesson in the prompt. Nothing persists.

## Data and protocol
- 1,498 questions (GPQA and a stratified MMLU-Pro sample), 13 disciplines, 10 difficulty levels set by baseline
  accuracy. Pre- and post-test follow each benchmark's official protocol.
- Student: Llama 3.1 70B Instruct, one fixed model, no personas. Student ablation (Qwen 2.5 72B, Mistral Nemo 12B)
  kept teacher rankings.
- Interaction: question by question, 5 rounds, ~150 tokens per teacher turn (ablated: 250 tokens or 10 rounds added
  nothing; 70–100 tokens hurt).
- Content boundary: teacher never sees options; student never sees its pre-test correctness; student keeps the full
  question.
- 14 teacher models via provider APIs; two repeated runs of three teachers on GPQA-main to check stability.
- Human check: 50 pairwise expert judgements vs the evaluator's choice.

## Reported numbers (selected)
- Best teacher overall: Llama 3.1 70B Instruct, mean ALG about 11 points over all 1,498 questions (up to about 24 in one
  subject); Gemini 1.5 Pro second at about 7.5. Teaching rank did not follow general benchmark rank or size.
- The abstract's "up to 12.63%" is one cell of the student ablation on GPQA Diamond (198 questions): Llama 70B teaching
  a Llama 70B student, 47.0 → 59.6. With a Mistral Nemo student the same teacher gained about 4.5.
- Repeat runs differed by at most about 0.2 points of ALG on GPQA-main (448 questions).
- PNIR for the best teacher: 36 questions made worse against 200 made better (0.18).
- Evaluator vs human experts: same choice in 39 of 50 pairs (78%).

## Discrepancies
- The headline gain is a model teaching **itself** (same weights as student). The best teacher overall is also the
  student's own model. A same-model advantage is not separated from teaching skill.
- One student, no confidence intervals in the main table; per-subject gains rest on small question counts.
- The post-test keeps the dialogue in context, so "learning" cannot be told apart from being handed hints at test
  time; the content boundary limits but does not remove this.

## What it means for us
- Mirror the **shape**: solo pre-test → bounded teaching interaction → solo post-test; ALG as the headline, PNIR as the
  harm count; evaluator ratings only as explanation. In Minecraft the **world grades** the post-test (the build exists
  or the chest opens), which removes the MCQ protocol and the LLM judge from the score.
- Mirror the **content boundary** in our terms: the teacher cannot do the task for the student (solo post-test in a
  fresh copy of the world), and the student cannot see a key.
- Decide where learning lives: EducationQ's is the context window. Ours should be an explicit notebook carried into
  the post-test, so "what was learned" is inspectable (engine addition 2).
- Fix what they leave open: cross-family teacher/student pairs (never only self-teaching), several students with
  profiles, group teaching (their stated limitation: one-to-one only), confidence intervals over seeds.
- Directions it suggests: see `sota/teach-skill.md` gaps.
