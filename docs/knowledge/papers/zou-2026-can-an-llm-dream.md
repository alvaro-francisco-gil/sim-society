# Can an LLM dream? Testing the overfitted brain hypothesis on an agent with text memory (Zou, 2026)
- **Link:** https://arxiv.org/abs/2611.21648 | **Read:** full text with appendices | **Date read:** 2026-12-29
- **Licences:** paper CC BY 4.0; code and data github.com/EricJujianZou/llm-dream (MIT per its repo; not run)
- **Task:** minds (the closest test of dreaming on an agent whose memory is text)

## What they compute (in our terms, not theirs)
An assistant (Claude Opus 5.5, fixed weights) rewrites its text memory every night for ten nights from the day's
transcript, under a size limit. Before the rewrite, a share of the transcript is distorted, as
[hoel-2021](hoel-2021-overfitted-brain.md) says dreams do. Does the distorted night make it better at new tasks?

## Data and protocol
Three ten-day histories built from LongMemEval chats, 130,000 tokens a day. Ten conditions: no rewrite, clean rewrite, and
5, 10, 20 or 40% of turns distorted, either with plausible wrong details or with random text (Moby-Dick). 30 runs. Recall: 84
answerable questions per history. Transfer: 12 facts about the user that should change how it helps, each on a similar and a different task. Graded by models (two agree on 93.6%).

## Reported numbers (selected; mean and SD over three histories)
- Final recall: no rewrite 14 ± 4%, clean rewrite 76 ± 5%, 40% wrong details 60 ± 4%, 40% random text 76 ± 3%.
- Transfer to different tasks: clean 53 ± 17%, distorted conditions 36 to 44%, no rewrite 8 ± 14%. No distortion beat the clean night.
- When some copies of an answer were given wrong details and at least one stayed right, it answered 40% correctly, against 75% after a clean night.
- Random text was noticed and left out: 112 notes flagging it in the one run counted. Wrong details were stored as fact; one such note.
- Cost: 20,323 calls, about 1,990 USD at list price.

## Discrepancies
- Three histories and 12 transfer facts each: SDs of 5 to 27 points. A modest benefit would not show; the author says so.
- "No rewrite" keeps only the latest turns under the limit, so it is a weak floor: it shows that selecting matters, not that sleeping does.
- Their check against a published sleep-time result got no gradable answer on 4 to 5 in 10 problems.
- One author, a preprint; the arXiv number is from November and the listing says submitted 14 October 2026.

## What it means for us
- **The most direct evidence against the scenes,** on a mind built like ours: text memory, fixed weights. Expect no gain from scenes on a
  strong model until shown, and plan for a null.
- **It is not our tool.** They corrupt the record the memory is written from, unmarked. We leave the episodes as they were and add scenes
  marked as not having happened. The result is thus mainly a warning: **a plausible false detail is worse than nonsense**, since it is kept as fact.
  Our scenes are plausible by design, made of the world's own names. So: never let a scene be stored unmarked, count insights that state something
  only a scene contains, and compare `keep: "faint"` with `"nothing"`.
- **Supports the nightly rewrite as such**: clean 76 against 14. The gain is in choosing what to keep.
- **Where it could still work, by the author's account:** a learner whose knowledge comes from its days (weights trained on them), or an invented world
  that contradicts common sense. We have both: generations (`docs/generations.md`) and exams on invented rules (`docs/exam.md`). A small open model may also be less able to tell a dream from a day, for better or worse.
- **Protocol to copy:** the same histories under every condition, and transfer to a similar and to a different task reported apart. Use more than three histories.
