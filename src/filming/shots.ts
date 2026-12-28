/** What of a recorded run is worth seeing, from its log: people talking or handing things over, cut into shots of a still camera each. */
import { addressee } from "../analysis/look.js";
import type { RunEvent } from "../sim/log.js";
import { speakingMs } from "../sim/scenario.js";
import type { Reel } from "./reel.js";

/** One thing someone did that a viewer can follow: said (`text`), or done (`does`: "gives Bruno bread"). */
export interface Beat { from: number; until: number; agent: string; to?: string; text?: string; does?: string }
export interface Shot { from: number; until: number; people: string[]; beats: Beat[] }

const NEAR = 9, LEVEL = 3, APART_MS = 15_000, LEAD_MS = 700, TAIL_MS = 600, JOIN_MS = 1500, GIVE_MS = 2500, MOST = 3, HOLD_MS = 3500;
type Where = Pick<Reel, "at" | "names">;

const close = (reel: Where, a: string, b: string, t: number): boolean => {
  const p = reel.at(a, t)?.eye, q = reel.at(b, t)?.eye;
  return !!p && !!q && Math.hypot(p.x - q.x, p.z - q.z) <= NEAR && Math.abs(p.y - q.y) < LEVEL;
};

const words = (item: string) => item.replace(/_/g, " ");

/** What was said, handed over and laid, in order; left out is what reached nobody: refused, failed, or said with no one in earshot. */
export function beatsOf(events: readonly RunEvent[], charsPerSecond: number): Beat[] {
  const done = new Map(events.filter((e) => e.type === "result").map((e) => [`${e.agent}/${e.step}`, e]));
  return events.flatMap((e): Beat[] => {
    if (e.type !== "action" || !e.agent) return [];
    const end = done.get(`${e.agent}/${e.step}`), a = e.action as { action: string; text?: string; player?: string; item?: string; block?: string; slot?: number };
    if (!end || end.ok === false || (Array.isArray(end.heard) && !end.heard.length)) return [];
    if (a.action === "say" || a.action === "whisper") return [{ from: e.t, until: e.t + speakingMs(a.text!, charsPerSecond), agent: e.agent, text: a.text!, ...(a.player ? { to: a.player } : {}) }];
    // A gift is a walk up to someone and then a throw: the throw is its end.
    return a.action === "give" ? [{ from: Math.max(e.t, end.t - GIVE_MS), until: end.t + GIVE_MS / 2, agent: e.agent, to: a.player!, does: `gives ${a.player} ${words(a.item!)}` }]
      : a.action === "place_pattern" ? [{ from: e.t, until: end.t + TAIL_MS, agent: e.agent, does: "lays the pattern" }]
      : a.action === "place_at" ? [{ from: e.t, until: end.t + TAIL_MS, agent: e.agent, does: `lays ${words(a.block!)} in slot ${a.slot}` }] : [];
  }).sort((x, y) => x.from - y.from);
}

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Conversations: each beat joins one that is still going on within earshot, or starts another. What someone there has said already is left out. */
export function scenes(beats: readonly Beat[], reel: Where): Beat[][] {
  const out: Beat[][] = [];
  for (const b of beats) {
    if (!reel.at(b.agent, b.from)) continue;
    const s = out.findLast((s) => b.from - s.at(-1)!.until < APART_MS && s.slice(-4).some((x) => x.agent === b.agent || close(reel, x.agent, b.agent, b.from)));
    if (!s) out.push([b]);
    else if (b.does || !s.some((x) => x.text && plain(x.text) === plain(b.text!))) s.push(b);
  }
  return out;
}


/** How long the stretches with something in them last: two who talk at once take the time of one. */
function length(beats: readonly Beat[]): number {
  let ms = 0, end = -Infinity;
  for (const b of beats) { const from = b.from - LEAD_MS, until = b.until + TAIL_MS; ms += Math.max(0, until - Math.max(from, end)); end = Math.max(end, until); }
  return ms;
}

/** How much there is to follow: words, answers between different people, things changing hands. */
function interest(beats: readonly Beat[]): number {
  const v = beats.reduce((n, b, i) => n + (b.does ? 2 : 1) + (i && beats[i - 1].agent !== b.agent ? 1 : 0), 0);
  return new Set(beats.map((b) => b.agent)).size > 1 ? v : v / 3;
}

/** The most telling stretches of a run's conversations that fit in `ms` of film, in the order they happened. */
export function pick(all: readonly Beat[][], ms: number): Beat[][] {
  const chosen: Beat[][] = [];
  let left = ms;
  const pool = [...all];
  while (pool.length) {
    let best: { v: number; i: number; part: Beat[] } | undefined;
    pool.forEach((s, i) => {
      for (let a = 0; a < s.length; a++) for (let b = a + 1; b <= s.length; b++) {
        const part = s.slice(a, b);
        // One place at a time: a film that went back for what others said meanwhile would be hard to follow.
        if (length(part) > left || chosen.some((c) => part[0].from < c.at(-1)!.until + TAIL_MS && part.at(-1)!.until + TAIL_MS > c[0].from - LEAD_MS)) break;
        const v = interest(part);
        if (v > (best?.v ?? 0)) best = { v, i, part };
      }
    });
    if (!best) break;
    chosen.push(best.part); left -= length(best.part); pool.splice(best.i, 1);
  }
  return chosen.sort((a, b) => a[0].from - b[0].from);
}

/** A conversation in shots: one per speaker's turn, with whom they speak to. Two who begin at about once share one; whoever is still speaking at a cut is heard on over the next. */
export function shots(scene: readonly Beat[], reel: Where): Shot[] {
  const out: Shot[] = [];
  for (const b of scene) {
    const here = reel.names.filter((n) => n !== b.agent && close(reel, b.agent, n, b.from));
    const near = (n: string) => { const p = reel.at(n, b.from)!.eye, q = reel.at(b.agent, b.from)!.eye; return Math.hypot(p.x - q.x, p.z - q.z); };
    const spoken = b.to ?? (b.text ? addressee(b.text, here.map((name) => ({ name, distance: near(name) }))) : undefined), before = scene[scene.indexOf(b) - 1]?.agent;
    const with_ = [spoken, before, ...here.sort((x, y) => near(x) - near(y))].find((n): n is string => !!n && n !== b.agent && here.includes(n));
    const people = [b.agent, ...(with_ ? [with_] : [])], last = out.at(-1), from = b.from - LEAD_MS, until = b.until + TAIL_MS;
    const union = last && [...new Set([...last.people, ...people])];
    if (last && union && from < last.until && from - last.from < HOLD_MS && union.length <= MOST) { last.people = union; last.until = Math.max(last.until, until); last.beats.push(b); }
    else if (last && from < last.until + JOIN_MS) { const cut = Math.max(last.from + 1500, from); last.until = cut; out.push({ from: cut, until: Math.max(until, cut + 1500), people, beats: [b] }); }
    else out.push({ from, until, people, beats: [b] });
  }
  return out;
}
