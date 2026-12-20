/**
 * What each action costs in the text twin, in virtual milliseconds, so a "90 s season" holds about
 * as many turns as it does in Minecraft. Calibrated on 2026-12-05 from the 121 runs then under
 * SIM_HOME/runs (e2e runs left out): 4,681 decisions, and every action with its result.
 *
 * | Minecraft, measured                                   | median   | mean     |
 * |-------------------------------------------------------|----------|----------|
 * | observation to action (model call, Qwen3-4B on vLLM)  | 350 ms   | 453 ms   |
 * | collect that got logs, per log (walking included)     | 4,774 ms |          |
 * | place_at                                               | 464 ms   | 434 ms   |
 * | give (walk to the player, throw)                      | 964 ms   | 1,643 ms |
 * | go_to_player                                           | 238 ms   | 908 ms   |
 * | go_to                                                  | 51 ms    | 745 ms   |
 * | say, whisper, press                                    | 0 ms     | 0 ms     |
 *
 * (Speaking time is added after a say or whisper by the runner, in both settings: speechCharsPerSecond,
 * src/sim/scenario.ts.)
 * | wait                                                   | as asked |          |
 * | note (the runner's own cost, NOTE_MS)                  | 2,000 ms |          |
 *
 * Walking is distance over WALK_BLOCKS_PER_S (Minecraft's walking speed, 4.3 blocks/s) plus a
 * start-up cost; a walk within the same spot costs the start-up only.
 */
export const TEXT_TIMING = {
  /** Every model call: about its latency on the wall clock (Qwen3-4B on vLLM: median 350 ms,
   *  mean 453 ms). A scripted policy's calls cost nothing, as in Minecraft. */
  thinkMs: 450,
  walkBlocksPerS: 4.3,
  /** Starting to walk, and arriving: the pathfinder's think and the last step. */
  walkStartMs: 200,
  /** Each log felled and picked up, the walk between trunks included. */
  perLogMs: 4000,
  /** Collecting the drops after the last log. */
  pickUpMs: 700,
  placeAtMs: 450,
  giveMs: 800,
  /** A craft: an estimate, not measured (no run had crafted by 2026-12-05). */
  craftMs: 1000,
  /** A failed action still costs a moment (Minecraft answers a refusal in a few ms to a second). */
  refusedMs: 50,
} as const;

export type TextTiming = typeof TEXT_TIMING;

export const walkMs = (blocks: number, t: TextTiming = TEXT_TIMING) => t.walkStartMs + (Math.max(0, blocks) / t.walkBlocksPerS) * 1000;
