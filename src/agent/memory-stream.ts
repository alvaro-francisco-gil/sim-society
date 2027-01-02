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
import { alike, approxTokens, bm25, tokens } from "./bm25.js";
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
  /** Importance a moment gains when nothing in memory foretold it, and loses when all of it was foreseen; 0: none
   *  (docs/minds.md "Surprise"). */
  surprise: z.number().min(0).max(5).default(0),
  /** A moment lived again word for word: stored each time ("kept"), or one memory that says how many times ("once"). */
  repeats: z.enum(["kept", "once"]).default("kept"),
  /** A memory stays behind when more than this share of it is in one that already comes back, by what was said or done, three words at a time;
   *  1: none does. It is not lost, only not said again (docs/minds.md "Echoes"). */
  echoes: z.number().min(0.2).max(1).default(1),
  /** What one laid, wrote or said oneself comes back as it is ("plain"), or saying that nobody has confirmed it ("told"). */
  sources: z.enum(["plain", "told"]).default("plain"),
  /** What one is told to do for now (a phase's instructions) stands in the prompt alone ("apart"), or is also remembered,
   *  sentence by sentence, as something one was told ("stored"). */
  instructions: z.enum(["apart", "stored"]).default("apart"),
  /** Steps a memory of middling importance (5) lasts without coming back; more or less in proportion for others, and twice as long for each time it
   *  came back after being away. Then it is gone. 0: nothing is forgotten by disuse (docs/minds.md "Forgetting"). */
  forget: z.number().min(0).default(0),
  /** The run's log keeps what came back before each decision (docs/memory.md "What came back"). */
  trace: z.boolean().default(false),
});
export type StreamConfig = z.infer<typeof StreamConfig>;

export type MemoryKind = "heard" | "seen" | "did" | "insight" | "imagined";
export interface Memory { id: number; step: number; kind: MemoryKind; text: string; importance: number; lastAccess: number;
  /** How many times it was lived, when more than once (`repeats: "once"`). */
  times?: number;
  /** How many times it came back after at least a step away (`forget`). */
  returns?: number }

export interface StreamState {
  /** Steps lived (across runs, when the stream is part of a life). */
  step: number;
  nextId: number;
  /** Importance gathered since the last reflection. */
  gathered: number;
  /** The last action, waiting for its result in the next observation. */
  pending?: { text: string; action: Action["action"] };
  /** Sentences of the instructions just given, stored at the next observation (`instructions: "stored"`). */
  told?: string[];
  /** Nights slept (src/agent/sleep.ts), and the first memory of the day since the last of them. */
  nights?: number;
  dayFrom?: number;
  /** For each kind of action, how surely it is expected to work, 0 to 1 (`surprise`). */
  expects?: Partial<Record<Action["action"], number>>;
  memories: Memory[];
}

/** Importance, 1 to 10, by kind of memory: what changes the world or is said to you weighs more than what passes by. */
export const IMPORTANCE = { seen: 2, heard: 4, heardPrivately: 6, heardWorld: 6, instructed: 6, did: 3, changedWorld: 4, failed: 5, note: 6, insight: 8, imagined: 1 } as const;
/** How a memory says that what was done did not work. */
export const FAILED = ", but it failed: ";

/** Actions that put forward what one takes to be so: the world answers that they were done, never that they were right. A note is
 *  put forward even when the notebook refuses it. */
const CLAIMS: ReadonlySet<Action["action"]> = new Set(["place_at", "place_pattern", "note", "say", "whisper"]);
const UNCONFIRMED = " (your own idea: nobody has told you it is right)";

/** How far each result moves the expectation of its kind of action (Rescorla and Wagner's learning rate). */
const EXPECT_RATE = 0.2;

/** A moment lived, not one concluded or imagined. */
export const isLived = (m: Pick<Memory, "kind">) => m.kind === "heard" || m.kind === "seen" || m.kind === "did";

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
  /** What came back for the current decision, in the order it happened. */
  cameBack: readonly Memory[] = [];

  constructor(readonly c: StreamConfig, from?: StreamState) {
    this.s = from ? structuredClone(from) : { step: 0, nextId: 1, gathered: 0, memories: [] };
  }

  get memories(): readonly Memory[] { return this.s.memories; }

  /** `missed`: how far an action's result was from the one expected, 0 to 1. */
  add(kind: MemoryKind, text: string, importance: number, missed = 0): void {
    const ms = this.s.memories, m: Memory = { id: this.s.nextId++, step: this.s.step, kind, text, importance, lastAccess: this.s.step };
    if (isLived(m)) {
      if (this.c.surprise) m.importance = Math.min(10, Math.max(1, importance + this.c.surprise * (2 * Math.max(missed, this.novelty(m)) - 1)));
      const i = this.c.repeats === "once" ? ms.findIndex((x) => x.text === text && x.kind === kind) : -1;
      if (i >= 0) {
        m.times = (ms[i].times ?? 1) + 1;
        m.importance = Math.max(ms[i].importance, m.importance);
        this.toks.delete(ms[i].id);
        ms.splice(i, 1);
      }
    }
    ms.push(m);
    this.s.gathered += m.importance;
    while (this.s.memories.length > this.c.maxMemories) {
      const least = Math.min(...this.s.memories.map((m) => m.importance));
      const i = this.s.memories.findIndex((m) => m.importance === least);
      this.toks.delete(this.s.memories[i].id);
      this.s.memories.splice(i, 1);
    }
  }

  /** How little of a moment any one remembered moment already had, 0 for one lived before and 1 for one like no other: by its
   *  words two by two, so the same colours in another order are new. */
  private novelty(m: Memory): number {
    const own = pairs(this.tokensOf(m));
    return 1 - this.s.memories.reduce((most, x) => (isLived(x) ? Math.max(most, alike(own, pairs(this.tokensOf(x)))) : most), 0);
  }

  /** How far a result was from the one expected of its kind of action, which it then moves. */
  private missed(kind: Action["action"], ok: boolean): number {
    if (!this.c.surprise) return 0;
    const e = (this.s.expects ??= {}), was = e[kind] ?? 0.5, now = Number(ok);
    e[kind] = was + EXPECT_RATE * (now - was);
    return Math.abs(now - was);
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
    const out: Memory[] = [], said: Set<string>[] = [];
    let used = approxTokens(HEADER);
    for (const { m } of order) {
      const cost = approxTokens(line(m, this.s.step)) + 1;
      if (used + cost > this.c.promptTokens) continue;
      if (this.c.echoes < 1) {
        const own = triples(gist(m));
        if (said.some((by) => share(own, by) > this.c.echoes)) continue;
        said.push(own);
      }
      used += cost;
      out.push(m);
    }
    for (const m of out) {
      if (this.c.forget && this.s.step - m.lastAccess > 1) m.returns = (m.returns ?? 0) + 1;
      m.lastAccess = this.s.step;
    }
    return out.sort((x, y) => x.id - y.id);
  }

  recall(o: Observation): string | undefined {
    this.s.step++;
    if (this.s.pending) this.settle(o.lastResult);
    for (const t of this.s.told ?? []) this.keepTold(t);
    this.s.told = undefined;
    if (this.c.forget) this.fade();
    const picked = this.cameBack = this.retrieve(queryOf(o));
    for (const c of o.chat) {
      if (c.from === "World") this.add("heard", `World: ${c.text}`, IMPORTANCE.heardWorld);
      else if (c.private) this.add("heard", `${c.from} told me privately: "${c.text}"`, IMPORTANCE.heardPrivately);
      else this.add("heard", `${c.from} said: "${c.text}"`, IMPORTANCE.heard);
    }
    for (const x of o.seen ?? []) this.add("seen", `I saw ${x}`, IMPORTANCE.seen);
    return picked.length ? [HEADER, ...picked.map((m) => line(m, this.s.step))].join("\n") : undefined;
  }

  private fade(): void {
    this.s.memories = this.s.memories.filter((m) => {
      const held = this.s.step - m.lastAccess <= this.c.forget * (m.importance / 5) * 2 ** (m.returns ?? 0);
      if (!held) this.toks.delete(m.id);
      return held;
    });
  }

  briefed(brief: string): void {
    if (this.c.instructions === "stored") this.s.told = brief.split(/(?<=[.!?])\s+/).filter(Boolean);
  }

  /** The same instruction again (the brief of every lesson) is one memory, fresh once more. */
  private keepTold(sentence: string): void {
    const text = `I was told: "${sentence}"`, held = this.s.memories.find((m) => m.text === text);
    if (held) held.lastAccess = this.s.step;
    else this.add("heard", text, IMPORTANCE.instructed);
  }

  decided(_o: Observation, d: Decision): void {
    if (d.action.action === "wait") return;
    this.s.pending = { text: describeAction(d.action), action: d.action.action };
  }

  /** The last action with the world's answer to it; without one (a new phase), the action alone. */
  private settle(r?: { ok: boolean; message: string }): void {
    const { text, action: kind } = this.s.pending!;
    this.s.pending = undefined;
    const own = this.c.sources === "told" && CLAIMS.has(kind) ? UNCONFIRMED : "";
    if (!r) { this.add("did", text + own, IMPORTANCE.did); return; }
    const missed = this.missed(kind, r.ok);
    if (!r.ok) { this.add("did", `${text}${FAILED}${r.message}${kind === "note" ? own : ""}`, IMPORTANCE.failed, missed); return; }
    this.add("did", `${text}: ${r.message}${own}`, kind === "note" ? IMPORTANCE.note : CHANGES_WORLD.has(kind) ? IMPORTANCE.changedWorld : IMPORTANCE.did, missed);
  }

  get nights(): number { return this.s.nights ?? 0; }

  /** What was stored since the last night slept. */
  sinceSlept(): Memory[] { return this.s.memories.filter((m) => m.id >= (this.s.dayFrom ?? 1)); }

  /** What came back in the night (by its text) is remembered better, and every other that `fades` loses weight; what is `fresh` counts as just recalled. */
  wake(cameBack: ReadonlySet<string>, fresh: ReadonlySet<string>, fades: (m: Memory) => boolean, strengthen: number, fade: number): { strengthened: number; faded: number } {
    const n = { strengthened: 0, faded: 0 };
    for (const m of this.s.memories) {
      const back = cameBack.has(m.text), was = m.importance;
      if (fresh.has(m.text)) m.lastAccess = this.s.step;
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

const pairs = (ts: readonly string[]) => new Set(ts.map((t, i) => `${t} ${ts[i + 1] ?? ""}`));
/** What a memory is about, in order: the words said or written, or the act, without the world's answer to it. Every number counts. */
const gist = (m: Memory): string[] => {
  const about = m.text.match(/"(.*)"/s)?.[1] ?? (m.kind === "did" ? m.text.split(FAILED)[0].split(": ")[0] : m.text);
  return about.toLowerCase().match(/[\p{L}\p{N}_]+/gu) ?? [];
};
const triples = (ts: readonly string[]) => new Set(ts.map((t, i) => `${t} ${ts[i + 1] ?? ""} ${ts[i + 2] ?? ""}`));
/** The share of `own` that `by` has too. */
const share = (own: ReadonlySet<string>, by: ReadonlySet<string>) => [...own].filter((x) => by.has(x)).length / (own.size || 1);
const HEADER = "What you remember from before (recalled for this moment; not everything you remember):";
const line = (m: Memory, now: number) => `  - (${m.times ? `${m.times} times, the last ` : ""}${now - m.step} steps ago) ${m.text}`;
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
