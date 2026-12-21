/**
 * Hits are seen, not judged (docs/institutions.md, "Hits"): no rule, fine or verdict follows a hit, as in life there is no
 * certain record of what happened. Who noticed it, and how, is all the world gives:
 *
 * - the one hit feels it: "POWERVARO hit you";
 * - anyone within SEE_BLOCKS with nothing solid between their eyes and the hit, facing within FACING_DEGREES of it,
 *   saw it: "You saw POWERVARO hit Tomas";
 * - anyone else within HEAR_BLOCKS heard it, with no names: "You heard a hit nearby".
 *
 * Each heads the agent's next observation as a "Just now:" line (src/agent/observation.ts), apart from what it saw
 * others do, and a mind with `mind.people` remembers it of the hitter (src/agent/people-memory.ts).
 *
 * Agents have no hit action: the hits come from people (src/world/minecraft/hits.ts reads them off the server).
 */
import type { Vec } from "./beacons.js";

export const SEE_BLOCKS = 12;
export const HEAR_BLOCKS = 8;
/** How far off where one faces a hit can be and still be seen: half of a person's field of view, roughly. */
export const FACING_DEGREES = 60;

export interface Hit { by: string; victim: string; at: Vec }
/** One who may notice: where their eyes are and where they face (Mineflayer's yaw: 0 faces -z, growing toward -x). */
export interface Onlooker { name: string; eye: Vec; yaw: number }
export type Noticed = "felt" | "saw" | "heard";
/** What one body noticed of a hit: who hit whom, unless only heard. */
export interface HitNoticed { how: Noticed; by?: string; victim?: string }
export interface Perceived extends HitNoticed { name: string; distance: number; line: string }

/** Is a spot within FACING_DEGREES of where one faces, on the ground plane? */
export function facing(o: Onlooker, at: Vec): boolean {
  const dx = at.x - o.eye.x, dz = at.z - o.eye.z, d = Math.hypot(dx, dz);
  if (d < 1) return true;
  const fx = -Math.sin(o.yaw), fz = -Math.cos(o.yaw);
  return (dx * fx + dz * fz) / d >= Math.cos((FACING_DEGREES * Math.PI) / 180);
}

/**
 * Who noticed a hit, and the line each is shown. clear(from, to): nothing solid on the line between two spots. The
 * hitter notices nothing they did not already know.
 */
export function perceive(hit: Hit, onlookers: readonly Onlooker[], clear: (from: Vec, to: Vec) => boolean): Perceived[] {
  const out: Perceived[] = [];
  for (const o of onlookers) {
    if (o.name === hit.by) continue;
    const distance = Math.round(Math.hypot(hit.at.x - o.eye.x, hit.at.y - o.eye.y, hit.at.z - o.eye.z) * 10) / 10;
    if (o.name === hit.victim) out.push({ name: o.name, how: "felt", by: hit.by, victim: hit.victim, distance, line: `${hit.by} hit you` });
    else if (distance <= SEE_BLOCKS && facing(o, hit.at) && clear(o.eye, hit.at)) out.push({ name: o.name, how: "saw", by: hit.by, victim: hit.victim, distance, line: `You saw ${hit.by} hit ${hit.victim}` });
    else if (distance <= HEAR_BLOCKS) out.push({ name: o.name, how: "heard", distance, line: "You heard a hit nearby" });
  }
  return out;
}
