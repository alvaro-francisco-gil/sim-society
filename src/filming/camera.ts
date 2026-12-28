/** Where a camera stands for a shot: one free spot with a clear view of its people for as long as it lasts. It never moves. */
import { solidBlocksOnLine } from "../world/beacons.js";

export interface Spot { x: number; y: number; z: number }
export interface Subject { name: string; eye: Spot; yaw: number }
/** `solid` is a wall, where no camera stands; `filled` is anything at all in a cell, a flower too. */
export interface World { solid(x: number, y: number, z: number): boolean; filled(x: number, y: number, z: number): boolean }
/** The people of a shot, the one it is about first, and the others there, at one of its moments. */
export interface Moment { subjects: readonly Subject[]; others: readonly Subject[] }
export interface Stand { from: Spot; yaw: number; pitch: number }

const between = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const turn = (a: number, b: number) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);

export function centre(points: readonly Spot[]): Spot {
  const mean = (k: keyof Spot) => points.reduce((n, p) => n + p[k], 0) / points.length;
  return { x: mean("x"), y: mean("y"), z: mean("z") };
}

/** Yaw and pitch, in degrees as Minecraft has them, to look from one spot at another. */
export function aim(from: Spot, at: Spot): { yaw: number; pitch: number } {
  const dx = at.x - from.x, dy = at.y - from.y, dz = at.z - from.z;
  return { yaw: (Math.atan2(-dx, dz) * 180) / Math.PI, pitch: (-Math.atan2(dy, Math.hypot(dx, dz)) * 180) / Math.PI };
}

/** The lens: narrower than the game's own, so rooms are not bent and faces are not small. The half angles keep a body well inside. */
export const FOV = 50;
const HALF_WIDE = 33, HALF_HIGH = 19, CLOSEST = 3;

/** Free all round, so no wall fills the picture. */
const roomy = (w: World, p: Spot) => [-0.4, 0, 0.4].every((dx) => [-0.4, 0, 0.4].every((dz) => [-0.3, 0.3].every((dy) => !w.solid(Math.floor(p.x + dx), Math.floor(p.y + dy), Math.floor(p.z + dz)))));

/** How many cells just before the lens hold something: a flower bed or a table edge there hides the lower half of the picture. */
function clutter(w: World, c: Stand): number {
  const a = (c.yaw * Math.PI) / 180, cells = new Set<string>();
  for (const d of [0.5, 1, 1.6, 2.4, 3.2]) for (const side of [-0.9, -0.6, -0.3, 0, 0.3, 0.6, 0.9]) for (const down of [0, 0.35]) {
    const x = Math.floor(c.from.x - Math.sin(a) * d + Math.cos(a) * side * d), y = Math.floor(c.from.y - down * d), z = Math.floor(c.from.z + Math.cos(a) * d + Math.sin(a) * side * d);
    if (w.filled(x, y, z)) cells.add(`${x},${y},${z}`);
  }
  return cells.size;
}

/** Whether someone stands in the way of a look at `to`: within half a block of the line, nearer than it. */
function bodyBetween(from: Spot, to: Spot, others: readonly Subject[]): boolean {
  const d = { x: to.x - from.x, z: to.z - from.z }, l2 = d.x * d.x + d.z * d.z;
  return others.some(({ eye }) => {
    const k = l2 ? ((eye.x - from.x) * d.x + (eye.z - from.z) * d.z) / l2 : 0;
    if (k <= 0 || k >= 0.92 || Math.hypot(eye.x - from.x - k * d.x, eye.z - from.z - k * d.z) > 0.5) return false;
    const y = from.y + (to.y - from.y) * k;
    return y < eye.y + 0.4 && y > eye.y - 1.7;
  });
}

/** Whether nothing at all, a plant or a table either, is in the way of a look at someone; what they stand in is not. */
const clear = (w: World, from: Spot, to: Spot) => { const own = [to.x, to.y, to.z].map(Math.floor); return solidBlocksOnLine(from, to, (x, y, z) => (x !== own[0] || y !== own[1] || z !== own[2]) && w.filled(x, y, z)) === 0; };

/** The share of a person in the picture of a camera, past walls, plants and the others: head, both shoulders, waist. */
export function shows(w: World, c: Stand, s: Subject, others: readonly Subject[] = []): number {
  const { yaw } = aim(c.from, s.eye), a = (yaw * Math.PI) / 180, side = { x: Math.cos(a) * 0.4, z: Math.sin(a) * 0.4 }, { x, y, z } = s.eye;
  return [s.eye, { x: x + side.x, y: y - 0.4, z: z + side.z }, { x: x - side.x, y: y - 0.4, z: z - side.z }, { x, y: y - 0.8, z }].filter((p) => {
    const to = aim(c.from, p);
    return turn(to.yaw, c.yaw) < HALF_WIDE && Math.abs(to.pitch - c.pitch) < HALF_HIGH && clear(w, c.from, p) && !bodyBetween(c.from, p, others);
  }).length / 4;
}

/** How good a stand is at one moment: how much of each it shows, faces, that two are seen side by side, and a middle distance. */
export function worth(w: World, c: Stand, { subjects, others }: Moment): number {
  const near = Math.min(...[...subjects, ...others].map((s) => between(c.from, s.eye)));
  if (near < CLOSEST - 1) return -Infinity;
  const seen = subjects.map((s) => shows(w, c, s, [...subjects, ...others].filter((o) => o.name !== s.name)));
  const face = subjects.map((s) => Math.cos((turn(aim(s.eye, c.from).yaw, s.yaw) * Math.PI) / 180));
  const apart = subjects.length > 1 ? Math.min(...subjects.flatMap((a, i) => subjects.slice(i + 1).map((b) => turn(aim(c.from, a.eye).yaw, aim(c.from, b.eye).yaw)))) : 0;
  const mean = (n: readonly number[]) => n.reduce((a, b) => a + b, 0) / n.length;
  return seen[0] * 12 + mean(seen) * 14 + Math.min(...seen) * 10 + mean(face) * 3 + Math.min(apart, 25) * 0.15 - Math.max(0, CLOSEST - near) * 6 - Math.abs(between(c.from, centre(subjects.map((s) => s.eye))) - 5) * 0.8;
}

/** How much of the one a shot is about is seen from a stand, over all of it. */
export const shown = (w: World, s: Stand, moments: readonly Moment[]): number => moments.reduce((n, m) => n + shows(w, s, m.subjects[0], [...m.subjects.slice(1), ...m.others]), 0) / moments.length;

/** The best stand for a whole shot: judged at its worst moment too. `shown`: how much of the one it is about is seen, over all of it. `not`: a stand a cut should look different from. */
export function stand(w: World, moments: readonly Moment[], not?: Stand): Stand & { worth: number; shown: number } | undefined {
  const c = centre(moments.flatMap((m) => m.subjects.map((s) => s.eye)));
  let best: Stand & { worth: number; shown: number } | undefined;
  for (const d of [3, 4, 5, 6, 7.5, 9]) for (const up of [0.1, 0.6, 1.2, 2]) for (let k = 0; k < 32; k++) {
    const a = (k * Math.PI) / 16, from = { x: c.x + Math.cos(a) * d, y: c.y + up, z: c.z + Math.sin(a) * d };
    if (!roomy(w, from)) continue;
    const s = { from, ...aim(from, { ...c, y: c.y - 0.3 }) }, each = moments.map((m) => worth(w, s, m));
    const same = not && turn(s.yaw, not.yaw) < 30 && between(from, not.from) < 4 ? 4 : 0;
    const v = each.reduce((n, x) => n + x, 0) / each.length + Math.max(-40, Math.min(...each)) / 2 - same - clutter(w, s) * 1.5;
    if (v > (best?.worth ?? -Infinity)) best = { ...s, worth: v, shown: shown(w, s, moments) };
  }
  return best;
}
