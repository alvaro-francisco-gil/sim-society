# See how a population developed

**Priority:** high
**Gate:** none (approved by Álvaro 2026-12-09)
**Next:** build it (one PR, `Plan: population-view`)

**Goal.** Today a run has a replay (`pnpm sim view`) and all runs a table (`pnpm sim runs`), but nothing
shows a population *developing*: how money, knowledge, contact, mood, roles and items move over a long
run, and how a series of runs moves from one to the next. Build that, from what the log already holds.
No new judge numbers: the series are analysis (`src/analysis/`), never `src/judge/`.

## Within a run: the replay gets a section

`src/analysis/development.ts` reads a run's events once and cuts the run into windows: its days when it
has days (`day-N` phases), else equal windows (about 20, at a round length). Per window, for the
population and per agent:

- **money** (an economy's `world` events): each balance at the window's end, total, Gini, earned, paid
  and bought in the window;
- **knowledge**: tests laid in the window and their scores (scored with the judge's `scoreTest`, the
  judge untouched); in a diffusion run, how many the rule had reached (the analysis' reach path);
- **contact and conversation**: messages, distinct speakers, pairs who talked (a whisper, or a say the
  other heard), pairs who were near (within 5 blocks, the judge's radius), and the edges of both
  networks per window;
- **mood**: each agent's last report, and the population's mean;
- **roles and refusals**: the institution's roles, refusals per window by rule and by role;
- **items**: each agent's item count from its last observation, total and Gini; failed actions.

The replay (`view.html`) gets one section, *How the population developed*: small multiples, one measure
per chart, time on a shared x axis with day or phase marks, hover for values; per-agent lines in a
colour-blind-safe palette up to 8 agents, grey with one highlighted beyond; the networks with a window
slider. Kept in the replay, not a third page: it is one run's story, beside its map and timeline.

## Across runs: the runs page gets a series panel

Each run's population-level windows also go into `analysis.json` (`development`), so the runs page reads
a small trend per run without parsing every log. The runs page gets a *Series* panel: tick runs (or
filter to a scenario) and see a chosen measure at each run's end in date order, and each run's curve
over its own time overlaid. `pnpm sim runs <scenario-id | run-id...>` preselects a series in the page's
address. A persistent agent's *life* (being built across runs) plugs in as one more way to pick the
series: the field that names a life's runs becomes a filter, like the scenario.

## Scale

100 agents and ~120,000 events: one pass over the events, no spreads into one call, networks per window
capped to their strongest edges.

## Done when

`pnpm test` covers the series (windows, money, knowledge, contact, a 120,000-event log) and the pages;
`docs/watching.md` and the AGENTS.md setup lines say how to open both views.
