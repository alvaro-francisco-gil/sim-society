# The text twin

**Priority:** high
**Gate:** after the teach-skill judge
**Next:** a world interface the runner talks to, with Minecraft as one implementation

**Goal.** Engine addition 6 (approved 2026-12-04), for D-embodiment: every scenario can run without a body. Same
agents, prompts, actions and judge; the world is a small text simulation that resolves actions at once (say,
whisper, note, place_at on a pad, give, wait, go to a named place).

- The runner talks to a `World` interface; Minecraft and text implement it.
- Text runs are fast: the dev setting for prompt and condition design, if D-embodiment allows.
- What text cannot express (walking time, seeing a demonstration happen, being near) is listed per scenario: it is
  what D-embodiment measures.
