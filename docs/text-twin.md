# The text twin

Every scenario runs in two settings: in Minecraft, and in the text twin, with no body.

    pnpm sim run scenarios/teach-skill-v2.json --setting text --backend scripted

The text twin keeps everything but the body: the same scenario file, agents, prompts, briefs, actions,
phases, notebook, log, judge and replay (`view.html`). It exists for D-embodiment
(`docs/knowledge/directions.md`): what does the embodied world show that text-only agents do not? Code:
`src/world/text/` (the world and the action costs), `src/sim/text-run.ts` (the run), `src/sim/clock.ts`
(the clock).

## How it works

- **Places, not terrain.** Agents stand at points on a flat plane (y 65). The layout copies Minecraft's: the
  agents start around the centre, the grove sits east of them, the practice pad 10 blocks east, one test pad
  per student every `spacing` blocks south, the teacher's lodge 40 blocks west. A point within 6 blocks of
  one of these is that place.
- **Actions happen at once, then cost time.** An action's effect lands when it starts and its time then
  passes; an action that would outlast its time left does not happen (in Minecraft it is stopped part way).
  Costs are in `src/world/text/timing.ts`, measured from 121 Minecraft runs on 2026-12-05: each model call 450 ms
  (about its latency, Qwen3-4B on vLLM; a scripted policy's calls cost nothing, as in Minecraft), a log 4 s plus walking, `place_at` 450 ms, walking at
  4.3 blocks/s, `wait` what it asks, `note` the runner's 2 s.
- **Speaking takes time, in both settings.** A `say` or `whisper` lands at once and then holds its speaker
  for its length over `speechCharsPerSecond` (15 by default, about 150 words a minute), at least 1 s: a
  150-character line 10 s, "hi" 1 s. The runner adds it after the body acts (`src/sim/run.ts`), so in
  Minecraft the agent waits that long after chatting and the two settings pace talk alike; near the end the
  wait is cut at the budget. Talk is never refused or limited, only paced. Without it a say cost only the
  model call, and four Qwen3-4B agents in a 600 s place test said about 1,325 things each (2026-12-10); the
  place runs' messages average 68 characters, about 4.5 s each now, so a talker makes about 120 steps in
  600 s. `"speechCharsPerSecond": null` turns it off; runs recorded before it have it `null`, so their
  branches and replays keep their clocks (`recordedScenario`, `src/sim/scenario.ts`).
- **A virtual clock.** Time jumps ahead whenever every agent is waiting, so a 270 s scenario takes as long as
  its model calls. One agent acts at a time: a model call holds the clock. With a scripted policy a run is
  the same every time (in Minecraft it is not: agents race in real time). A scenario's
  `twin: { windowMs }` lets agents act together instead (see Scale).
- **Seeing.** Public chat reaches everyone (Minecraft's chat is server-wide); whispers reach one agent.
  With a scenario's `hearing` (`src/world/hearing.ts`), a `say` reaches only agents within
  `sayRadius` blocks on the plane, and `whisperRadius` limits whispers; the plane has no walls, so
  `wallsBlock` works in Minecraft only.
  Players within 64 blocks are seen, with their distance; what others do within 16 blocks shows in *Seen*
  ("a oak_log was broken near Ana", "a red_wool was placed near Tomas"), as on the Minecraft body.
- **Beacons** work on the plane: the same scan, thresholds and files, with no walls.

- **Branches.** Every text run records its model replies (`replies.jsonl`), so any moment of it can be
  replayed exactly and continued with one change: `pnpm sim branch` (`docs/branches.md`).

## What the text twin cannot express

What it leaves out is what D-embodiment measures. Per scenario:

| Scenario | What Minecraft has and the text twin does not |
|---|---|
| all | Terrain, obstacles and getting stuck; a walk that ends short of its goal; the world refusing an action (a placement refused from the edge of a block, a log out of reach); real-time races between agents; the model's latency varying; agents' bodies in each other's way |
| grove-commons | Felling log by log (a stopped collect gets nothing, not part); logs dropping and lying on the ground, or picked up by someone else; trees seen at a distance through leaves; the grove regrowing as blocks |
| teach-skill | A demonstration happening in front of a student: the twin shows the practice pad's state each step, which Minecraft also shows, but not the teacher walking and placing; standing where you can reach a slot |
| hello-world | Chests, placing blocks freely, eating: `place`, `store`, `take`, `look_in_chest` and `eat` are refused ("not possible in the text world"). `craft` and `smelt` know the engine's recipes (src/world/recipes.ts: a team project's quests) and need no crafting table or furnace; a smelt takes 10 s an item |
| beacons | Walls between people and rooms: the signal falls with distance only |
| buildings | Walls, a roof and a door: the twin describes a building in the same words, but walking ignores it (docs/buildings.md) |
| grounds | Blocks breaking in place and drops lying on the ground: a collect in the grounds takes the nearest blocks and their items at once, a sugar cane by the block, not the column (src/world/grounds.ts) |

## Scale

`scenarios/diffusion-50.json` and `scenarios/diffusion-100.json` are `diffusion-12` with 50 and 100
villagers (drawn by `population`, each with one of `diffusion-12`'s twelve tempers), homes 8 apart, a
voice of 6 blocks, and `twin: { windowMs: 450 }`. The runs below used an earlier form of these files
that listed the agents by hand (other names, the same tempers); the prompts are the same size. Scale
tests, not experiments: nothing below is a finding about the spread.

**Windows.** Without one, one agent acts at a time, so 100 agents make 100 model calls one after
another per round. With `twin: { windowMs }` every sleep ends on the next multiple of windowMs and
everyone due at that moment wakes together, so their calls go to the server at once
(`LLM_CONCURRENCY` caps how many are in flight, 8 by default). The price: each wake-up is up to
windowMs late (450 ms, one think, on average about 225 ms per sleep). Those waking together act in
agent order, whatever order their replies come back in, so a run is still the same given the same
replies and can be branched (`docs/branches.md`; tested in `tests/branch.test.ts` with replies
returning in random order).

**Cost** (2026-12-07, Qwen3-4B AWQ on the RTX 4070 SUPER, one vLLM server with `--max-num-seqs 32`,
memory 8 steps; a 90 s protocol: 60 s mingling, 30 s test; `LLM_CONCURRENCY=16`):

| Agents | Window | Server | Wall time per simulated minute | Model calls per simulated minute | Prompt tokens per call | Prompt tokens per simulated minute | Log per simulated minute |
|---|---|---|---|---|---|---|---|
| 12 | none | alone | 2.0 min | 365 | 1,770 | 0.64 M | 0.5 MB |
| 12 | 450 ms | alone | 1.7 min | 420 | 1,790 | 0.75 M | 0.6 MB |
| 12 | none (270 s protocol) | shared | 4.5 min | 350 | 2,090 | 0.73 M | 0.4 MB |
| 12 | 450 ms | shared | 4.5 min | 400 | 1,790 | 0.72 M | 0.5 MB |
| 50 | 450 ms | shared | 11.6 min | 1,500 | 1,850 | 2.8 M | 3.5 MB |
| 100 | 450 ms | alone | 15 min | 3,100 | 1,860 | 5.8 M | 10.7 MB |

"Shared": other test runs used the same server meanwhile (up to five). Runs:
`20261207-103938-diffusion-12…`, `…104240…`, `…093250…`, `…095238…`, `…095926-diffusion-50…`,
`…101649-diffusion-100…` under `SIM_HOME/runs`.

What it shows:

- **The GPU's prompt throughput is the limit.** Each call carries about 1,800 prompt tokens (the
  system prompt, about 300, and eight remembered steps) and returns about 22. Calls scale with agents
  (about 30 per agent per simulated minute), and wall time with prompt tokens: alone, the server
  computed 5,300 prompt tokens a second one call at a time, 7,500 with the window (12 agents) and
  6,500 with 100 agents. On this GPU the window is worth about a fifth: 2.0 → 1.7 min at 12 agents;
  at 100, one call at a time at the 12-agent rate (3 calls a second) would take about 17 min per
  simulated minute against the 15 measured. On a server whose prompts are cheap (a bigger GPU) each
  call's time is mostly its answer, which batches, and the window is what lets 100 agents use it.
- **The levers, cheapest first:** fewer remembered steps (`mind.memorySteps`: prompt tokens fall
  about 190 per step left out); remembered steps as changes (`mind.history: "changes"`,
  `docs/memory.md`); a shorter protocol; a server with room to batch prompts (a larger
  `--max-num-batched-tokens`, a bigger GPU). The prefix cache does not help at this size: the KV
  cache holds 32,768 tokens, about sixteen agents' prompts, so an agent's last prompt is gone by its
  next turn (a layout for the cache was tried and dropped, 2026-12-07).
- **Prompts stay bounded.** The prompt names the 12 nearest players and counts the rest ("and 87 more
  further away"); the log keeps them all, because the judge's co-presence reads every pair. What an
  agent heard since its last step is shown up to `mind.heardChars` characters (1,500 by default), the
  most recent lines, the rest counted ("(41 earlier messages not shown)"); the log keeps every line.
  Without it a listener in a busy hall heard about 40 lines a step, its prompt passed the 6,144 tokens
  vLLM serves at step 9 and every later call was refused (place-hall seed 1, 2026-12-09); with it that
  prompt stays about 4,500 tokens. What others were seen doing is shown the same way, up to
  `mind.seenChars` characters (300 by default, about the 12 sightings shown before), the most recent
  ones, the rest counted ("(65 earlier sightings not shown)"); before it each body kept the first 12 and
  dropped the rest unsaid, and the log only had those. Runs recorded before either cap have it `null`:
  all heard lines, the first 12 sightings, so their branches and replays rebuild the same prompts. Those
  caps bound each part; `mind.promptChars` bounds the whole (15,000 characters by default, at most
  about 5,000 tokens): past it the oldest remembered steps are left out and counted ("(3 earlier steps
  not shown)"), never the current observation or the system prompt. A prompt whose eight remembered
  steps were each full of talk, sightings and named players measured 7,920 tokens without it and 4,650
  with it, keeping 4 of the 8 (`src/sim/scenario.ts`). `pnpm sim run` reads the context the model
  server serves and refuses a budget that does not fit it. Runs recorded before it have it `null`. A refused or failed call is counted per agent as `llmErrors` in
  `summary.json`, in the terminal's line per agent, in the replay's table and on the runs page.
- **Logs grow with agents squared**: every observation lists every player within 64 blocks. A
  scripted 270 s run of 100 agents wrote 56 MB (75,000 events); judge, analysis and replay read it in
  about 3 s together. The terminal prints the judge's pair tables whole up to 20 pairs and as their
  20 largest beyond (`judge.json` keeps all).

## Checked

- `tests/text-twin.test.ts` (unit, CI): the clock, the grove's rule, every action, teach-skill@2's noise floor
  (told students perfect, guessers near chance), the same events twice with a scripted policy, the grove's
  seasons on virtual time.
- `tests/twin.e2e.test.ts` (e2e, needs the server): the same scripted students in both settings make the same
  placements, see their pads described in the same words, and are graded the same (A-text-twin-equivalent, where
  the body plays no part).
