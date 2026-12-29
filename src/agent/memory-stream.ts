/**
 * A memory stream, after Generative Agents (Park et al., 2023; docs/memory.md): every step the agent stores
 * what it heard, saw and did, each with an importance; before each decision the memories that score best on
 * recency, importance and relevance to the moment are put in its prompt, within a token budget; and when
 * enough has happened it reflects, writing insights that are stored as memories that weigh more.
 *
 * Two departures from the paper, both for a shared GPU: importance comes from a fixed table by kind, not a
 * model call per memory; relevance is BM25 (src/agent/bm25.ts), not embeddings. Both are deterministic, so a
 * branch's replay stays exact.
 */
import { z } from "zod";
import { Action, CHANGES_WORLD, Decision } from "./actions.js";
import { approxTokens, bm25, tokens } from "./bm25.js";
import type { MindPart, OutOfTurn } from "./mind.js";
import type { Observation } from "./observation.js";

export const StreamConfig = z.object({
  /** At most this many tokens of recalled memories in the prompt (about four characters each). */
  promptTokens: z.number().int().min(20).max(2000).default(250),
  /** Reflect when the importance gathered since the last reflection reaches this (the paper: 150). */
  reflectAfter: z.number().min(1).default(150),
  reflection: z.boolean().default(true),
  /** Recency falls by this factor per step since a memory was last recalled (the paper: 0.995 per game hour). */
  decay: z.number().gt(0).max(1).default(0.99),
  /** How much each score counts. Relevance weighs most: with equal weights (the paper's) a memory that is
   *  exactly on topic but old only ties one that is fresh and off topic, and a memory recalled is refreshed,
   *  so the fresh ones keep winning (seen in tests/memory-stream.test.ts). */
  weights: z.object({ recency: z.number().min(0), importance: z.number().min(0), relevance: z.number().min(0) })
    .default({ recency: 1, importance: 1, relevance: 2 }),
  /** Past this many memories the least important, oldest first, are forgotten. */
  maxMemories: z.number().int().min(10).default(2000),
});
export type StreamConfig = z.infer<typeof StreamConfig>;

export type MemoryKind = "heard" | "seen" | "did" | "insight" | "imagined";
export interface Memory { id: number; step: number; kind: MemoryKind; text: string; importance: number; lastAccess: number }

export interface StreamState {
  /** Steps lived (across runs, when the stream is part of a life). */
  step: number;
  nextId: number;
  /** Importance gathered since the last reflection. */
  gathered: number;
  /** The last action, waiting for its result in the next observation. */
  pending?: { text: string; action: Action["action"] };
  /** Nights slept (src/agent/sleep.ts), and the first memory of the day since the last of them. */
  nights?: number;
  dayFrom?: number;
  memories: Memory[];
}

/** Importance, 1 to 10, by kind of memory: what changes the world or is said to you weighs more than what passes by. */
export const IMPORTANCE = { seen: 2, heard: 4, heardPrivately: 6, heardWorld: 6, did: 3, changedWorld: 4, failed: 5, note: 6, insight: 8, imagined: 1 } as const;
/** How a memory says that what was done did not work. */
export const FAILED = ", but it failed: ";

const REFLECT_ON = 20;
const Insights = z.object({ insights: z.array(z.string().min(1).max(300)).max(3) });

/** What an action was, in the first person. */
export function describeAction(a: Action): string {
  switch (a.action) {
    case "say": return `I said: "${a.text}"`;
    case "whisper": return `I whispered to ${a.player}: "${a.text}"`;
    case "note": return `I wrote in my notebook: "${a.text}"`;
    case "go_to_player": return `I walked to ${a.player}`;
    case "go_to": return `I walked to ${Math.round(a.x)} ${Math.round(a.y)} ${Math.round(a.z)}`;
    case "collect": return `I collected ${a.count} ${a.block}`;
    case "give": return `I gave ${a.count} ${a.item} to ${a.player}`;
    case "craft": return `I crafted ${a.count} ${a.item}`;
    case "smelt": return `I smelted ${a.count} ${a.item}`;
    case "place": return `I placed ${a.block}`;
    case "place_at": return `I put ${a.block} in slot ${a.slot}`;
    case "place_pattern": return `I laid the pattern ${a.blocks.join(", ")}`;
    case "pay": return `I paid ${a.player} ${a.amount}`;
    default: { const { action, ...rest } = a; return `I did ${action}${Object.keys(rest).length ? ` ${JSON.stringify(rest)}` : ""}`; }
  }
}

export class MemoryStream implements MindPart {
  readonly name = "stream";
  private s: StreamState;
  private toks = new Map<number, string[]>();

  constructor(readonly c: StreamConfig, from?: StreamState) {
    this.s = from ? structuredClone(from) : { step: 0, nextId: 1, gathered: 0, memories: [] };
  }

  get memories(): readonly Memory[] { return this.s.memories; }

  add(kind: MemoryKind, text: string, importance: number): void {
    this.s.memories.push({ id: this.s.nextId++, step: this.s.step, kind, text, importance, lastAccess: this.s.step });
    this.s.gathered += importance;
    while (this.s.memories.length > this.c.maxMemories) {
      const least = Math.min(...this.s.memories.map((m) => m.importance));
      const i = this.s.memories.findIndex((m) => m.importance === least);
      this.toks.delete(this.s.memories[i].id);
      this.s.memories.splice(i, 1);
    }
  }

  /** The memories that score best for a query, within the token budget: recency, importance and
   *  relevance, each scaled to 0..1 over every memory as in the paper, weighed and added. Marks them recalled. */
  retrieve(query: string): Memory[] {
    const ms = this.s.memories;
    if (!ms.length) return [];
    const rel = bm25(tokens(query), ms.map((m) => this.tokensOf(m)));
    const rec = ms.map((m) => this.c.decay ** (this.s.step - m.lastAccess));
    const imp = ms.map((m) => m.importance);
    const [r1, r2, r3] = [rec, imp, rel].map(scale);
    const w = this.c.weights;
    const order = ms.map((m, i) => ({ m, score: w.recency * r1[i] + w.importance * r2[i] + w.relevance * r3[i] }))
      .sort((x, y) => y.score - x.score || y.m.id - x.m.id);
    const out: Memory[] = [];
    let used = approxTokens(HEADER);
    for (const { m } of order) {
      const cost = approxTokens(line(m, this.s.step)) + 1;
      if (used + cost > this.c.promptTokens) continue;
      used += cost;
      out.push(m);
    }
    for (const m of out) m.lastAccess = this.s.step;
    return out.sort((x, y) => x.id - y.id);
  }

  recall(o: Observation): string | undefined {
    this.s.step++;
    if (this.s.pending) this.settle(o.lastResult);
    const picked = this.retrieve(queryOf(o));
    for (const c of o.chat) {
      if (c.from === "World") this.add("heard", `World: ${c.text}`, IMPORTANCE.heardWorld);
      else if (c.private) this.add("heard", `${c.from} told me privately: "${c.text}"`, IMPORTANCE.heardPrivately);
      else this.add("heard", `${c.from} said: "${c.text}"`, IMPORTANCE.heard);
    }
    for (const x of o.seen ?? []) this.add("seen", `I saw ${x}`, IMPORTANCE.seen);
    return picked.length ? [HEADER, ...picked.map((m) => line(m, this.s.step))].join("\n") : undefined;
  }

  decided(_o: Observation, d: Decision): void {
    if (d.action.action === "wait") return;
    this.s.pending = { text: describeAction(d.action), action: d.action.action };
  }

  /** The last action with the world's answer to it; without one (a new phase), the action alone. */
  private settle(r?: { ok: boolean; message: string }): void {
    const { text, action: kind } = this.s.pending!;
    this.s.pending = undefined;
    if (!r) { this.add("did", text, IMPORTANCE.did); return; }
    if (!r.ok) { this.add("did", `${text}${FAILED}${r.message}`, IMPORTANCE.failed); return; }
    this.add("did", `${text}: ${r.message}`, kind === "note" ? IMPORTANCE.note : CHANGES_WORLD.has(kind) ? IMPORTANCE.changedWorld : IMPORTANCE.did);
  }

  get nights(): number { return this.s.nights ?? 0; }

  /** What was stored since the last night slept. */
  sinceSlept(): Memory[] { return this.s.memories.filter((m) => m.id >= (this.s.dayFrom ?? 1)); }

  /** What came back in the night (by its text) is remembered better and counts as fresh; every other that `fades` loses weight. */
  wake(cameBack: ReadonlySet<string>, fades: (m: Memory) => boolean, strengthen: number, fade: number): { strengthened: number; faded: number } {
    const n = { strengthened: 0, faded: 0 };
    for (const m of this.s.memories) {
      const back = cameBack.has(m.text), was = m.importance;
      if (back) m.lastAccess = this.s.step;
      m.importance = back ? Math.max(was, Math.min(10, was + strengthen)) : fades(m) ? Math.min(was, Math.max(1, was - fade)) : was;
      if (m.importance > was) n.strengthened++; else if (m.importance < was) n.faded++;
    }
    return n;
  }

  /** The night is over: a new day of memories begins, and the night's thinking counts as a reflection. */
  slept(): void {
    this.s.nights = this.nights + 1;
    this.s.dayFrom = this.s.nextId;
    this.s.gathered = 0;
  }

  due(): OutOfTurn | undefined {
    if (!this.c.reflection || this.s.gathered < this.c.reflectAfter || !this.s.memories.length) return undefined;
    this.s.gathered = 0;
    const recent = this.s.memories.slice(-REFLECT_ON).map((m) => `- ${m.text}`).join("\n");
    return {
      kind: "reflection",
      question: `A moment to think, only for you: it takes no time. These are your most recent memories:\n${recent}\nWhat have you learned from them that will matter later? Write at most three short insights.\nReply with one JSON object only: {"insights": ["an insight", "another"]}`,
      schema: Insights,
      take: (v) => (v as z.infer<typeof Insights>).insights.map((t) => { const text = `I realised: ${t.trim()}`; this.add("insight", text, IMPORTANCE.insight); return text; }),
    };
  }

  state(): StreamState { return structuredClone(this.s); }

  private tokensOf(m: Memory): string[] {
    let t = this.toks.get(m.id);
    if (!t) { t = tokens(m.text); this.toks.set(m.id, t); }
    return t;
  }
}

const HEADER = "What you remember from before (recalled for this moment; not everything you remember):";
const line = (m: Memory, now: number) => `  - (${now - m.step} steps ago) ${m.text}`;
const scale = (xs: number[]) => {
  const lo = Math.min(...xs), hi = Math.max(...xs);
  return xs.map((x) => (hi > lo ? (x - lo) / (hi - lo) : 0));
};

/** What the moment is about: what was just heard, seen and answered, and who and what is around. */
function queryOf(o: Observation): string {
  return [
    ...o.chat.map((c) => `${c.from} ${c.text}`), ...(o.seen ?? []), ...(o.world ?? []),
    o.lastResult?.message ?? "", ...o.nearbyPlayers.slice(0, 5).map((p) => p.name),
    ...Object.keys(o.inventory), ...Object.keys(o.nearbyBlocks),
  ].join(" ");
}
