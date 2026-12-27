/** The cut of a film: the seconds when all there is to see is someone walking run fast, and nobody is ever cut away mid-step. */
import type { Line } from "./film.js";

export interface Part { from: number; until: number; speed: number }
export interface Span { from: number; until: number }

export const FAST = 6;
/** How much of a long walk is seen as it was: setting off, and arriving. */
const SETS_OFF = 4000, ARRIVES = 2500, WORTH = 3000;

/** The footage in parts: `walks` are the stretches with nothing but walking, `blinks` the instants after the camera moved far, before the game drew what is there. */
export function cut(total: number, walks: readonly Span[], blinks: readonly Span[]): Part[] {
  const fast = walks.map((w) => ({ from: w.from + SETS_OFF, until: w.until - ARRIVES })).filter((w) => w.until - w.from >= WORTH);
  const marks = [...new Set([0, total, ...[...fast, ...blinks].flatMap((s) => [s.from, s.until])])].filter((t) => t >= 0 && t <= total).sort((a, b) => a - b);
  const within = (spans: readonly Span[], a: number, b: number) => spans.some((s) => s.from <= a && b <= s.until);
  const parts: Part[] = [];
  for (let i = 1; i < marks.length; i++) {
    const [from, until] = [marks[i - 1], marks[i]], speed = within(fast, from, until) ? FAST : 1, last = parts.at(-1);
    if (within(blinks, from, until)) continue;
    if (last && last.until === from && last.speed === speed) last.until = until; else parts.push({ from, until, speed });
  }
  return parts;
}

/** When a moment of the footage comes in the film. */
export function when(parts: readonly Part[], t: number): number {
  let at = 0;
  for (const p of parts) {
    if (t <= p.from) break;
    at += (Math.min(t, p.until) - p.from) / p.speed;
  }
  return at;
}

export const retime = (parts: readonly Part[], lines: readonly Line[]): Line[] => lines.map((l) => ({ ...l, from: when(parts, l.from), until: when(parts, l.until) }));

/** The parts as an ffmpeg filter graph from [0:v] to [cut]. */
export function graph(parts: readonly Part[]): string {
  const s = (ms: number) => (ms / 1000).toFixed(3);
  return [`[0:v]split=${parts.length}${parts.map((_, i) => `[i${i}]`).join("")}`,
    ...parts.map((p, i) => `[i${i}]trim=${s(p.from)}:${s(p.until)},setpts=(PTS-STARTPTS)/${p.speed}[p${i}]`),
    `${parts.map((_, i) => `[p${i}]`).join("")}concat=n=${parts.length}:v=1,fps=30[cut]`].join(";");
}
