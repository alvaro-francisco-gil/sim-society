# Populations: profiles that differ

**Priority:** medium
**Gate:** after the teach-skill judge
**Next:** a `population` block in the scenario schema

**Goal.** Engine addition 3 (approved 2026-12-04). For whom does a setting work? Agents differ in prior knowledge,
motivation, confidence and background, drawn from a scenario's distribution with a seed, so runs vary who is in the
group without hand-writing every agent.

- Scenario `population`: count, traits with their values and weights, and a seed; the drawn profiles go into
  the manifest.
- Prior knowledge can be real: part of a skill pre-loaded in a notebook.
- Profiles are written without theory vocabulary by default (A-no-theory-performance).
