# Memory on the replay page

**Priority:** high (Álvaro, 2026-12-09)
**Gate:** none
**Next:** build it (one PR, `Plan: replay-memory`)

**Goal.** `pnpm sim view` shows what agents keep (`docs/memory.md`): which life each agent is and how old,
the memory stream's reflections, and the skill library's skills with their verdicts. Today the replay ignores
`memory`, `skill` and `life` events and the manifest's `lives`. Approved by Álvaro 2026-12-09.

## Design

1. **The log says what it needs.** A successful reflection's `memory` event carries the insights it stored
   (`stored`), not only its cost. Each agent with a life gets a `life` event at the start (`kind: "start"`,
   its age, and what it brings: its skills, how many memories and insights, how many notes), so a returning
   life's skills show even though they were saved in an earlier run; the end event gets `kind: "end"`.
2. **Timeline.** Three more kinds, each with its checkbox: *insights* (a reflection and what it stored),
   *skills* (saved, waiting for its test, kept, refused, used), *lives* (start and save).
3. **Each agent's memory.** A section on the replay: with nobody followed, one row per agent (its life and
   age, skills kept / waiting / refused, uses, insights; click a row to follow); with an agent followed, its
   life, its skills (steps, the verdict and its grade, uses) and its insights in order. Fast at 100 agents.
4. **Header.** The run's lives id and start (`head`, `fresh`, a rerun) beside the backend.
5. **Old runs.** Read what they logged: lives from the manifest, insights noted as not logged.
6. **Tests and a real run.** View tests on a fake run with all three kinds; a scripted text-twin run with
   `lives`, `mind.stream` and `mind.skills` (a diffusion that verifies and refuses skills), screenshotted
   headless. Docs: `docs/watching.md`, `docs/memory.md`.
