# Directions

**Phase: explore.**

Every direction is a proposal until Álvaro decides the research (2026-12-05: "yes, feel free to make experiments in this gpu but now only testing, not real experiments cause we havent still decided what we want to do"). No recorded experiment
runs until then; the seven teach-skill records of 2026-12-05 stand as they are.

| Rank | Direction | Status | Budget | Kill criterion |
|---|---|---|---|---|
| 1 | D-teach-skill | blocked: the told ceiling is at chance (needs Álvaro) | 12 experiments, local GPU | the scripted controls cannot separate (see entry) |
| 2 | D-embodiment | proposed; the text twin is built | 6 experiments | Minecraft and text rank conditions alike in 3 experiments |
| 3 | D-academy | proposed, gated on D-teach-skill | to set after D-teach-skill | to set with Álvaro |

Done and dropped directions keep their row here; their entries move verbatim to
[directions-archive.md](directions-archive.md).

### D-teach-skill: can an agent teach another a skill the world can grade, and which ways of teaching work?
- **Status:** blocked (2026-12-05): with Qwen3-4B and Llama 3.2 3B students the told ceiling is at chance;
  larger students or a new task version are Álvaro's call
- **Approved:** Álvaro, 2026-12-04, "i love everything u propose"
- **Budget:** 12 experiments on the local GPU (Qwen3-4B AWQ), each at most an hour of runs
- **Why:** EducationQ measures teaching by a student model's quiz after a dialogue; nobody has measured it by what
  the student can then do in a world (sota/teach-skill.md).
- **Map:** task=teach-skill across method=dialogue, manual, demonstration, no-teacher, wrong-teacher; setting=minecraft.
- **Experiments:** (1) the noise floor: scripted student who knows the skill, scripted student who does not, two
  seeds; (2) the controls with Qwen as student; (3) dialogue vs manual; (4) demonstration vs dialogue.
- **Cost:** the judge (hidden skills, a pad, pre and post tests, judge v3), the notebook (`agent-notebook-and-days`).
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
- **Status:** proposed (gated: D-teach-skill, `docs/plans/ready/populations.md`, `survey-probes.md`; zones and
  digital beacons are built)
- **Approved:** Álvaro, 2026-12-04, "i love everything u propose"
- **Budget:** to set with Álvaro once D-teach-skill has a working judge
- **Why:** Collins' interaction rituals and Rosa's work on resonance predict that co-presence, a shared focus and
  open structures circulate energy and learning, unequally; a simulation can vary one structure at a time, which an
  observational field study cannot (sota/academy.md).
- **Map:** task=academy across structure conditions and population=mixed.
- **Experiments:** to write after D-teach-skill.
- **Cost:** days, rooms and a timetable; populations; survey probes; zones.
- **Expected gain:** mechanisms to look for in real settings, and which of them are artefacts of the models.
- **Kill criterion:** to set with Álvaro.
- **Gates:** D-teach-skill.
- **Progress:** (none yet)
