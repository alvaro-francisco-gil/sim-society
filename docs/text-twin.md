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
  4.3 blocks/s, `say` and `whisper` nothing, `wait` what it asks, `note` the runner's 2 s.
- **A virtual clock.** Time jumps ahead whenever every agent is waiting, so a 270 s scenario takes as long as
  its model calls. One agent acts at a time: a model call holds the clock. With a scripted policy a run is
  the same every time (in Minecraft it is not: agents race in real time).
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
| hello-world | Crafting, chests, placing blocks freely, eating: `craft`, `place`, `store`, `take`, `look_in_chest` and `eat` are refused ("not possible in the text world") |
| beacons | Walls between people and rooms: the signal falls with distance only |

## Checked

- `tests/text-twin.test.ts` (unit, CI): the clock, the grove's rule, every action, teach-skill@2's noise floor
  (told students perfect, guessers near chance), the same events twice with a scripted policy, the grove's
  seasons on virtual time.
- `tests/twin.e2e.test.ts` (e2e, needs the server): the same scripted students in both settings make the same
  placements, see their pads described in the same words, and are graded the same (A-text-twin-equivalent, where
  the body plays no part).
