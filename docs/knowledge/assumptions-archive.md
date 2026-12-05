# Assumptions archive

Tested assumptions arrive here verbatim, with the experiment that tested them and the date.

### A-world-grade-valid: a solo test in Minecraft measures what an agent knows, not how clumsy its body is
- **Status:** tested-holds
- **Tested by:** 2026-12-05-noise-floor-v2, 2026-12-05-noise-floor-v2b (teach-skill@2 dev seeds 0 to 3, after the placement fix)
- **Cells:** task=teach-skill & setting=minecraft
- **Rests on it:** D-teach-skill, D-embodiment
- **Test:** scripted students who know the skill pass at least 90%, ones who do not pass near chance (the noise floor)
- **Closed:** 2026-12-05. Knowing scripted students laid the rule exactly on 15 of 16 tests; the one miss was a
  placement the server refused, fixed in d374932, after which 8 of 8 were exact. Finding F-world-grades-rules.

### A-small-model-can-follow: a 4B model can carry out a procedure it has been told
- **Status:** refuted
- **Tested by:** 2026-12-05-told-ceiling-llama, 2026-12-05-told-ceiling-llama-l2, 2026-12-05-told-ceiling-llama-l1 (Llama 3.2 3B); 2026-12-05-told-ceiling-qwen left it untested for Qwen3-4B (a note loop)
- **Cells:** task=teach-skill & method=manual
- **Rests on it:** D-teach-skill (else every teacher looks bad)
- **Test:** the procedure written in the student's own prompt: its pass rate is the ceiling for any teacher
- **Closed:** 2026-12-05. Told the rule, Llama 3.2 3B students laid 0.247, 0.271 and 0.296 at levels 3, 2 and 1,
  their pre-tests' level; 0 of 27 exact. Finding F-small-students-at-chance.
