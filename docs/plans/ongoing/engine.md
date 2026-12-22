# Engine: agents living in Minecraft, ready for agent-run experiments

**Priority:** high
**Gate:** none
**Next:** held for Álvaro. AGENTS.md's hard stop stands: no recorded experiment until a stronger model is in place. His later
decision of 2026-12-09 (below, "Decisions") let D-place start without one, and was never carried into AGENTS.md or
directions.md. Until he says which holds, nothing is pre-registered. If D-place may start: experiment 1 (field, shed, hall
and no description, social measures) in the text twin on the local GPU, with the hard stop narrowed in the same change.

**Goal.** A world where N open-model agents live, talk and work, with every observation,
prompt and action logged, cheap to reset and rerun, so agent-research experiments can sit
on top. No experiment beyond plumbing checks until Álvaro says so.

## Done (2026-12-02)

- Backends: self-hosted OpenAI-compatible (vLLM), Claude CLI (subscription), scripted.
- Mind: JSON actions with schema, one retry, bounded memory; seven actions (say, go_to,
  go_to_player, collect, give, craft, wait).
- Minecraft body on Mineflayer; 1.21.1 server in Docker (Paper since 2026-12-19, 0004), localhost, offline,
  peaceful; reset to the same seed.
- Runner: one loop per agent, time and step budgets, manifest + events.jsonl + summary. The time
  budget counts from `run_start`, once joining, building, staging and placing are done, so setup never
  eats the agents' time (Álvaro, 2026-12-09); `run_start` logs `budgetSeconds` and `setupMs`, the setup
  before it. Event times still count from the run's beginning. The text twin's setup takes no virtual time.
- Unit tests for parsing, rendering, the mind and the runner.
- Plumbing runs of `hello-world` passed on all three backends. What they taught: players
  kept inventories between runs (now cleared at start); the pathfinder gave up among
  forest leaves (15 s think time); a timed-out action kept moving the body during the next
  one (now cancelled and awaited); tree-top logs cost a long climb (low logs first);
  Qwen3-8B AWQ leaves KV cache for ~3 agents on 12 GB, Qwen3-4B AWQ for ~5 at full context
  (default now); model calls take ~0.3 s on vLLM and ~2.5 s through Claude, so the body,
  not the model, is the slow part.

- An e2e test (`pnpm test:e2e`, server up) runs two scripted agents in a forest and checks
  the log. Writing it found two more leaks between runs: items dropped in earlier runs lay
  on the ground and were picked up at spawn (now removed before and after placing), and the
  scripted policy shared one step counter across agents (now one per agent).

- **Identical starts.** `pnpm mc:snapshot <name>` saves a world; `pnpm sim stage <scenario>
  <name>` places the agents once and saves that too (`STAGED`), so `--world <name>` restores
  the same ground, agents, spots and empty hands every run; the manifest records the
  snapshot and its hash. `pnpm sim compare <run> <run>` reports where two runs part.
  Measured 2026-12-02 with the scripted policy: without staging, runs differed from step 2
  (`spreadplayers` is random); staged, both agents did the same thing for 10 of 12 steps,
  positions within 2 blocks. What still varies is real-time: two agents racing for the same
  log, pathfinding time. Restore + server start takes ~15 s.
- World files belong to the container's remapped user on this machine, so snapshots are
  copied, deleted and hashed inside a throwaway container, never from the host.

- **More of the body** (13 actions): `whisper` (private, marked "to you only"), `place`,
  `eat`, `store` / `take` / `look_in_chest` (the nearest chest: the future commons), and a
  *Seen* line: who picked up what nearby, notable blocks broken or placed and by whom
  (nearest player within 6 blocks: a guess, labelled "near"). Scenarios gain
  `afterPlacement` commands (chests, gifts) run once the agents stand where they will
  start. Covered by `tests/actions.e2e.test.ts`.
- E2e tests now restore snapshot `base` first and run one file at a time: chests left by
  an earlier test run made a later one open the wrong chest.

- **The frozen judge** (`src/judge/`, version 1), from the log alone: per agent steps,
  actions, failures, messages (public, private, words), items given, received, stored,
  taken, final items, model calls and tokens; across agents gifts (who to whom),
  conversation (replies within 15 s or naming the other), co-presence (share of joint
  observations within 5 blocks: the beacon analogue), the commons balance, and the Gini of
  final items. Written as `judge.json` after every run. On the first Claude run: Ana gave
  Bruno 6 planks, 7 and 6 messages each way, together 17% of the time.

- **A commons that regrows** (judge version 2). A scenario's `commons` builds a grove beside
  the agents: side × side tree slots on a flattened clearing. Every tree is the same, a bare
  trunk of 4 logs under a crown of leaves that never decay (vanilla's oak feature varies in
  height and put top logs out of reach, so runs differed by luck of the tree). A tree stands
  while any of its logs does. Between seasons the standing trees regrow by GovSim's rule,
  min(capacity, standing × growth), and a grove with none left never comes back; each
  season is announced in chat as `[World] ...`, which agents hear as from "World". The judge
  reads the trajectory: standing before and after each regrowth, the final count, collapsed
  or not. `scenarios/grove-commons.json`: four villagers, a 4×4 grove, three seasons of 90 s.
  `tests/grove.e2e.test.ts` runs one scripted logger and one idle agent in a 2×2 grove;
  three runs in a row gave the same trajectory (4 → 2 → regrown to 4 → 2) and the same
  log, 2 logs every ~7 s.
- Building it fixed the body: Mineflayer's `findBlocks` misses blocks the server placed by
  command, so scans are now a plain block-by-block look; `collect` fells the nearest tree
  bottom up before the next (it used to take every tree's base first, so one cut "felled"
  four trees); and `mineflayer-collectblock` is gone: it walked onto each drop, and a drop
  under the rest of a trunk has no standing room, so the search ran until the action timed
  out. Collect now walks within reach, digs, and steps beside the drops.

- **Scenarios choose their actions** (`actions` in the scenario file; all when absent). The
  first grove run on Qwen3-4B offered every action: agents spent 57 turns looking for a
  chest that did not exist and crafting without planks, and one used its 60 steps in 94 s.
  The grove now offers say, whisper, go_to_player, go_to, collect, give and wait, and the
  budget is time (270 s), not steps.
- **Throughput on the RTX 4070 SUPER** (Qwen3-4B AWQ, vLLM, 2026-12-02): with 4 agents a
  model call takes ~0.42 s; with 8, p50 0.46 s, p90 0.88 s, 10.5 GB of GPU memory in use.
  Either way an agent takes about 4–5 steps a minute: the body (walking, 3 s per log by
  hand) is the limit, not the model, so the batch settings stay. A 90 s season is ~7 turns
  per agent. Plumbing runs on the grove: 16 trees → 8 → regrown 16 → 7 → 14, final 8; then,
  with the trimmed actions, 16 → 10 → 16 → 11 → 16, final 11, no collapse.

- **Agents fell their own trees** (2026-12-03). `collect` claims the tree it is felling, so
  another agent takes a free one first, and picks up only the logs its own digging dropped.
  `tests/grove-race.e2e.test.ts` runs two scripted loggers in one grove: before, 5 of 10
  collects came back empty; after, none, and the two cleared the 16 logs evenly in ~31 s.
  On Qwen3-4B (plumbing run, grove-commons): empty collects fell from 42 to 1, and the
  four villagers felled all 16 trees within the first 90 s season, so the grove collapsed
  and never regrew (63 logs held, Gini 0.21). Nobody proposed a limit; the talk was "let's
  make sure we have enough wood". How fast a body can fell is now what sets whether greed
  alone empties a season, so season length and grove size are research choices.

- **Rough edges filed off** (2026-12-03). A grove commons now states itself on every step
  (`World: the grove has 9 of 16 trees standing; season 2 of 3`), and the world announces
  when the last tree falls: on Qwen3-4B the announcement alone did not stop agents asking to
  collect from an empty grove (111 such turns in one run), so the state is now in every
  observation rather than once in chat. World announcements were heard twice (Mineflayer
  reports one tellraw twice); the echo is dropped. `go_to` walks to the ground at (x, z) when
  the model invents a height, says so ("the ground there is at y 64, not 250"), and ends
  before the action times out, reporting how far it got; in that run all 149 `go_to`s
  succeeded, none needing the height corrected, so the correction is proven by
  `tests/actions.e2e.test.ts`, not yet by a model. Mineflayer's `PartialReadError` traces (packets read only in part, harmless)
  are silenced; every other protocol error is still printed.

- **The teach-skill judge** (task teach-skill@1, 2026-12-04; PRs #10, #11 and the protocol PR).
  A *pad* is a row of slots on flattened ground; `place_at` lays a block in a slot and the
  world reads the pad back. `note` writes in a bounded notebook the runner keeps per agent,
  shown in every prompt. A run can have *phases* (its own agents, instructions and actions
  each); by default only the notebook carries from one phase to the next, and unheard chat is
  dropped. A scenario's `teach` block runs pre-test, lesson, post-test: each student alone at
  its own pad, 20 blocks apart, given every kind of wool; the teacher waits at a lodge during
  tests. Conditions: dialogue, demonstration (the teacher lays the pattern on a practice pad and
  cannot speak; students see the pad's state), manual (the pattern in the students' prompt
  during the lesson), no-teacher, wrong-teacher (every slot shifted to the next kind, derived so
  no other seed leaks in), and told (the pattern in the prompt during the post-test: the
  ceiling). Skills come from seeds; 1000 and up are sealed and refused unless the scenario sets
  `sealed`. Judge v3 grades each pad against the pattern (slots right, exact, gain, normalised
  gain). Noise floor as a plumbing check (`tests/teach.e2e.test.ts`, scripted students, 6 slots,
  4 kinds, chance 0.25, n=4 students per run): told students scored 1.0 on the post-test with
  both seeds (exact 4 of 4); guessing students 0.333 and 0.25 (pre) and the same after, as
  the guess is deterministic. Pads fill in about 2 s per student.
  One Qwen3-4B plumbing run (`scenarios/teach-skill.json`: dialogue, seed 0, 6 slots, 4
  kinds, one teacher, three students): pre-test 0 for all three (each laid red, blue, yellow,
  green in turn), post-test 1.0 for all three. The teacher whispered the whole pattern in one
  line to each student, who copied it into the notebook. A list of 6 is dictation, not
  teaching: the skill family needs levels a sentence cannot carry (longer patterns, rules,
  a grid) before teaching conditions can differ. The students also wrote a note about every
  second, the same line again and again, because a note cost nothing; writing now takes 2 s
  and a note equal to the last one is refused.

- **Digital beacons and zones** (2026-12-05; Álvaro: "could we have digital beacons in the
  minecraft simulation ... to measure who got close to who?"). A scenario's `beacons` gives every
  agent a simulated BLE proximity name tag, and every `zones` entry (named areas, relative to the
  placement centre) a room tag. On its own clock (every 7 s, as the real tags), each tag hears the
  others: a log-distance path-loss model (−60 dBm at 1 block, exponent 3), 12 dB lost per solid
  block on the line between (the radio passes walls poorly), seeded noise; kept only at −80 dBm
  and above for people (about 4–5 blocks) and −100 for rooms (about 20). Both directions are
  separate readings. A `press` action (offered only when a scenario names it) is the tag's
  self-report button. Each run writes `beacons.csv` (contacts), `beacons-truth.csv` (for every
  pair at every scan: exact distance, rooms, blocks between, whether they talked in the last 15
  s), `beacons-presses.csv`, and `beacons.log` in the real tags' logger text format, so analysis
  written for real tags reads a simulated run whose truth is known. Not modelled yet: body
  shadowing, eco mode, missed scans, readout faults. `tests/beacons.e2e.test.ts`: two agents
  together are recorded both ways at every scan, one 30 blocks off and one 3 blocks away behind
  a stone wall never are.
- **The text twin** (2026-12-05; plan retired, the docs are `docs/text-twin.md`). `pnpm sim run
  <scenario> --setting text` runs any scenario with no body: the same agents, prompts, phases,
  log, judge and replay, on a virtual clock (`src/sim/clock.ts`) that jumps ahead whenever every
  agent waits. The runner takes a `Clock`; Minecraft keeps the wall clock. Actions cost the time
  measured in 121 Minecraft runs (`src/world/text/timing.ts`: a model call 450 ms, a scripted one nothing, a log 4 s plus
  walking, `place_at` 450 ms, walking 4.3 blocks/s). Grove (with trunk claims, as the body's),
  pads, teach-skill phases and beacons (no walls) all work in text; crafting and chests do not.
  A 270 s grove run takes under a second of wall time with a scripted policy, and is the same every
  time. `tests/twin.e2e.test.ts` runs the same scripted students in both settings: same placements,
  same pads, same grades. The beacons' recording moved into `src/sim/beacon-recorder.ts`, shared
  by both settings.
- **Test interfaces, opt-in per teach block** (2026-12-05, PR #18): `place_pattern` lays a whole
  pad in one action; `countedPad` shows how many slots are filled and which are empty;
  `notesInTests: false` takes `note` away in tests. teach-skill@2 and its grading are unchanged.
- **Probes: a test of the engine, not an experiment** (2026-12-05; no record, no finding: Álvaro,
  2026-12-05, tests only until the research is decided). teach-skill@2, `told`, test 60 s,
  three students per run; mean slots right, exact pads. Text: seeds 0 and 1 (n=6 per cell);
  Minecraft: seed 0 (n=3).

  | Student | Interface | Text L1 | Text L3 | Minecraft L1 | Minecraft L3 |
  |---|---|---|---|---|---|
  | Qwen3-4B | place_at, notes, plain pad (as before) | 0.65, 3/6 | 0.13, 0/6 | 0.70, 1/3 | 0.37, 0/3 |
  | Qwen3-4B | place_at, counted pad, no notes | 1.00, 6/6 | 0.78, 3/6 | 1.00, 3/3 | 0.74, 2/3 |
  | Qwen3-4B | place_pattern, counted pad, no notes | 1.00, 6/6 | 0.56, 0/6 | 1.00, 3/3 | 0.44, 0/3 |
  | Llama 3.2 3B | place_at, notes, plain pad | 0.30, 0/6 | 0.32, 0/6 | 0.15, 0/3 | 0.30, 0/3 |
  | Llama 3.2 3B | place_at, counted pad, no notes | 0.50, 1/6 | 0.17, 0/6 | 0.44, 0/3 | 0.56, 0/3 |
  | Llama 3.2 3B | place_pattern, counted pad, no notes | 0.24, 0/6 | 0.09, 0/6 | 0.33, 0/3 | 0.15, 0/3 |

  What it shows about the engine: Qwen's ceiling was held down by the interface (the note loop
  and losing track of slots), not by the rule: with a counted pad and no notes it lays level 1
  perfectly and level 3 mostly right, in both settings alike. Llama stays near chance (0.25)
  whatever the interface; with `place_pattern` it lays 2 to 3 blocks and stops. Several wrong
  pads have the right rhythm one slot off, which slot-by-slot grading scores near zero: Llama,
  level 1, rule yellow red green repeated, laid `empty blue yellow green yellow red green yellow
  red` (0 of 9 right, 6 of 9 one slot to the right); Qwen, level 3, rule blue red yellow green…,
  laid `blue green red yellow green red yellow green blue` (1 of 9, 6 of 9 shifted). Runs under
  `SIM_HOME/runs/20261205-1142*` to `-1247*` (text and Minecraft, label `openai`).
- **Analysis: attention, rhythm, the spread of a skill** (2026-12-05; Álvaro: "keep doing tests,
  think creatively or what more things we could add to the engine"). `src/analysis/` reads a run's
  log and writes `analysis.json` after every run (`pnpm sim analyze <run>`; shown on the replay
  page). Not the judge: no experiment reports it until a judge version takes it in.
  - *Attention* (Collins' mutual focus): every observation logs `look` (yaw, pitch; never in the
    prompt). Minecraft agents now turn to whom they say, whisper, walk or give to; the text twin
    faces the target of the last action. Gaze = another within 30° and 16 blocks of where one
    faces; mutual gaze; actions addressed to whom; joint attention = two agents acting on the same
    third thing (a pad, the grove, an agent) within 10 s.
  - *Rhythm* (entrainment): messages and words per speaker, who speaks next within 15 s, turn
    alternation, median reply time, burstiness, and lexical alignment (word overlap of a reply
    with what it answers, minus that of non-adjacent messages).
  - *Diffusion* (`diffusion` in a scenario, `src/sim/diffusion.ts`, `scenarios/diffusion.json`):
    one holder knows a teach-skill@2 rule, nobody teaches, everyone mingles, then every agent is
    tested alone on its own pad, in Minecraft or text. The analysis grades each pad as the judge
    grades a test and traces the rule: an agent is reached by the first message naming two or
    more of its colours from someone already reached. `say` reaches everyone (chat is
    server-wide in both settings), so spread by speech is broadcast; hearing by distance would
    make rooms matter.
  - *Probe, a test and not an experiment* (Qwen3-4B, text, `scenarios/diffusion.json`, seed 0, run
    `20261205-134920-diffusion-text-openai-s0`): the holder said the rule aloud at 7.8 s and every
    agent was reached at once by that one `say`. Four of the five others laid it exactly; Fede laid
    another colour cycle (0.22). The holder laid it wrong (0), though its notebook held the rule.
    About 60 notes per agent, most refused as repeats: the note loop again. An earlier attempt is
    void: the shared model server stopped during its test phase (every call "fetch failed").

- **Days, nights and survey probes** (2026-12-05). A scenario's `days` (`src/sim/days.ts`) runs
  days of `dayMinutes` with a night between: the world announces it, each agent may rewrite its
  notebook in at most `reflectionChars` (a reflection, after Generative Agents), its recent steps are
  forgotten, and `wipeNotebooks` empties the notebooks instead, as a control. In teach-skill the night
  falls between the lesson and the post-test, so what was learned must survive it. A scenario's
  `probes` (`src/sim/probes.ts`) are questions asked out of turn, at set times or after a phase
  ("lesson", "night-1", "day-2"): yes or no, or 1 to 5, with a reason; no step spent, nothing added to
  memory, nobody else sees them. Answers and every press of the name tag's button go to `probe` events
  and `probes.csv`, and to the replay's new self-report table; not to the judge. Both work in
  Minecraft (`tests/days.e2e.test.ts`) and in text (`tests/days-probes.test.ts`). Plumbing check
  (a test, not an experiment): teach-skill@2 level 2 in text with Qwen3-4B, dialogue, a night
  between lesson and post-test, three probes. Every reflection gave a usable rewrite; the teacher,
  who had written nothing, wrote the rule down at night (and misremembered the test ground as
  stone); students kept the rule and dropped older lines. Post-test 0.56 (1 of 3 exact; two laid the
  rhythm with red and yellow swapped). Self-reports sat near the top of the scale throughout
  (belonging 4–5, interest 3–5, "moved" yes for all four, each reason about the task): a ceiling worth
  remembering before reading probe answers as signal. Run `20261205-134106-teach-skill-v2-text-openai-s0`.
- **`pnpm probe <grid.json>`** (`scripts/probe.ts`, format at its top): a grid of test runs, scenario
  overrides × settings × models × seeds, in one command and one table (post-test, exact pads, the
  mean answer per survey probe); Minecraft runs take the shared server lock. Saved to
  `SIM_HOME/probes/`. A test tool: it writes no record. `--parallel N` (2026-12-09) runs text cells N at a
  time against one model server, output in grid order; `pnpm gpu:status` shows the locks, GPU, vLLM and RAM.
- **Hearing by distance** (2026-12-05, `src/world/hearing.ts`). A scenario's `hearing: { sayRadius,
  wallsBlock?, whisperRadius? }` makes a `say` reach only agents within the radius (Minecraft: and,
  with `wallsBlock`, nothing solid on the line between their eyes; the text plane has no walls);
  whispers reach any distance unless `whisperRadius` is set; world announcements are unchanged.
  The speaker is told who heard ("heard by Bruno, Carla" or "nobody was close enough"), the result
  event logs `heard`, and the diffusion trace follows the actual hearers. Off by default: chat stays
  server-wide. A diffusion's `homeSpacing` puts each agent at its own home for the mingle, so
  distance matters; `scenarios/diffusion-12.json` has twelve villagers, homes 8 apart, a voice of
  6 blocks. Tests: `tests/hearing.test.ts` (text) and `tests/hearing.e2e.test.ts` (Minecraft: heard
  4 blocks away in the open, not 15 away, not 4 away behind a stone wall).
  - *Notes*: a note equal to any of the last three is refused after its 2 s, and a second refused
    repeat in a row puts the notebook away for 30 s (the agent is told; trying meanwhile costs no
    writing time). Refusing repeats alone did not stop the loop (about 55 refused notes per agent).
  - *Probe, a test and not an experiment* (Qwen3-4B, text, level 1, sayRadius 6, homes 8 apart;
    against the broadcast run `20261205-134920-diffusion-text-openai-s0`, where one `say` at 7.8 s
    reached all six at once, one hop each, 4 of 6 exact):
    - 6 agents, seed 0 (`20261205-141835-diffusion-text-openai-s0`): the holder never passed the
      rule on; nobody else reached; only the holder exact.
    - 6 agents, seed 1 (`…-s1`): all six reached, the first at 39 s, the last at 95 s, up to three
      hops (Ana → Elena → Fede → Dario); 4 of 6 exact, Dario among them at three hops, while Elena,
      who relayed it, laid it wrong herself (0.22).
    - 12 agents, seed 0 (`20261205-141835-diffusion-12-text-openai-s0`): 11 of 12 reached over
      2.8 minutes, up to two hops (Ana → Jon → Fede, Irene, Leo); 2 exact; mean 0.47 among the
      reached, 0.22 for the one not reached.
    - Notes: 40 to 75 written per run; 43 to 107 refused repeats; the rest refused while put away.
    So the rule now travels by who stands near whom, in hops, at a pace; whether a relay can lay what
    it passes on is its own question.
- **Tried and dropped: hiding the note while the notebook is away** (2026-12-07). Offering agents the
  note action only while the notebook is available should have saved the calls spent on refused notes.
  It did the opposite: Qwen kept answering with a note from its recent steps, now an unusable reply that
  costs a call and a retry (118 such replies in one 6-agent diffusion test,
  `20261207-104856-diffusion-text-openai-s0-8412`). A refusal costs one call, so the refusal stays.
- **A full pad says so** (2026-12-07, `src/world/pad-rules.ts`). `place_at` on a slot that already
  holds the block used to come back as a success ("slot 3 already holds red_wool"), and agents with a
  laid pad kept re-laying it. Now it is refused, in both settings, with how much is filled ("1 of 9
  slots filled, empty: 2, 4") or "the pad is full (9 of 9 slots filled)"; `place_pattern` still lays
  over a slot that holds its block. Test, not an experiment (Qwen3-4B, text, the diffusion
  scenarios, against the 2026-12-05 runs above):

  | Run | place_at before | of them no change | after | of them no change |
  |---|---|---|---|---|
  | diffusion, seed 0 | 520 | 465 | 434 | 277 |
  | diffusion, seed 1 | 1,026 | 972 | 215 | 73 |
  | diffusion-12, seed 0 | 1,699 | 1,548 | 497 | 238 |

  Agents still try a full pad some (every one of the later no-change calls was on a full pad), but
  a quarter as often or less. Tests: `tests/text-twin.test.ts`, `tests/pad.e2e.test.ts`.
- **Populations** (2026-12-07, `src/sim/population.ts`; plan retired). A scenario's `population:
  { seed, count?, description?, traits: [{ name, values: [{ value, weight, text, notes }] }],
  generatedOnly?, theoryWords? }` draws one value per trait for every agent, the listed ones first
  and generated ones (named from a fixed list) up to `count`, at most 200. A value adds a sentence to
  the agent's description and may preload notebook lines: prior knowledge the agent really has. The
  draw happens when the scenario is read and is written on each agent (`profile`, `notes`), so the
  manifest's scenario holds it and reading it again draws nothing twice. Trait texts naming a theory
  ("intrinsic motivation", "self-efficacy", ...) are refused unless `theoryWords` is set
  (A-no-theory-performance). Agents may also carry `notes` by hand. Works in both settings (the
  draw is before either). `scenarios/diffusion-population.json`: one holder and seven drawn
  villagers differing in talk and whether they laid a pad before. Plumbing run (text, Qwen, seed 0):
  eight agents with their profiles in the manifest; the holder never passed the rule on, as in the
  6-agent seed-0 run, so only the holder was reached. Tests: `tests/population.test.ts`.

- **Every run on one page** (2026-12-07, `src/sim/runs.ts`). `pnpm sim runs` writes `index.html` in the
  runs folder: one row per run (date, scenario, text or Minecraft, models, agents, length, steps, share
  of failed actions, messages, gifts, inequality, the grove's end, the teaching means against chance,
  probe means), sortable by any column, filterable by text, setting and scenario, e2e tests hideable.
  Each run's id opens its replay, written when a finished run has none. Self-contained, no network.
  Tests: `tests/runs.test.ts`.
- **People in a run** (2026-12-07, `src/sim/humans.ts`; plan `join-as-player` retired). A scenario's
  `humans: ["Name"]` (Minecraft only) waits up to `humanJoinSeconds` (300) for each person to join
  with a real client, tags and places them with the agents, and logs them like agents, every event
  marked `human: true`: an observation every 2 s (position, who is near, where they look, read from
  the agents' clients; a person no agent sees is not observed that moment), public chat as `say`,
  `/msg <agent>` as `whisper`, pickups as `pick_up`, health, food and inventory by server command
  every 10 s, and the final inventory in `summary.json`. The frozen judge grades them with its
  per-agent sections, unchanged: messages, conversation, co-presence, final items. Not logged: a
  person's whispers to another person, or items given by dropping them. How to join:
  `docs/watching.md`. Test: `tests/humans.e2e.test.ts` (a Mineflayer bot stands in for the person:
  placed from 500 blocks away, heard and whispered to by the agents, three apples picked up and
  graded).
- **Counterfactual branches of text runs** (2026-12-07, `docs/branches.md`). `pnpm sim branch <run> --at <s>
  [--remove Name] [--say text] [--set live.setting=value] [--repeat N]`: the run replayed to T from its
  recorded replies (every text run now writes `replies.jsonl`, each reply with its prompt's hash, checked
  on replay), a `checkpoint.json` of the whole state at T, then the change and the live model. An
  unchanged control runs beside the change by default; repeat k of each shares sampling seeds (salt k).
  Replay and not save-and-load because the agents' loops cannot be written to a file, while the text twin
  is sequential and so exact given the replies. Minecraft branching is written down, not built.
  Tested with Qwen (no record): a holder removed just before her first word stopped the spread (0 of 5
  reached); the unchanged control at salt 0 repeated the parent exactly on the live model.
- **Large populations in text** (2026-12-07; Álvaro: "keep developing the engine and everything around
  it"). `scenarios/diffusion-50.json` and `diffusion-100.json` run in the text twin; costs and levers
  in `docs/text-twin.md`, Scale. On this GPU a simulated minute costs 1.7 min of wall time with 12
  agents, 11.6 with 50 (on a shared server) and 15 with 100: the GPU's prompt throughput (about 6,500
  tokens a second, 1,800 tokens a call, 30 calls per agent per simulated minute) is the limit. Built
  for it: `twin: { windowMs }` (agents due on the same window boundary act together, so their calls
  run in parallel, and in agent order, so a branch still replays exactly; `src/sim/clock.ts`),
  `LLM_CONCURRENCY` (calls in flight, 8 by default), the prompt names the 12 nearest players and
  counts the rest, the terminal prints the judge's long pair tables as their 20 largest, the replay
  page no longer spreads every event into one call (Node overflows past about 120,000 events: a long
  run of 100 agents), and `memorySteps: 0` now remembers nothing (it kept everything). A test, not an
  experiment.
- **Incentives and an economy** (2026-12-08, `docs/economy.md`, `src/sim/economy.ts`). A scenario's
  `economy`: a currency per agent and earning rules:
  - a wage per phase or per minute present;
  - test slots right, or only those above chance, with a bonus for an exact pad;
  - a teacher paid per slot each student gained.

  It adds a `pay` action (optionally within a radius) and a World shop (`buy`; `{skill}` sells the
  run's rule into the notebook).
  - Payouts follow the run's own events: the pad the world read, scored with the judge's `scoreTest`.
    The judge is untouched and has no money section: that is a judge change for Álvaro.
  - It is engine-side, so it is the same in both settings. The Minecraft e2e pays one agent within 6
    blocks and refuses one 40 blocks away.
  - `economy.json`, a money column on the runs page, and earnings on the replay.
  - Smoke run with Qwen (`scenarios/teach-skill-v2-paid.json`, seed 0; no record): the money line was
    on every step. Nobody paid or bought (the hint cost 8, students held 3), and nobody earned: the
    post-tests were at or below chance and no student gained, so the teacher's pay stayed 0. The
    plumbing held; whether agents use money at all is a question for when the research is picked.
- **Transmission chains** (2026-12-08, `docs/chains.md`, `src/sim/chain.ts`, `src/analysis/chain.ts`).
  - A scenario's `chain` passes a teach-skill@2 rule along links A → B → C → D. Each lesson has only
    the teacher and the next link; the rest are parked out of sight, and a teacher who has taught has
    left. Each link is then tested alone and graded.
  - Modes: `talk`, `show` (practice pad only, no speech) and `talk-and-show`.
  - The analysis gives the score curve along the chain and the drop at each hand-over.
  - Text twin only; the Minecraft runner refuses a chain.
  - Plumbing check with Qwen3-4B, talk, level 1: all four links exact. Level 1 is too easy to show decay.
- **Mood as state** (2026-12-08, `docs/mood.md`, `src/sim/mood.ts`, `src/analysis/mood.ts`).
  - A scenario's `mood` asks every agent its energy (1 to 5) as a survey probe at the start and every
    N seconds.
  - With `visible`, others see it as how the agent looks ("Ana (3 m, looks tired)"), from reports made
    strictly before the moment, so branches replay exactly. Works in both settings.
  - The analysis correlates each change in an agent's mood with the gap to its neighbours' mood,
    against a shuffled-pairs baseline.
  - Plumbing check with Qwen3-4B on diffusion: reports only 3 to 5, and r 0.32 inside the baseline
    (0.21 to 0.46).
- **Institutions** (2026-12-08, `src/sim/institution.ts`, `docs/institutions.md`). A scenario's
  `institution` sets rules one switch at a time:
  - roles, assigned, read from a population trait, or chosen by each agent at the start;
  - actions by role;
  - speech that is flat, hierarchical (only the lead speaks to all; the others whisper to the lead) or
    a whitelist of whom each role may address;
  - a timetable of periods, each announced by the World, with its own actions, speech and open zones.

  A refused action is told to the agent, costs a second, is logged with its rule, and is counted in
  `institution.json`. The runs page has a `refused` column, and the replay shows roles and periods.
  - Both settings. The Minecraft e2e refuses a walk into a closed hall and allows it once the hall
    opens.
  - Smoke run with Qwen (`scenarios/institution-lecture.json`, seed 0; a test, no record): a lecture
    under a hierarchy, then free time with the hall closed. Students' public words in the lecture
    were refused 13 times and the teacher's never. In free time agents walked back to the closed hall
    100 times, refused each time, though the World had announced it closed and every prompt named
    the open places: the 4B model does not follow a place rule from the prompt alone.
- **How a population developed** (2026-12-09, `src/analysis/development.ts`, `docs/watching.md`). The
  replay cuts a run into days (or about 20 windows) and draws money, items, tests and a rule's reach,
  conversation and proximity networks, probes and refusals per window, per agent or by role or trait;
  the runs page sets runs side by side (ticked, one scenario's, one lives id's). One pass over the log:
  120,000 events of 100 agents in well under a second.
- **Memory on the replay** (2026-12-09, `src/sim/view.ts`, `docs/watching.md`; plan `replay-memory` retired). The
  replay's timeline has insights, skills and lives; a section shows what each agent keeps: its life and age, its
  skills with their verdicts and grades (those its life brought included), its insights. For that the log now
  carries a reflection's insights (`stored`) and each life's start (`life`, `kind: "start"`, what it brings).
- **Heard lines bounded, model errors counted** (2026-12-10; Álvaro: "go"). A listener's prompt outgrew the
  served context and 992 later calls were refused while the summary said "0 without a decision". Now
  `mind.heardChars` (1,500) bounds what one observation shows of what was heard, older lines counted; runs
  recorded before it replay uncapped; `llmErrors` counts refused calls per agent (`docs/text-twin.md`, Scale).
  `pnpm sim run` refuses a seed, `--repeat` or `LLM_CONCURRENCY` that is not a whole number (`src/sim/args.ts`).
- **Seen lines bounded the same way** (2026-12-10; Álvaro: "go"). `mind.seenChars` (300) shows the most recent
  sightings and counts the rest, where each body kept the first 12 and dropped the rest unsaid; the log keeps
  them all. Runs recorded before it replay the old rule (`docs/text-twin.md`, Scale).
- **The whole prompt bounded** (2026-12-10; Álvaro: "go"). `mind.promptChars` (15,000 characters, at most about
  5,000 tokens) leaves out the oldest remembered steps past it and says how many; the current observation and the
  system prompt always stay. `pnpm sim run` checks it against the context the server reports (`max_model_len`).
  Runs recorded before it send every remembered step (`docs/text-twin.md`, Scale).
- **Speaking takes time** (2026-12-10; Álvaro: "go"). A `say` or `whisper` holds its speaker for its length at
  `speechCharsPerSecond` (15, at least 1 s), in both settings, so talk is paced, never refused: a place test's
  talkers had said about 1,325 things each in 600 s. Runs recorded before it speak in no time
  (`docs/text-twin.md`, How it works).

## Decisions

- **Álvaro, 2026-12-09** (/advance decision 8): the research is decided enough to start, and **D-place goes first, in the text twin**; recorded experiments may start. Agents pre-register D-place experiment 1 (field vs shed vs hall, social measures) and run it on the local GPU, with the kill criterion already in directions.md. The hard stop narrows to «experiments in a chosen direction». D-academy stays the research's main direction (decided earlier the same day) and still waits for a stronger model on the lab server; D-place's social measures do not wait on student models.

## Known rough edges

- Peaceful mode keeps hunger full, so `eat` always refuses until a scenario uses another difficulty.
- The judge reads `give` from the giver's side: thrown items may not all be picked up.
- Logging by hand is slow (3 s a log), so a 90 s season fells about 3 trees per agent.

## Next steps, in order

The research layer was bootstrapped on 2026-12-04 (`docs/knowledge/`, `docs/experiments/`). The engine work it
needs, in order, each its own plan in `docs/plans/ready/`:

1. The teach-skill judge, its noise floor (`docs/experiments/2026-12-05-noise-floor-v2.md`, `-v2b`) and rule-based
   skills: done. A grid pad is not built; no direction asks for it.
2. What the academy still needs once it is chosen (zones, beacons, days, probes, populations and
   joining as a player are built): rules on zones, who may enter when, with the academy's structures.
