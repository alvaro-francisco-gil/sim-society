# A notebook per agent, and days

**Priority:** high
**Gate:** none
**Next:** days and a night reflection; built: the note action and the notebook (engine.md, Done)

**Goal.** Engine addition 2 (approved 2026-12-04). An agent's memory today is the last few steps, so nothing it
learns survives a long run. Learning needs a place to keep it, and an academy needs days.

- **Notebook:** an action `note <text>` appends to the agent's notebook; the notebook (bounded, oldest trimmed with a
  marker) is in every prompt. Logged as events, so the judge can see what was written down and when.
  A-learning-is-in-the-notebook tests that it is the channel.
- **Days:** a scenario's clock (`days`, `dayMinutes`), announced like seasons; between days an optional "night": a
  reflection step where each agent may rewrite its notebook (Generative Agents' reflection, bounded).
- **Wipe for controls:** a scenario switch that clears notebooks at a phase boundary.
