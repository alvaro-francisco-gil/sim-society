# Directions

**Phase: explore.**

What the directions serve is in [goals.md](goals.md).

**The main direction is D-village** (Álvaro, 2026-12-28, "go"): an open world where people live on their own, in which a
school, a teacher or a rule is a change tested against the same village without it. **D-academy** (Álvaro, 2026-12-09,
"go") supplies those changes: which structures and incentives of a residential academy foster learning, measured by
D-teach-skill's test. D-embodiment, Minecraft against text, is run once as a check. The 2026-12-09 "go" also took the
shifted score and the economy into the judge (v4), the standard student setup, and teach-skill@2 as the task version.

Recorded experiments wait for a stronger open model. Access to the lab server is pending (Álvaro, 2026-12-09:
"for 2 we need to wait"). Qwen3-4B follows a told rule but passes the harder rule from agent to agent at chance
(docs/model-check.md), so no structure could show an effect with it. Until then, tests on this GPU only (2026-12-05),
and tools that experiments will plug in (goals.md, "This stage").

| Rank | Direction | Status | Budget | Kill criterion |
|---|---|---|---|---|
| 1 | D-village | decided (2026-12-28); being built, tests only | to set with Álvaro | to set with Álvaro |
| 1b | D-academy | decided (2026-12-09), its conditions now tested inside D-village (2026-12-28); waits for a stronger model | to set with Álvaro | to set with Álvaro |
| 2 | D-place | proposed (Álvaro, 2026-12-09); buildings are built; recorded runs wait for a stronger model (Álvaro, 2026-12-23) | 6 experiments, local GPU, text twin first | no place condition moves a social measure beyond seed spread in 2 experiments (see entry) |
| 3 | D-teach-skill | the academy's measure; blocked until a stronger model (told ceiling at chance at 4B) | 12 experiments, local GPU | the scripted controls cannot separate (see entry) |
| 4 | D-embodiment | one check inside D-academy (2026-12-09); the text twin is built | 6 experiments | Minecraft and text rank conditions alike in 3 experiments |
| 5 | D-minds | proposed (Álvaro, 2026-12-29, "go"); sleep is built; recorded runs wait for a stronger model | to set with Álvaro | to set with Álvaro |

D-place is ranked second by Álvaro's stated interest (2026-12-09) and because its social measures do not wait on
the teach-skill ceiling; its learning experiments do. Álvaro may re-rank.

Done and dropped directions keep their row here; their entries move verbatim to
[directions-archive.md](directions-archive.md).

### D-teach-skill: can an agent teach another a skill the world can grade, and which ways of teaching work?
- **Status:** blocked (2026-12-05): with Qwen3-4B and Llama 3.2 3B students the told ceiling is at chance;
  larger students are needed: the lab server, once access comes (2026-12-09). teach-skill@2 is the task version
  (Álvaro, 2026-12-09, "go")
- **Approved:** Álvaro, 2026-12-04, "i love everything u propose"
- **Budget:** 12 experiments on the local GPU (Qwen3-4B AWQ), each at most an hour of runs
- **Why:** EducationQ measures teaching by a student model's quiz after a dialogue; nobody has measured it by what
  the student can then do in a world (sota/teach-skill.md).
- **Map:** task=teach-skill across method=dialogue, manual, demonstration, no-teacher, wrong-teacher; setting=minecraft.
- **Experiments:** (1) the noise floor: scripted student who knows the skill, scripted student who does not, two
  seeds; (2) the controls with Qwen as student; (3) dialogue vs manual; (4) demonstration vs dialogue.
- **Cost:** the judge (hidden skills, a pad, pre and post tests, judge v3), the notebook (`src/agent/notebook.ts`).
- **Expected gain:** a teaching benchmark graded by the world; if it fails, we learn which part of the body or the
  memory blocks learning, which the academy needs anyway.
- **Kill criterion:** on dev skills, a scripted student who knows the skill passes under 90%, or one who does not
  passes over 20%, after two fixes: the world cannot grade this skill family; redesign it before any model runs.
- **Gates:** judge v3 merged; A-world-grade-valid tested.
- **Progress:**
  - 2026-12-05: teach-skill@2 built (rules on new pads; Álvaro's go on harder skills, 2026-12-05). Second model
    family Llama 3.2 3B (docs/decisions/0003).
  - 2026-12-05-noise-floor-v2: knowing 15/16 exact on seeds 0-1; one refused placement. Fix 1 of 2.
  - 2026-12-05-noise-floor-v2b: knowing 8/8 exact on seeds 2-3; A-world-grade-valid holds (F-world-grades-rules).
  - 2026-12-05-told-ceiling-qwen: refutes; told Qwen students 0.099, a note loop (F-note-loop). dialogue-qwen
    abandoned. Next: the same ceiling with Llama students.
  - 2026-12-05-told-ceiling-llama: refutes; Llama students lay full pads but at chance (0.247) at level 3. Next:
    level 2.
  - 2026-12-05-told-ceiling-llama-l2: refutes; 0.271 at level 2, a right start then drift. Next: level 1.
  - 2026-12-05-told-ceiling-llama-l1: supports (prediction: under 0.5); 0.296 at level 1. F-small-students-at-chance;
    A-small-model-can-follow refuted for Llama. Blocked: 7 of 12 experiments spent (one abandoned).

### D-village: what does a school, a teacher or a rule do to a village that also lives without one?
- **Status:** decided (Álvaro, 2026-12-28, "go"); being built (`docs/plans/ongoing/open-world.md`); recorded runs wait for a
  stronger model
- **Approved:** Álvaro, 2026-12-28
- **Budget:** to set with Álvaro
- **Why:** a school can only be seen to change a society that exists without it. People live on natural land with real needs;
  the same saved village is run with and without the change. Learning shows in invented facts, which no model knows.
- **Map:** none until the first record names a task.
- **Expected gain:** what a kind of teaching does beyond the lesson: who learns, who is left out, what lasts when it ends.
- **Kill criterion:** to set with Álvaro, before the first record.
- **Gates:** the plan's steps 1 to 3; a stronger model for records.
- **Progress:** (none yet)

### D-minds: does a mind with a mechanism taken from the brain learn more from the same lesson?
- **Status:** proposed; tools being built (`docs/minds.md`, `docs/plans/ongoing/minds-after-the-brain.md`)
- **Approved:** Álvaro, 2026-12-29, "go"
- **Budget:** to set with Álvaro
- **Why:** who learns from a setting depends on the mind in it. The reading on dreaming is divided, and nobody has tested it on
  agents graded by what they can then do in a world.
- **Map:** none until the first record names a task.
- **Expected gain:** which mechanisms change what is learned, and agents that live many days without their memory going bad.
- **Kill criterion:** to set with Álvaro, before the first record.
- **Gates:** a stronger model for records; each mechanism beside its control of equal calls.
- **Progress:** (none yet)

### D-embodiment: what does the Minecraft world show that text-only agents do not?
- **Status:** proposed (the text twin is built, `docs/text-twin.md`, 2026-12-05)
- **Approved:** Álvaro, 2026-12-04, "i love everything u propose"
- **Budget:** 6 experiments
- **Why:** Álvaro, 2026-12-03: "what do we gain about doing this simulation in a minecraft engine instead of simply
  agentic textual orchestration". Every teach-skill condition run in both settings answers it with data.
- **Map:** setting=minecraft vs setting=text, same task, method, models and seeds.
- **Experiments:** each D-teach-skill experiment from (3) on is repeated in the text twin.
- **Cost:** the text twin.
- **Expected gain:** either a measured reason to pay Minecraft's cost (demonstration, co-presence, time), or the
  evidence to iterate in text and confirm in Minecraft only.
- **Kill criterion:** Minecraft and text give the same ranking of teaching conditions, within intervals, in 3
  experiments: then text is the dev setting and Minecraft the confirmation.
- **Gates:** D-teach-skill's noise floor done.
- **Progress:** (none yet)

### D-academy: which structures and practices of a residential academy foster learning, and for whom?
- **Status:** decided as the research (Álvaro, 2026-12-09, "go"); waits for a stronger open model (lab server
  access pending). Built for it: zones, beacons, days, survey probes, populations, the economy, institutions
  (roles, speech rules, timetable, closed zones), transmission chains, mood, counterfactual branches, 100 agents
  in text.
- **Approved:** Álvaro, 2026-12-04, "i love everything u propose"
- **Budget:** proposed 12 experiments, text twin first, the best and worst condition confirmed once in Minecraft
  (a proposal: Álvaro sets it)
- **Why:** Collins' interaction rituals and Rosa's work on resonance predict that co-presence, a shared focus and
  open structures circulate energy and learning, unequally; a simulation can vary one structure at a time, which an
  observational field study cannot (sota/academy.md).
- **Map:** task=academy across structure conditions and population=mixed.
- **Experiments** (proposed 2026-12-09; every outcome is the world-graded post-test, strict and shifted):
  (1) the model check (`probes/model-check.json`, `docs/model-check.md`): students told the rule against
  students taught it by a peer agent, levels 2 and 3; go on only if taught at level 3 clears 0.8 strict
  (Qwen3-4B, 2026-12-09: told 1.00, taught 0.26, chance 0.25);
  (2) the baseline academy day: one teacher, eight students, lesson, practice and test, flat speech;
  (3) incentives: unpaid, a teacher paid per student gain, students paid per score above chance (does pay
  crowd out teaching or practice?);
  (4) structure: a hierarchical lecture against flat peer time against a timetable mixing both;
  (5) mixing: free periods where students meet, against none, measured by spread among students
  (diffusion analysis) and co-presence (beacons);
  (6) for whom: populations with high and low prior knowledge under the best and worst structure of (4);
  (7) the embodiment check (D-embodiment): the best and worst condition of (3) to (5) in Minecraft.
- **Cost:** built: days, zones, roles and speech rules, the economy, populations, probes, beacons, the
  diffusion analysis. To build: a timetable inside a teach-skill run (institutions cannot yet be combined
  with teach-skill, docs/institutions.md, Limits).
- **Expected gain:** mechanisms to look for in real settings, and which of them are artefacts of the models.
- **Kill criterion:** proposed: once the model check passes, no structure or incentive moves the mean post-test
  beyond the spread between seeds in 3 experiments.
- **Gates:** a stronger model; D-teach-skill's told ceiling above chance with it.
- **Progress:** (none yet)

### D-place: does the built environment an agent lives and learns in shape how it learns, talks and treats others, and does the effect last after it leaves?
- **Status:** proposed (2026-12-09); buildings are built; recorded runs wait for a stronger model, as every direction's (Álvaro, 2026-12-23)
- **Approved:** - (asked for by Álvaro, 2026-12-09: "where we are located also influences the people that we are
  ... I think we need to take into account buildings. I want you to open a interesting question or path, research
  path over this line"; runs wait for his decision on the research, 2026-12-05)
- **Decided (Álvaro, 2026-12-09, "go" on these picks):** ranked second; the budget stays 6 until experiment 1 shows an
  effect; the public repo names no institution behind it for now; experiment 1 may run first as a GPU test in the
  text twin (no record, no finding), after the model probe, until he decides the research.
- **Budget:** 6 experiments on the local GPU, the text twin first; each at most an hour of runs
- **Why:** Collins: a place sets co-presence and the barrier, two ingredients of an interaction ritual, whose outcome
  is emotional energy, Álvaro's "social energy" ([digest](papers/collins-2004-interaction-ritual-chains.md)). Rosa:
  a room can be a resonance space or a mute one ([digest](papers/rosa-2019-resonance.md)). People in a high room
  process more relationally ([Meyers-Levy 2007](papers/meyerslevy-2007-ceiling-height.md)); awe at something vast
  raises helping ([Piff 2015](papers/piff-2015-awe-prosocial.md)); classroom design explains 16% of pupils'
  progress in the field ([Barrett 2015](papers/barrett-2015-classroom-design.md)). No agent simulation assigns the
  building as the condition, and whether a model responds to a place at all is untested ([sota/place.md](sota/place.md)).
  The institutions and the economy (docs/institutions.md, docs/economy.md) give the rules and the giving to cross
  with the place. Decision it changes: whether buildings become a varied factor in every later setting of
  D-academy (and the academy is designed as places, not only as rules), or stay scenery fixed across conditions.
- **Map:** method=place, in cells academy/place/text then academy/place/minecraft, then teach-skill/place; all empty.
  Tests A-place-reaches-model and A-place-description-neutral first.
- **Experiments:**
  1. **Does a model respond to a described place?** The text twin, a small society (4 agents, flat institution, an
     economy with pay, free time) told only where they are: an open field, a plain shed, a vast hall, and no
     description, with descriptions physical only and of equal length. 3 seeds each. Measures below.
  2. **Height only, in Minecraft.** The same society in a shed and a hall with the same footprint, only the ceiling
     differs (the cathedral-effect analogue), built by the engine's parametric buildings; hearing distance, zone
     area and agent count fixed. The perception line is generated from the blocks, never evaluative.
  3. **What lasts, within a run.** A teach-skill lesson in the shed or the hall, the solo test later in a neutral
     field. Needs students above chance when told the rule (F-small-students-at-chance; the model probe).
  4. **What lasts, across runs.** The same agents (lives kept across runs) spend day 1 in the hall or the shed and
     day 2 all in the same neutral place: does day 2 differ by where day 1 was?
  5. **Building × status of the others present.** 2 × 2: hall or shed, crossed with a population trait making some
     agents renowned elders or not. Who talks, who gives, who is listened to.
  6. **Does a model "feel" a building it only reads about?** Description only, blocks only (no description line),
     both: with D-embodiment, which channel carries any effect.
- **Measures (all exist):** talk volume, initiative (messages started unprompted) and rhythm and attention
  (`src/analysis/`); conversation edges and co-presence (the judge); gifts, pay and the money Gini (`economy.json`);
  teach-skill gains; neutral survey probes without theory words.
- **Confounds and controls:** evaluative or theory words in descriptions ("grand", "impressive", "awe", "status":
  physical words only, A-no-theory-performance); description length (equal); crowding and sightlines (same agent
  count, same footprint in experiment 2); hearing distance (fixed `hearing` radius, or the hall's echo is a second
  variable); zone sizes (equal open area); build time and pathfinding (agents start inside; walking time measured);
  a no-description control in every text experiment.
- **Cost:** parametric buildings with theory-free perception lines (`docs/buildings.md`, being
  written 2026-12-09); lives across runs for experiment 4 (the memory plan); no judge change.
- **Expected gain:** if a described or built place moves talk or giving, buildings become a factor of every academy
  design, and the Minecraft world earns its cost for this question; if nothing moves, buildings stay scenery and the
  academy is studied through rules alone, at this model scale.
- **Kill criterion:** in experiments 1 and 2, no place condition differs from the no-description control (text) or
  from the shed (Minecraft) on any of messages per agent-minute, gifts plus pay, or co-presence, by more than the
  seed-to-seed spread (3 seeds each); or an effect appears only when evaluative words are in the description. Then
  park until a larger model, and record it as a finding.
- **Gates:** Álvaro's decision on the research (no records until then); the buildings plan merged; experiment 3 needs
  a model above chance on the told ceiling; experiment 4 needs lives across runs.
- **Progress:** (none yet)
