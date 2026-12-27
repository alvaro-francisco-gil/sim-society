/** What the measured text boxes of a frame must hold: on screen, not cut, legible, and clear of each other. */
import { type Film, HEIGHT, WIDTH } from "./story.js";

export interface Measured { name: string; x: number; y: number; w: number; h: number; font: number; clipped: boolean }

export const MARGIN = 40, MIN_FONT = 24;

/** The end of every sentence, when all it shows is on screen. */
export const reviewFrames = (film: Film): number[] => film.scenes.flatMap((s) => s.beats.map((b) => s.from + b.to - 1));

export function faults(frame: number, boxes: Measured[]): string[] {
  const out: string[] = [], add = (m: string) => out.push(`frame ${frame}: ${m}`);
  if (!boxes.some((b) => b.name === "caption")) add("no caption");
  for (const b of boxes) {
    if (b.x < MARGIN || b.y < MARGIN || b.x + b.w > WIDTH - MARGIN || b.y + b.h > HEIGHT - 10) add(`${b.name} runs off the screen`);
    if (b.clipped) add(`${b.name} does not fit its box`);
    if (b.font < MIN_FONT) add(`${b.name} is too small to read (${b.font}px)`);
  }
  boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => {
    if (Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 2 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 2) add(`${a.name} overlaps ${b.name}`);
  }));
  return out;
}
