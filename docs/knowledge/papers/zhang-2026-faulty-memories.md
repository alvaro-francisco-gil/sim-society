# Useful Memories Become Faulty When Continuously Updated by LLMs (Zhang, 2026)
- **Link:** https://arxiv.org/abs/2605.12978 (v2, 29 August 2026) | **Read:** main text, and appendices L.1 to L.5 (repeats, which step does the damage, delayed updates, context length); not the other appendices | **Date read:** 2026-12-29
- **Licences:** paper CC BY 4.0; code linked from the paper (not checked)
- **Task:** minds (what goes wrong when a model turns episodes into lessons again and again)

## What they compute (in our terms, not theirs)
An agent solves tasks, and a model rewrites what happened into short lessons after each batch. They follow how useful the lessons are as updates
pile up, against no memory and against simply keeping the raw episodes.

## Data and protocol
ALFWorld, ScienceWorld, WebShop, AppWorld and a stream of ARC-AGI puzzles whose types are known; several GPT, Claude and Qwen
models (Qwen3.5 4B to 27B among them) and seven published memory systems. Main puzzle runs: GPT-5.4, 400 steps, 50 held-out puzzles, ten repeats.

## Reported numbers (selected)
- Puzzle stream, GPT-5.4, ten runs: no memory 38.6 ± 3.6%, raw episodes 76.6 ± 3.1% (with solution code), lessons rewritten after every episode 43.2 ± 6.8%.
- What the update may do, same stream: rewrite in place 43.2%; only add 50.0%; add and delete, never rewrite 64.0%; only add, without seeing the old lessons 70.0%.
- Updating every 32 episodes ends at 59.0 ± 4.9%, against 43.2% for every one.
- Four frontier coding agents running their own memory all rise, peak, then fall by 10 to 22 points by step 400.
- Three failures: unlike episodes merged, the conditions under which a lesson holds dropped, and lessons fitted to a narrow run of examples.

## Discrepancies
- The abstract says GPT-5.4 *fails on* 54% of puzzles it had solved; the body says it falls *to* 54% (so fails on about 46%), 52.6% in the figure and 55.8 ± 7.1% over ten runs. Use the body.
- On that same set the one-pass memory stays near the ceiling in the figure (94.7%) but is 70.0 ± 7.8% over ten runs: much of the contrast shrinks when repeated.
- "Below no memory" holds in some settings, not in the ten-run puzzle average above (43.2 against 38.6).
- Raw episodes there are correct solutions in context. Our days are mostly noise, so raw will not be as strong for us.

## What it means for us
- **Supports the shape of our night:** episodes stay in the stream, insights are *added* and faded, never rewritten in place. Keep it so. Fading and
  dropping are the safe operations here; rewriting is the harmful one.
- **Turns against the nightly notebook rewrite** (`reflection` in `days`), which is their worst case once a day. When a run has both, the
  notebook may undo what the sleep adds. More passes over it are a fair control for the calls spent, and may hurt by themselves: read them as a condition, not as neutral.
- **Predicts rise, then decline.** Two or three nights cannot show it. Test a sleep over many nights and plot each one.
- **Insights: few, grouped, with their conditions.** Ask for them from moments that belong together and make each say when it holds. One
  question over a mixed night invites the merging they describe. "Also where things are not the same" pushes towards overgeneral lessons.
- **The missing control: raw replay.** Put the same replayed moments in the next day's prompt with no insights (`insights: 0`). If that does as well, the insight step earns nothing.
- Small Qwen models lose under streamed lessons too, so this is not only a frontier-model matter.
