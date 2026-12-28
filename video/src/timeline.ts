/** When everything happens: each sentence lasts as long as it is spoken, plus a breath; footage plays to its end. */
import { FPS, type Beat, type Film, type FilmScene } from "./story.js";

const LEAD = 12, BREATH = 12, TAIL = 24;

export function timeline(head: Omit<Film, "scenes" | "frames">, scenes: FilmScene[], spoken: { audio: string; seconds: number }[]): Film {
  let at = 0, k = 0;
  const out = scenes.map((s) => {
    let f = LEAD;
    const beats: Beat[] = s.say.map(() => {
      const v = spoken[k++], from = f, to = from + Math.ceil(v.seconds * FPS);
      f = to + BREATH;
      return { from, to, audio: v.audio };
    });
    const frames = Math.max(f - BREATH + TAIL, s.kind === "footage" ? Math.ceil(s.seconds * FPS) : 0), from = at;
    at += frames;
    return { ...s, from, frames, beats };
  });
  return { ...head, scenes: out, frames: at };
}
