# Findings

What we believe, with the experiments that make us believe it. A finding changes only with an experiment cited in
Evidence. Retracted or superseded findings move verbatim to [findings-archive.md](findings-archive.md).
Results here are about simulated agents: confidence `medium` at most.

## teach-skill

### F-world-grades-rules: the world grades a teach-skill@2 rule right when the student knows it, and a pad reads back what was laid
- **Status:** supported
- **Confidence:** medium
- **Scope:** teach-skill@2, level 3, dev seeds 0 to 3, scripted students only, Minecraft
- **Evidence:** 2026-12-05-noise-floor-v2, 2026-12-05-noise-floor-v2b
- **Since:** 2026-12-05
Knowing students: 15 of 16 exact; the miss was a refused placement (fixed), then 8 of 8. Guessers scored what
they laid: about chance with a scrambled guess, 0 with a guess that cycled in phase against a repeating rule.
Would change with a knowing student under 0.9 after the fix, or a pad read that differs from the log.

### F-note-loop: Qwen3-4B students offered notes during a test write notes instead of laying blocks, even when told the rule
- **Status:** supported
- **Confidence:** medium
- **Scope:** Qwen3-4B AWQ, temperature 0.7, teach-skill@2 level 3, `note` offered in tests, notebook kept from the pre-test
- **Evidence:** 2026-12-05-told-ceiling-qwen; scoped by 2026-12-05-told-ceiling-llama (Llama students did not loop)
- **Since:** 2026-12-05
7 of 9 students laid nothing in the post-test, writing 32 to 36 notes each, alternating "I have completed the
pattern" (from the pre-test) with "I need to understand the rule"; mean 0.099 with the rule in their prompt.
Until the protocol changes, no teaching comparison with these students can show a gain. Would change with a
protocol without notes in tests, or another student model, laying full pads.

### F-small-students-at-chance: told a repeating rule, Llama 3.2 3B students lay a 9-slot pad at chance
- **Status:** supported
- **Confidence:** medium
- **Scope:** Llama 3.2 3B AWQ, temperature 0.7, teach-skill@2 levels 1 to 3, one placement per turn, dev seeds 0 to 2
- **Evidence:** 2026-12-05-told-ceiling-llama, 2026-12-05-told-ceiling-llama-l2, 2026-12-05-told-ceiling-llama-l1
- **Since:** 2026-12-05
Post-test with the rule in the prompt: 0.247, 0.271, 0.296 (n=9 each), against pre-tests of 0.259, 0.197,
0.296; 0 of 27 exact. Pads start in rhythm and drift. Teaching comparisons need a higher ceiling first. Would
change with these students reaching 0.5 under some protocol, which would locate the limit in the protocol.

## academy

(none yet)

## commons

(none yet)
