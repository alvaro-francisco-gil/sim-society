# Survey probes: asking agents how it is going

**Priority:** medium
**Gate:** after the notebook
**Next:** a scenario `probes` list and an off-turn question to each agent

**Goal.** Engine addition 4 (approved 2026-12-04). Self-report in a simulation: at set times, or after set events,
each agent answers a short question out of its turn ("did something just move you? yes or no, and why",
a 1 to 5 item on belonging or interest). The answer is logged, not shown to others, and does not cost a step.

- The answers are a self-report signal next to the behavioural ones; where they disagree is itself a result.
- Questions are scenario data, so wording is varied and versioned; the judge counts them.
- Built already (2026-12-05): the name tag's button, a `press` action a scenario can offer, written to
  `beacons-presses.csv` and to the tags' log as self-report times. A probe answer of "yes" can be logged the same way.
