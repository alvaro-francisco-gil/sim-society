# Assumptions

What our results take for granted and no experiment has tested. Tested ones move verbatim to
[assumptions-archive.md](assumptions-archive.md).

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

### A-place-reaches-model: a language model's behaviour changes with where it is told, or perceives, that it is
- **Status:** untested
- **Cells:** method=place
- **Rests on it:** D-place
- **Test:** D-place experiment 1: field, shed, hall and no description in the text twin; any social measure beyond
  the seed spread

### A-place-description-neutral: a physical-only description of a building carries no evaluative cue that does the work
- **Status:** untested
- **Cells:** method=place
- **Rests on it:** D-place
- **Test:** the same hall described physically and with evaluative words ("grand"); if only the evaluative version
  moves behaviour, the effect is the words, not the place

### A-place-not-acoustics: a building's effect is not only the hearing distance and crowding it sets
- **Status:** untested
- **Cells:** method=place & setting=minecraft
- **Rests on it:** D-place
- **Test:** D-place experiment 2 with the hearing radius and agent count fixed across shed and hall
