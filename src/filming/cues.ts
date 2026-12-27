/**
 * A stretch of a run's log as stage directions: where each agent stood when it began, and who then walked where, said
 * what, handed over what, and when. Read from the log alone, so what is acted out for the camera is what happened.
 */
import type { RunEvent } from "../sim/log.js";

export interface Spot { x: number; y: number; z: number }
export type Cue = { agent: string; from: number; until: number } & (
  /** `near`: whom they walked up to. */
  | { kind: "walk"; spot: Spot; near?: string }
  | { kind: "speak"; text: string; to?: string }
  | { kind: "give"; item: string; count: number; to: string }
  | { kind: "work"; item?: string }
);
export interface Take { start: Record<string, Spot>; cues: Cue[] }

type Logged = RunEvent & { t: number; agent?: string; step?: number };
const same = (a: Spot, b: Spot) => a.x === b.x && a.y === b.y && a.z === b.z;

export function take(events: readonly RunEvent[], from: number, to: number): Take {
  const start: Take["start"] = {}, cues: Cue[] = [];
  const by = new Map<string, Logged[]>();
  for (const e of events as Logged[]) if (e.agent && ["observation", "action", "result"].includes(e.type)) by.set(e.agent, [...(by.get(e.agent) ?? []), e]);
  for (const [agent, log] of by) {
    const spots = log.filter((e) => e.type === "observation").map((e) => ({ t: e.t, step: e.step, spot: (e.observation as { position: Spot }).position }));
    const first = spots.findLast((s) => s.t <= from) ?? spots[0];
    if (!first) continue;
    start[agent] = first.spot;
    let here = first.spot;
    for (const e of log) {
      if (e.type !== "action" || e.t < from || e.t >= to) continue;
      const done = log.find((r) => r.type === "result" && r.step === e.step), end = done?.t ?? to;
      const a = e.action as Record<string, unknown> & { action: string }, ok = done?.ok !== false;
      const next = spots.find((s) => s.t >= end && s.step !== e.step)?.spot;
      if (next && !same(next, here)) { cues.push({ kind: "walk", agent, from: e.t, until: end, spot: next, ...(a.player && ok ? { near: String(a.player) } : {}) }); here = next; }
      if (!ok) continue; // refused speech reached nobody; a craft or a gift that failed changed nothing
      const span = { agent, from: e.t, until: end };
      if (a.action === "say" || a.action === "whisper") cues.push({ ...span, kind: "speak", text: String(a.text), ...(a.player ? { to: String(a.player) } : {}) });
      else if (a.action === "give") cues.push({ ...span, kind: "give", item: String(a.item), count: Number(a.count), to: String(a.player) });
      else if (["craft", "smelt", "collect", "place", "place_at"].includes(a.action)) cues.push({ ...span, kind: "work", ...(a.action === "craft" ? { item: String(a.item) } : {}) });
    }
  }
  return { start, cues: cues.sort((a, b) => a.from - b.from || a.agent.localeCompare(b.agent)) };
}

/** Words a bubble holds at once. */
export const PAGE_CHARS = 110;

/** Speech cut into bubbles at the ends of sentences, or of words when a sentence is long: every word is kept. */
export function pages(text: string, max = PAGE_CHARS): string[] {
  const out: string[] = [];
  let page = "";
  for (const part of text.trim().split(/(?<=[.!?])\s+/).flatMap((s) => (s.length <= max ? [s] : s.split(/\s+/)))) {
    if (page && page.length + 1 + part.length > max) { out.push(page); page = part; } else page = page ? `${page} ${part}` : part;
  }
  return page ? [...out, page] : out;
}
