# Assumptions

What our results take for granted and no experiment has tested. Tested ones move verbatim to
[assumptions-archive.md](assumptions-archive.md).

### A-world-grade-valid: a solo test in Minecraft measures what an agent knows, not how clumsy its body is
- **Status:** untested
- **Cells:** task=teach-skill & setting=minecraft
- **Rests on it:** D-teach-skill, D-embodiment
- **Test:** scripted students who know the skill pass at least 90%, ones who do not pass near chance (the noise floor)

### A-skill-not-guessable: the hidden skills cannot be guessed from what models know about Minecraft
- **Status:** untested
- **Cells:** task=teach-skill & method=no-teacher
- **Rests on it:** D-teach-skill
- **Test:** Qwen students with no teacher score near chance on the pre and post tests

### A-skill-hard-enough: a skill needs teaching, not dictation, so conditions can differ
- **Status:** untested
- **Cells:** task=teach-skill & method=dialogue
- **Rests on it:** D-teach-skill, D-embodiment
- **Test:** with a dialogue teacher, the post-test of Qwen students stays below 0.9 on dev skills. In the first
  plumbing run (6 slots, 4 kinds) the teacher whispered the list in one line and every student scored 1.0.

### A-small-model-can-follow: a 4B model can carry out a procedure it has been told
- **Status:** untested
- **Cells:** task=teach-skill & method=manual
- **Rests on it:** D-teach-skill (else every teacher looks bad)
- **Test:** the procedure written in the student's own prompt: its pass rate is the ceiling for any teacher

### A-learning-is-in-the-notebook: what a student learned reaches the solo test only through its notebook and memory
- **Status:** untested
- **Cells:** task=teach-skill & method=dialogue
- **Rests on it:** D-teach-skill
- **Test:** wipe the notebook before the post test: the gain should vanish

### A-text-twin-equivalent: the text twin gives agents the same information as the Minecraft run, minus the body
- **Status:** untested
- **Cells:** setting=text
- **Rests on it:** D-embodiment
- **Test:** a scripted run in both settings yields the same observations, action by action, where the body plays no part

### A-timing-is-noise: real-time races between agents add noise, not bias
- **Status:** untested
- **Cells:** setting=minecraft
- **Rests on it:** every Minecraft result
- **Test:** one staged run three times: conditions rank the same

### A-copresence-tracks-interaction: being within 5 blocks of someone tracks interacting with them
- **Status:** untested
- **Cells:** task=academy
- **Rests on it:** D-academy
- **Test:** correlate the judge's co-presence pairs with its conversation edges across runs

### A-no-theory-performance: agents do not act out a theory because its words are in their prompts
- **Status:** untested
- **Cells:** task=academy
- **Rests on it:** D-academy
- **Test:** the same run with and without theory vocabulary in the prompts
