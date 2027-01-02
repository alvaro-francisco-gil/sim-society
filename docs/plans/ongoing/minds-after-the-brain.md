# Minds after the brain: dreaming first

**Priority:** medium
**Gate:** none
**Next:** in `streets`, a stream that weighs less how lately a memory was recalled (`mind.stream.weights.recency`), with and without sleep: is sleep only undoing that weight? Then Qwen3-4B.

Approved by Álvaro, 2026-12-29 ("go", to all the picks). What it is and the map: `docs/minds.md`. Tests only until a
stronger model is in place (AGENTS.md, "Hard stops").

## Order

1. **Sleep** (`mind.sleep`): built; its demonstration is in `docs/test-log.md`.
2. **Surprise**, with `repeats` and `sources` (`mind.stream`): built; its demonstration is in `docs/test-log.md`. **Instructions against
   habit** (`mind.stream.instructions`, `mind.briefs`): built, shown there too.
3. **Echoes** (`mind.stream.echoes`), what is left of gist: built, shown there too; near-repeats are left out of what comes back,
   not merged, as merging mixed different rules. **Forgetting** (`mind.stream.forget`): built, shown there too; spaced practice
   gained nothing from it with two rounds of practice, so it is worth trying with more.
4. **Mind-wandering**: the same recombining in idle moments.
5. **Emotion**: mood marks what is stored.
6. **Reconsolidation**: a recalled memory can be rewritten. Last, as rewriting is what harms most in zhang-2026.
7. **Dreams that train the weights**: a generation's training set with and without imagined variants of its days
   (`docs/generations.md`). It needs the GPU to itself. The fairest test of hoel-2021, whose claim is about learners whose
   weights change.

## Still to try with sleep

- A task with real room: emptying the notebook and narrowing the stream still left nothing at night at 0.75 (4B) and 0.87 (8B).
  Several rules to keep apart would load memory more than one rule in less room. Choose its difficulty on 12 rules or more.
- `sources` marking only a guess nobody has answered, not a note of what was taught: as it is it harmed Qwen3-8B.
- Scenes from a stronger model: Qwen3-4B's mostly restate the day.
- Many nights: zhang-2026 predicts a rise and then a decline. A village's chapters give them.
- A changed task after the night, beside the same one: hoel-2021 predicts scenes help only there.
- A need term in salience (mattar-2018): a moment unlikely to recur is not worth bringing back.
- How many insights state something only a scene contains.
- Do people tell each other their scenes in the morning, and does anybody take one for a fact?
