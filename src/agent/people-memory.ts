/**
 * What an agent keeps of each other person (docs/memory.md, "Memories of people"): what it lived with them, in its own
 * words, "POWERVARO hit me (day 1, lunch)", "I saw POWERVARO hit Tomas (day 3, project)". Shown in the prompt whenever
 * one of them is near or named, kept through the nights and, with a life, across runs. It holds no rule, fine or
 * verdict: what the agent does with it is its own (docs/institutions.md, "Hits").
 *
 * What it keeps for now: hits felt and seen (src/world/hits.ts). A hit only heard has no names, so nothing to keep.
 */
import { z } from "zod";
import type { MindPart } from "./mind.js";
import type { Observation } from "./observation.js";

export const PeopleConfig = z.object({
  /** At most this many characters of memories of people in the prompt; the most recent first. */
  promptChars: z.number().int().min(40).max(4000).default(400),
  /** A person this near (blocks) is near enough to bring them to mind. */
  nearBlocks: z.number().min(1).default(16),
});
export type PeopleConfig = z.infer<typeof PeopleConfig>;

/** One thing lived with others, counted when it happens again: who it is about, what it was, when first and last. */
export interface Recollection { about: string[]; text: string; count: number; first: string; last: string; step: number }
export interface PeopleState { step: number; kept: Recollection[] }

/** "lunch-1" as "day 1, lunch"; "free-afternoon-2" as "day 2, free afternoon"; a tour's stop as the presentation day. */
export function whenWords(phase: string | undefined): string {
  if (!phase) return "earlier";
  if (phase.startsWith("tour-")) return "presentation day";
  const m = /^(.*)-(\d+)$/.exec(phase);
  return m ? `day ${m[2]}, ${m[1].replace(/-/g, " ")}` : phase.replace(/-/g, " ");
}

const times = (n: number) => (n === 1 ? "" : n === 2 ? " twice" : ` ${n} times`);

/** A recollection as the agent reads it: "POWERVARO hit me 3 times (day 1, lunch to day 3, project)". */
export function recollectionLine(r: Recollection): string {
  return `${r.text}${times(r.count)} (${r.first === r.last ? r.first : `${r.first} to ${r.last}`})`;
}

export class PeopleMemory implements MindPart {
  readonly name = "people";
  private s: PeopleState;
  /** When it is now, in the agent's words (the period and its day): set by the runner. */
  when: () => string = () => "earlier";

  constructor(readonly me: string, readonly c: PeopleConfig, from?: PeopleState) {
    this.s = from ? { step: from.step, kept: from.kept.map((r) => ({ ...r, about: [...r.about] })) } : { step: 0, kept: [] };
  }

  /** Something lived with others: the same again (same text) counts once more, with its last time. */
  keep(about: string[], text: string): void {
    const now = this.when(), had = this.s.kept.find((r) => r.text === text);
    if (had) { had.count++; had.last = now; had.step = this.s.step; return; }
    this.s.kept.push({ about, text, count: 1, first: now, last: now, step: this.s.step });
  }

  /** What this observation brings to keep: the hits felt and seen. */
  private take(o: Observation): void {
    for (const h of o.hits ?? []) {
      if (!h.by || h.by === this.me) continue;
      if (h.how === "felt") this.keep([h.by], `${h.by} hit me`);
      else if (h.how === "saw" && h.victim) this.keep([h.by, h.victim], `I saw ${h.by} hit ${h.victim}`);
    }
  }

  /** Who is on the agent's mind now: near it, in a hit it noticed, or speaking to it. */
  static present(o: Observation, nearBlocks: number): Set<string> {
    const out = new Set<string>();
    for (const p of o.nearbyPlayers) if (p.distance <= nearBlocks) out.add(p.name);
    for (const h of o.hits ?? []) { if (h.by) out.add(h.by); if (h.victim) out.add(h.victim); }
    for (const c of o.chat) out.add(c.from);
    return out;
  }

  /** Whether a text names someone, as a word (so "Ana" is not found in "Banana"). */
  static names(text: string, who: string): boolean {
    return new RegExp(`\\b${who.replace(/[^A-Za-z0-9_]/g, "")}\\b`, "i").test(text);
  }

  recall(o: Observation): string | undefined {
    this.s.step++;
    this.take(o);
    if (!this.s.kept.length) return undefined;
    const here = PeopleMemory.present(o, this.c.nearBlocks);
    const said = [...o.chat.map((c) => c.text), ...(o.seen ?? [])].join(" ");
    const shown = this.s.kept.filter((r) => r.about.some((p) => here.has(p) || PeopleMemory.names(said, p)));
    if (!shown.length) return undefined;
    const lines: string[] = [];
    let used = 0;
    for (const r of [...shown].sort((a, b) => b.step - a.step)) {
      const line = `  - ${recollectionLine(r)}`;
      if (lines.length && used + line.length > this.c.promptChars) break;
      lines.push(line);
      used += line.length;
    }
    return ["What you remember of people here (what you lived with them; only you know it):", ...lines].join("\n");
  }

  state(): PeopleState { return { step: this.s.step, kept: this.s.kept.map((r) => ({ ...r, about: [...r.about] })) }; }
}
