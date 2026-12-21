# Lean prompts: the same agent for fewer tokens

**Status:** ongoing (Álvaro, 2026-12-21: "keep iterating this experiment until we understand how to make the best use
of the model tokens and also we make it easier for humans ... feel free to keep running experiments").
**Next:** step 2, the text-twin check (step 1, `mind.history`, is built).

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
remembering fewer steps costs; memorySteps 3 cut tokens a call by only ~18% (3,045 against ~3,700), because
`promptChars`, not memorySteps, was the limit.

## Steps

1. **History as changes.** `mind.history: "whole" | "changes"` (default `"whole"`, so earlier scenarios and runs keep
   their meaning). With `"changes"`, a remembered observation keeps only the lines that differ from the observation
   before it, and always the last result, Heard and Seen; a line left out is said once ("unchanged: Rooms, Money,
   ..."). The current observation stays whole. campus-life uses `"changes"`. Unit tests on the rendering.
2. **The check (tests only).** A text-twin probe, history whole/changes × seeds 0, 1: input tokens a call and a
   run, quests per team, wasted turns, meals and class arrivals. Then one Qwen Minecraft run. Keep `"changes"` for
   campus-life if quests and arrivals hold within the seeds' spread.
3. **Repeated notes.** 100 of 136 wasted turns in run 170102 were notes already written (the notebook also fills with
   near-duplicates). Measure how many notes restate the Project line or another note, then decide between a stricter
   near-duplicate check and fewer reasons to note (what the Project line already carries).
