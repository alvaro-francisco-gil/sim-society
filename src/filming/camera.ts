/** Where the camera stands: a free spot with a clear view of the people a moment is about, held until the view is lost. */
import { solidBlocksOnLine } from "../world/beacons.js";
import type { Spot } from "./cues.js";

export interface Subject { name: string; eye: Spot; yaw: number }
export interface World { solid(x: number, y: number, z: number): boolean }

const between = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const sees = (w: World, from: Spot, to: Spot): boolean => solidBlocksOnLine(from, to, (x, y, z) => w.solid(x, y, z)) === 0;

export function centre(subjects: readonly Subject[]): Spot {
  const mean = (k: keyof Spot) => subjects.reduce((n, s) => n + s.eye[k], 0) / subjects.length;
  return { x: mean("x"), y: mean("y"), z: mean("z") };
}

/** Yaw and pitch, in degrees as Minecraft has them, to look from one spot at another. */
export function aim(from: Spot, at: Spot): { yaw: number; pitch: number } {
  const dx = at.x - from.x, dy = at.y - from.y, dz = at.z - from.z;
  return { yaw: (Math.atan2(-dx, dz) * 180) / Math.PI, pitch: (-Math.atan2(dy, Math.hypot(dx, dz)) * 180) / Math.PI };
}

/** Half of what the picture takes in, side to side, in degrees; less than the game's own, so a body is well inside it. */
const HALF_VIEW = 40;

/** Whether someone is in the picture of a camera at `from` looking at `at`, with most of them clear of walls and of the others. */
export function inPicture(w: World, from: Spot, at: Spot, s: Subject, others: readonly Subject[] = []): boolean {
  const looks = aim(from, at), there = aim(from, s.eye), turn = Math.abs(((there.yaw - looks.yaw + 540) % 360) - 180);
  return turn < HALF_VIEW && Math.abs(there.pitch - looks.pitch) < HALF_VIEW * 0.7 && shows(w, from, s, others) >= 0.5;
}

/** Free all round, so no wall fills the picture. */
const roomy = (w: World, p: Spot) => [-0.4, 0, 0.4].every((dx) => [-0.4, 0, 0.4].every((dz) => [-0.3, 0.3].every((dy) => !w.solid(Math.floor(p.x + dx), Math.floor(p.y + dy), Math.floor(p.z + dz)))));

/** Whether someone stands in the way of a look at `to`: within half a block of the line, nearer than it. */
function bodyBetween(from: Spot, to: Spot, others: readonly Subject[]): boolean {
  const d = { x: to.x - from.x, z: to.z - from.z }, l2 = d.x * d.x + d.z * d.z;
  return others.some(({ eye }) => {
    const k = l2 ? ((eye.x - from.x) * d.x + (eye.z - from.z) * d.z) / l2 : 0;
    if (k <= 0 || k >= 0.92 || Math.hypot(eye.x - from.x - k * d.x, eye.z - from.z - k * d.z) > 0.5) return false;
    const y = from.y + (to.y - from.y) * k;
    return y < eye.y + 0.7 && y > eye.y - 1.7;
  });
}

/** The share of a person in view, past walls and the others: head, both shoulders, and over the head, where their words are. */
export function shows(w: World, from: Spot, s: Subject, others: readonly Subject[] = []): number {
  const { yaw } = aim(from, s.eye), side = { x: Math.cos((yaw * Math.PI) / 180) * 0.6, z: Math.sin((yaw * Math.PI) / 180) * 0.6 }, { x, y, z } = s.eye;
  return [s.eye, { x: x + side.x, y: y - 0.3, z: z + side.z }, { x: x - side.x, y: y - 0.3, z: z - side.z }, { x, y: y + 1, z }].filter((p) => sees(w, from, p) && !bodyBetween(from, p, others)).length / 4;
}

/** The point `length` blocks back along a walked trail (its last point is where the walker is now), or none when it is shorter. */
export function behind(trail: readonly Spot[], length: number): Spot | undefined {
  let left = length;
  for (let i = trail.length - 1; i > 0; i--) {
    const d = between(trail[i], trail[i - 1]);
    if (d >= left) { const k = left / d, a = trail[i], b = trail[i - 1]; return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k }; }
    left -= d;
  }
  return undefined;
}

/** How good a spot is: how much of the subjects it sees, then their faces, the others in view, and a middle distance. */
export function worth(w: World, p: Spot, subjects: readonly Subject[], others: readonly Subject[]): number {
  const seen = subjects.filter((s) => sees(w, p, s.eye));
  if (!seen.length) return -Infinity;
  const face = (s: Subject) => { const a = (aim(s.eye, p).yaw - s.yaw) * (Math.PI / 180); return Math.cos(a); };
  const near = subjects.reduce((n, s) => Math.min(n, between(p, s.eye)), Infinity);
  return seen.reduce((n, s) => n + shows(w, p, s, [...subjects, ...others].filter((o) => o.name !== s.name)), 0) * 12 + seen.reduce((n, s) => n + face(s), 0) * 2 + others.filter((s) => between(p, s.eye) < 14 && sees(w, p, s.eye)).length * 0.6 - Math.abs(between(p, centre(subjects)) - 5) * 0.8 - (near < 3 ? 8 : 0);
}

export function stand(w: World, subjects: readonly Subject[], others: readonly Subject[]): Spot | undefined {
  const c = centre(subjects);
  let best: { p: Spot; v: number } | undefined;
  for (const d of [1.8, 2.6, 3.5, 5, 6.5, 8.5]) for (const up of [0.2, 0.7, 1.1, 2.4]) for (let k = 0; k < 24; k++) {
    const a = (k * Math.PI) / 12, p = { x: c.x + Math.cos(a) * d, y: c.y + up, z: c.z + Math.sin(a) * d };
    if (!roomy(w, p)) continue;
    const v = worth(w, p, subjects, others);
    if (v > (best?.v ?? -Infinity)) best = { p, v };
  }
  return best?.p;
}
