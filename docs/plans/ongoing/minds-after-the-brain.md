# Minds after the brain: dreaming first

**Priority:** medium
**Gate:** none
**Next:** instructions in the stream: what an agent is told to do is stored as told, so that it can compete with what it remembers doing.

Approved by Álvaro, 2026-12-29 ("go", to all the picks). What it is and the map: `docs/minds.md`. Tests only until a
stronger model is in place (AGENTS.md, "Hard stops").

## Order

1. **Sleep** (`mind.sleep`): built; its demonstration is in `docs/test-log.md`.
2. **Surprise**, with `repeats` and `sources` (`mind.stream`): built; its demonstration is in `docs/test-log.md`. Next to it,
   **instructions in the stream**: a rule given only in the test's instructions loses to one's own old guess on both models
   (`probes/old-guess-4b.json`, `old-guess-8b.json`).
3. **Forgetting**: moments fade with disuse by day too, not only at night.
4. **Mind-wandering**: the same recombining in idle moments.
5. **Emotion**: mood marks what is stored.
6. **Reconsolidation**: a recalled memory can be rewritten. Last, as rewriting is what harms most in zhang-2026.
7. **Dreams that train the weights**: a generation's training set with and without imagined variants of its days
   (`docs/generations.md`). It needs the GPU to itself. The fairest test of hoel-2021, whose claim is about learners whose
   weights change.

## Still to try with sleep

- A harder rule for Qwen3-8B, which has 0.95 with nothing at night.
- Surprise and sources together with sleep: replay goes by importance, which surprise changes.
- Scenes from a stronger model: Qwen3-4B's mostly restate the day.
- Many nights: zhang-2026 predicts a rise and then a decline. A village's chapters give them.
- A changed task after the night, beside the same one: hoel-2021 predicts scenes help only there.
- A need term in salience (mattar-2018): a moment unlikely to recur is not worth bringing back.
- How many insights state something only a scene contains.
- Do people tell each other their scenes in the morning, and does anybody take one for a fact?
