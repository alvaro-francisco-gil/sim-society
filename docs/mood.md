# Mood and energy as state

Whether mood spreads between agents who are together, measured from what they report, not assumed.

## In a scenario

```json
"mood": { "every": 30, "visible": true }
```

Any scenario can have it, in text or Minecraft, or take it with `--set 'mood={"every":15,"visible":true}'`.

- **Reports.** Every agent answers a survey probe (`src/sim/probes.ts`), with the reserved id `mood`:
  "How much energy and good mood do you have right now?", 1 to 5, with a reason.
  - It is asked at the start (`atStart`) and every `every` seconds, at the agent's next step.
  - The answer is out of turn: nobody else sees it, it costs no step, and it stays out of memory.
  - Reports go to `probe` events and `probes.csv` like any probe.
  - `question` and `agents` change what is asked and of whom. No other probe may use the id `mood`.
- **Visible.** With `visible`, the players an agent sees are shown with how they look, from their last
  report ("Ana (3 m, looks tired)"):
  - 1: exhausted
  - 2: tired
  - 3: calm
  - 4: lively
  - 5: full of energy

  Only reports made strictly before the moment are shown, so branch replay stays exact. The look is
  also in the logged observation. Without `visible`, mood is reported but nobody sees it: the control.

## Contagion, read from the log

`src/analysis/mood.ts`, in `analysis.json` as `mood`, and on the run's console line.
- **Samples.** For each pair of consecutive reports by one agent, take the change against the gap
  between its neighbours' last reported mood and its own.
  - Neighbours are the agents it saw within 5 blocks in between: the judge's co-presence distance.
- **The signal** is the correlation `r` of gap and change.
- **The baseline.** Moods drift back toward an agent's usual level whatever its company, and that
  alone correlates gap and change. So `r` is set against the same samples with each neighbour set
  replaced by as many agents drawn at random. The baseline gives the mean, a 95% interval, and `share`:
  how many of 500 shuffles reached `r`.
- **Reading it.** Contagion is `r` above the baseline's interval, not `r` above zero.

## First plumbing check (2026-12-08; a test, not an experiment, no record)

Qwen3-4B on `scenarios/diffusion.json` with homes 6 blocks apart, hearing within 8 and visible mood every
15 s (run `20261208-091540-diffusion-text-openai-s0-309a`):
- **The reports.** 96 reports, all usable, all between 3 and 5: 50 threes, 31 fours and 15 fives.
  Never below "calm".
- **The looks.** They reached the prompts: 1,952 sightings carried one.
- **The analysis.** 39 samples gave r 0.32, inside the shuffled-pairs baseline (0.34, interval 0.21
  to 0.46). That is no sign of contagion, as expected from a run this short and reports this narrow.

A 4B model's reports use only the top half of the scale. That is the first thing to check about a
reporter, before the analysis can mean anything.
