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
