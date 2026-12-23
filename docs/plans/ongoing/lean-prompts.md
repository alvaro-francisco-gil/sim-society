# Lean prompts: the same agent for fewer tokens

**Status:** ongoing (Álvaro, 2026-12-21: "keep iterating this experiment until we understand how to make the best use
of the model tokens and also we make it easier for humans ... feel free to keep running experiments").
**Next:** the round Álvaro reopened on 2026-12-22, as tests only (he had closed it earlier that day: "just finish what
we started"), has settled (2026-12-23, below); what is left of it is "told" alone. Also unrun: the memory-changes grid (`mind.history` "changes" × memorySteps 1 and 3),
cut off twice by low RAM.

## The reopened round: a score, written before its first run (2026-12-22)

- **Setting.** campus-life in the text twin, Qwen3-4B-AWQ, one day without the presentation day (`days.count=1`,
  `days.presentation=false`): three days took every team to the last quest, so quests could tell nothing apart. The
  first grid checks that one day leaves them room (mean quests between 3 and 18 of 21, and seeds that differ).
- **Score.** Wasted turns, as a share of all turns (`pnpm probe` prints it). Lower is better.
- **What it must not cost**, against the baseline on the same seeds: mean quests done, class arrivals and meals each
  at most 1 lower.
- **Search.** Seeds 0 to 3, the same day and budget for every variant, one change at a time from the setting kept so
  far. Kept if the share falls by 1.5 points or more on average and on at least 3 of the 4 seeds, and nothing above is
  broken; else undone.
- **Settling.** What is kept at the end runs against the baseline on seeds 100 to 105, which the search never sees. It
  wins if the 95 % interval of the seed-by-seed difference is below zero and nothing above is broken.
- Every run goes in docs/test-log.md. The score and `src/judge/` do not change during the round.
- **A limit known beforehand.** Taking the `note` action away removes its wasted turns by definition; where the freed
  turns went (walks, useful actions) is read beside the score.

### So far (2026-12-22, seeds 0 to 3; every run in docs/test-log.md)

| Setting | Wasted | Quests of 21 | Class of 9 | Meals of 9 | Tokens a call | By the rule |
|---|---|---|---|---|---|---|
| the start | 12.5% | 11.3 | 8.8 | 8.5 | 3,620 | |
| notes beside | 11.1% | 12.8 | 9.0 | 8.3 | 3,621 | undone: 1.4 points, 1.5 asked |
| memorySteps 1 | 20.9% | 8.3 | 8.8 | 8.3 | 2,058 | undone |
| notes beside and `mind.wastedTurns` "told" | 7.9% | 13.0 | 9.0 | 8.0 | 3,672 | kept, as a pair |

- The pair came about by a miscount, since corrected, that had kept notes beside; "told" alone has not been tried.
- One remembered step, which cost nothing over three days (below), costs quests over one: three days took every team near the ceiling.
- These runs lost 80 to 553 turns a setting to replies that could not be read, all for one stray quote. The reader now mends it, so
  later runs are not comparable with these, and the settling runs start and pair afresh.

### Settled (2026-12-23, seeds 100 to 105, 6 runs a setting)

| Setting | Wasted | Quests of 21 | Class of 9 | Meals of 9 | Turns a run | Tokens a call |
|---|---|---|---|---|---|---|
| the start | 12.2% | 12.3 | 8.5 | 8.3 | 793 | 3,618 |
| notes beside and "told" | 7.9% | 11.7 | 8.7 | 8.2 | 719 | 3,648 |

- **The pair wins by the rule:** -4.3 points [-6.3, -2.3], down on 6 of 6 seeds, nothing broken on average.
- **The win is the limit known beforehand:** all of it is note turns that no longer exist. Without notes the share is 7.2% at the
  start and 7.9% kept, and the turns that did something are as many. No more gets done, and a call costs the same.
- On these seeds "told" moved the waste more than it cut it: fewer tries to gather where nothing is near, more shelf reads that
  taught nothing. The fall it showed on seeds 0 to 3 (walks to the room one is in) did not come back.
- campus-life keeps its settings: the pair makes agents tidier, not more able. Both stay as settings.
- **Next:** "told" alone on seeds 0 to 3 with a new start beside it, if a later round wants to know what it does by itself. A
  score that notes cannot move (wasted turns among those that are not notes) should be written first.

Step 2's Qwen Minecraft run: run 20261222-000136 (history "changes") against run 20261221-175824 (whole, same code
otherwise): 3,856 input tokens a call against 4,061 (−5%), quests 2/3/4 against 3/3/4, class arrivals 23/27 against
19/27, canteen 22/27 against 17/27, wasted turns 9% against 10%. One run each: it holds in Minecraft for this model.

Step 3's check (text twin, history "changes", memorySteps 8, seeds 0 / 1, 2026-12-22):

| mind.notes | Quests done of 21 | Note turns | go_to_room turns | Wasted turns | Notes kept | Tokens a call |
|---|---|---|---|---|---|---|
| action | 20 / 21 | 15% / 14% | 23% / 29% | 12% / 15% | (as actions) | 3,611 / 3,536 |
| beside | 20 / 21 | 0 / 0 | 39% / 40% | 13% / 14% | 82 / 54 written, 366 / 435 refused | 3,577 / 3,405 |

Notes beside an action removed the note turns, but for this model the turns freed went to walking into rooms (most
"already there" or "nothing new"), and the share wasted stayed the same: the waste is how the model fills a turn
with nothing to do, not the note action. Most notes beside were refused as the notebook was put away for writing
the same again. Quests reached the ceiling in both, so they cannot tell the two apart; campus-life stays "action".

**Recounted 2026-12-22.** Every "tokens a call" in this plan is over the calls that logged their tokens; the figures first
written also counted unusable replies as calls without tokens, which made "changes" look cheaper than it is (a fifth less a
call; 14% as recounted, 5% in Minecraft). A whole run's tokens are that average times its calls. Unreadable replies (the stray
quote) came mostly with "changes": 251 and 66 in its two runs of the table below, 22 and 18 with "whole".

## Where the tokens go

Qwen campus-life in Minecraft, run 20261221-170102: 1,283 model calls, 5.1 M input tokens (about 4,000 a call) and
26 k output tokens (about 20 a call). A call is filled to `mind.promptChars` (15,000) almost every time. A logging
proxy in front of vLLM (text twin, one day, memorySteps 8) showed one call's characters:

| Part | Characters | Share |
|---|---|---|
| System prompt (persona, situation, brief, notebook, actions) | ~3,500 | 27% |
| Eight remembered steps (each a whole observation and the action) | ~8,500 | 65% |
| The current observation | ~1,000 | 8% |

Most of a remembered observation repeats the one before it: Rooms, Money, Hunger, Project, Players and Inventory
lines are the same from step to step. The probe `memory-grid.json` (memorySteps 8/3/1, text twin) measures what
remembering fewer steps costs (Qwen, text twin, seeds 0 and 1, 2026-12-21):

| memorySteps | Input tokens a call | Calls a run | Quests done (3 teams) | Wasted turns | Class / canteen arrivals of 27 |
|---|---|---|---|---|---|
| 8 | 4,070 / 4,036 | 2,792 / 2,951 | 16 / 17 | 13% / 18% | 26, 25 / 17, 21 |
| 3 | 3,078 / 3,005 | 2,161 / 2,614 | 14 / 11 | 11% / 16% | 23, 24 / 19, 23 |
| 1 | 2,030 / 2,162 | 3,525 / 3,882 | 19 / 15 | 13% / 15% | 27, 27 / 26, 27 |

One remembered step halves a call and lost nothing on two seeds: quests as many, every arrival made. Shorter calls
answer sooner, so the same three days hold a third more turns. memorySteps 3 sat between and looked worst, within
two seeds' noise.

`mind.history` whole against changes (`history-grid.json`, memorySteps 8, Qwen3-4B-AWQ, text twin, seeds 0 and 1,
2026-12-21, PR #96; the two "whole" runs shared vLLM with the memory-grid probe for most of their time):

| history | Input tokens a call | Input tokens a run | Calls a run | Quests done (3 teams) | Gathered | Wasted turns | Meals handed of 27 | Class arrivals of 27 |
|---|---|---|---|---|---|---|---|---|
| whole | 4,122 / 4,080 | 13.8 M / 13.7 M | 3,360 / 3,358 | 15 (6, 6, 3) / 19 (7, 5, 7) | 306 / 165 | 14% / 15% | 23 / 26 | 24 / 25 |
| changes | 3,562 / 3,502 | 11.2 M / 10.2 M | 3,140 / 2,909 | 21 (7, 7, 7) / 21 (7, 7, 7) | 169 / 165 | 12% / 12% | 25 / 25 | 27 / 26 |

Changes cut a call by 14% and a run by 22%, and lost nothing on two seeds: every team finished
all seven quests, arrivals and meals as many or more, fewer wasted turns. The prompt still fills toward
`promptChars`, now with more of the eight remembered steps in it. For this model on campus-life, `"changes"` is the
working default; `"whole"` stays a setting, chosen again when the model changes.

## How to read this plan

This is learning, not settling (Álvaro, 2026-12-21: "i want to learn, i dont want to take definitive decisions, maybe
at some point we use bigger models and we decide we want to keep more of the history"). Every result here is for
Qwen3-4B-AWQ on campus-life and holds for that model only. Each lever stays a scenario setting (`mind.memorySteps`,
`mind.history`, `mind.promptChars`) and nothing is removed; a scenario's values are a working default for tests on
this GPU, chosen again when the model changes. The measurements are kept here as a table per model.

## Steps

1. **History as changes.** `mind.history: "whole" | "changes"` (default `"whole"`, so earlier scenarios and runs keep
   their meaning). With `"changes"`, a remembered observation keeps only the lines that differ from the observation
   before it, and always the last result, Heard and Seen; a line left out is said once ("unchanged: Rooms, Money,
   ..."). The current observation stays whole. campus-life uses `"changes"`. Unit tests on the rendering.
2. **The check (tests only).** A text-twin probe, history whole/changes × seeds 0, 1: input tokens a call and a
   run, quests per team, wasted turns, meals and class arrivals. Then one Qwen Minecraft run. campus-life's working
   default is the cheapest setting whose quests and arrivals hold within the seeds' spread, for this model.
3. **Notes beside an action.** A note is 14–17% of all turns, and its refusals ("already written", "restates") most
   of the wasted ones (79 of 117 in Qwen Minecraft run 20261221-175824). Read, the notes are a diary: "we are in the
   library for the presentation day, we need to follow Tomas" each stop of the tour, "maybe we can make some tools" four
   times; the model narrates in them. A setting `mind.notes: "action" | "beside"` (default `"action"`): with
   `"beside"`, any action may carry `"note": "..."`, written to the notebook under the same checks (already written,
   restates), and the turn is spent on the action; the `note` action is not offered. Measured the same way, text twin,
   seeds 0 and 1: notes written and kept, wasted turns, quests, arrivals, tokens. A learning probe for this model, not a
   choice made for good.
