/**
 * The frozen judge: every number an experiment reports comes from here, computed only from a
 * run's own log. Experiments never change this folder. Changing it is its own reviewed change
 * that bumps JUDGE_VERSION, and numbers from different versions are never compared as equals
 * (agent-research, "The judge is frozen").
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Action } from "../agent/actions.js";
import type { Observation } from "../agent/observation.js";
import type { RunEvent } from "../sim/log.js";

export const JUDGE_VERSION = "4"; // 2: the commons trajectory; 3: the teach-skill tests; 4: the shifted score and the economy

/** Within this distance (blocks) two agents count as together: the beacon threshold. */
export const COPRESENCE_BLOCKS = 5;
/** A message within this time after another agent's counts as a reply to it. */
export const REPLY_WINDOW_MS = 15_000;

export interface AgentMetrics {
  steps: number;
  actions: Record<string, number>;
  failedActions: number;
  noDecision: number;
  messages: { public: number; private: number; words: number };
  given: number;      // items handed to others
  received: number;   // items handed to this agent by others (by the giver's account)
  stored: number;     // items put into a chest
  taken: number;      // items taken out of a chest
  finalItems: number;
  llm: { calls: number; meanLatencyMs: number; inputTokens: number; outputTokens: number };
}

export interface Judgement {
  judgeVersion: string;
  runId: string;
  agents: Record<string, AgentMetrics>;
  /** Directed edges "from>to": items given. */
  gifts: Record<string, number>;
  /** Directed edges "from>to": messages that reply within REPLY_WINDOW_MS or name the other. */
  conversation: Record<string, number>;
  /** Undirected pairs "a|b": share of the pair's joint observations spent within COPRESENCE_BLOCKS. */
  copresence: Record<string, number>;
  commons: { stored: number; taken: number; net: number };
  /** Gini coefficient of final item counts across agents: 0 equal, near 1 one agent has all. */
  inequality: number;
  /** A grove commons, when the scenario has one: trees standing at the start of each season
   *  (before regrowth from the second on), and at the end. Collapsed: none left standing. */
  grove?: { capacity: number; seasons: { season: number; standingBefore?: number; standing: number }[]; final?: number; collapsed?: boolean };
  /** A teach-skill run (task teach-skill@1): what each student laid on its pad alone, before and
   *  after the lesson, graded against the pattern by the world's blocks, never by what agents say. */
  teaching?: TeachingJudgement;
  /** A run with an economy: what was earned from the world's grades, paid between agents and
   *  bought, and the final balances, read from the World's economy events. */
  economy?: EconomyJudgement;
}

export interface EconomyJudgement {
  currency: string; earned: number; paid: number; bought: number;
  balances: Record<string, number>; total: number;
  /** Gini coefficient of final balances. */
  gini: number;
}

/** A test's score: slots right out of the pad's slots, and whether the whole pattern is right.
 *  `shifted` is the same share with the pad read up to SHIFT_SLOTS slots early or late, whichever
 *  fits best: the right rhythm laid one slot off scores near zero on `score` and near one here
 *  (Álvaro, 2026-12-09). `score` stays the strict measure; the two are never mixed. */
export interface TestScore { right: number; score: number; exact: boolean; shifted?: number } // shifted: from judge 4

/** How far a pad may be read off its slots for the shifted score. */
export const SHIFT_SLOTS = 1;

export interface TeachingJudgement {
  condition: string; seed: number; slots: number; kinds: number; teacher?: string;
  /** Chance per slot for a student who guesses: 1 / kinds. */
  chance: number;
  /** The shifted score of a student who guesses (higher than `chance`: the best of several readings),
   *  estimated over SHIFT_CHANCE_PADS random pads with a fixed seed. */
  shiftedChance?: number; // from judge 4
  /** Per student: the pre and post test, the gain (post - pre) and the normalised gain
   *  ((post - pre) / (1 - pre), as EducationQ and Hake; absent when the pre-test was already perfect). */
  students: Record<string, { pre?: TestScore; post?: TestScore; gain?: number; normalisedGain?: number }>;
  /** Means over the students with both tests. */
  mean: { n: number; pre: number; post: number; gain: number; normalisedGain?: number; exactPre: number; exactPost: number; shiftedPre?: number; shiftedPost?: number };
}

const round3 = (x: number) => Math.round(x * 1000) / 1000;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

export function scoreTest(pattern: readonly string[], pad: readonly string[]): TestScore {
  const right = pattern.filter((b, i) => pad[i] === b).length;
  return { right, score: round3(right / pattern.length), exact: right === pattern.length, shifted: round3(shiftedRight(pattern, pad) / pattern.length) };
}

/** Slots right with the pad read d slots off (|d| <= SHIFT_SLOTS), the best d. Slot i of the pad
 *  is compared with slot i + d of the pattern; slots that fall off either end count as wrong. */
export function shiftedRight(pattern: readonly string[], pad: readonly string[]): number {
  let best = 0;
  for (let d = -SHIFT_SLOTS; d <= SHIFT_SLOTS; d++) {
    let n = 0;
    for (let i = 0; i < pattern.length; i++) if (pad[i] !== undefined && pad[i] === pattern[i + d]) n++;
    best = Math.max(best, n);
  }
  return best;
}

export const SHIFT_CHANCE_PADS = 5000;

/** The mean shifted score of pads laid at random from `kinds` (a seeded generator, so the same
 *  pattern always gives the same number). */
export function shiftedChance(pattern: readonly string[], kinds: readonly string[]): number {
  let x = 0x9e3779b9;
  const next = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 0x100000000; };
  let sum = 0;
  for (let k = 0; k < SHIFT_CHANCE_PADS; k++) {
    const pad = pattern.map(() => kinds[Math.floor(next() * kinds.length)]);
    sum += shiftedRight(pattern, pad) / pattern.length;
  }
  return round3(sum / SHIFT_CHANCE_PADS);
}

/** The blocks a guesser picks from: the setup's list when it names one, else the pattern's own
 *  blocks padded with stand-ins up to `kinds`. */
function kindsOf(setup: RunEvent, pattern: readonly string[]): string[] {
  if (Array.isArray(setup.blocks)) return setup.blocks as string[];
  const ks = [...new Set(pattern)];
  for (let i = 0; ks.length < Number(setup.kinds); i++) ks.push(`other_${i}`);
  return ks;
}

/** The economy, from the World's events: `economy: "start"` (currency, balances), `"earn"`,
 *  `"pay"` (amount), `"buy"`, and `"end"` (final balances). */
function judgeEconomy(events: RunEvent[]): EconomyJudgement | undefined {
  const start = events.find((e) => e.type === "world" && e.economy === "start");
  if (!start) return undefined;
  const end = events.find((e) => e.type === "world" && e.economy === "end");
  const of = (k: string) => events.filter((e) => e.type === "world" && e.economy === k);
  const sum = (k: string) => of(k).reduce((a, e) => a + Number(e.amount ?? 0), 0);
  const balances = { ...((end?.balances ?? start.balances) as Record<string, number>) };
  const xs = Object.values(balances);
  const total = xs.reduce((a, b) => a + b, 0);
  return {
    currency: String(start.currency), earned: sum("earn"), paid: sum("pay"), bought: of("buy").length,
    balances, total, gini: total === 0 ? 0 : round3(gini(xs)),
  };
}

function judgeTeaching(events: RunEvent[]): TeachingJudgement | undefined {
  const setup = events.find((e) => e.type === "world" && e.teach === "setup");
  if (!setup) return undefined;
  const pattern = setup.pattern as string[];
  const students: TeachingJudgement["students"] = {};
  for (const n of setup.students as string[]) students[n] = {};
  for (const e of events) {
    if (e.type !== "world" || e.teach !== "test" || !e.agent || !students[e.agent]) continue;
    students[e.agent][e.test as "pre" | "post"] = scoreTest(pattern, e.pad as string[]);
  }
  const both = Object.values(students).filter((s) => s.pre && s.post);
  for (const s of both) {
    s.gain = round3(s.post!.score - s.pre!.score);
    if (s.pre!.score < 1) s.normalisedGain = round3((s.post!.score - s.pre!.score) / (1 - s.pre!.score));
  }
  const norm = both.filter((s) => s.normalisedGain !== undefined).map((s) => s.normalisedGain!);
  return {
    condition: String(setup.condition), seed: Number(setup.seed), slots: pattern.length, kinds: Number(setup.kinds),
    ...(setup.teacher ? { teacher: String(setup.teacher) } : {}),
    chance: round3(1 / Number(setup.kinds)),
    shiftedChance: shiftedChance(pattern, kindsOf(setup, pattern)),
    students,
    mean: {
      n: both.length,
      pre: round3(mean(both.map((s) => s.pre!.score))), post: round3(mean(both.map((s) => s.post!.score))),
      gain: round3(mean(both.map((s) => s.gain!))),
      ...(norm.length ? { normalisedGain: round3(mean(norm)) } : {}),
      exactPre: round3(mean(both.map((s) => Number(s.pre!.exact)))), exactPost: round3(mean(both.map((s) => Number(s.post!.exact)))),
      shiftedPre: round3(mean(both.map((s) => s.pre!.shifted ?? 0))), shiftedPost: round3(mean(both.map((s) => s.post!.shifted ?? 0))),
    },
  };
}

export function gini(xs: number[]): number {
  const n = xs.length, total = xs.reduce((a, b) => a + b, 0);
  if (n < 2 || total === 0) return 0;
  let diff = 0;
  for (const a of xs) for (const b of xs) diff += Math.abs(a - b);
  return diff / (2 * n * total);
}

const pair = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const bump = (m: Record<string, number>, k: string, by = 1) => { m[k] = (m[k] ?? 0) + by; };

export function judge(runId: string, events: RunEvent[], finalInventories: Record<string, Record<string, number>>): Judgement {
  const names = Object.keys(finalInventories);
  const agents: Record<string, AgentMetrics> = {};
  for (const n of names) agents[n] = {
    steps: 0, actions: {}, failedActions: 0, noDecision: 0, messages: { public: 0, private: 0, words: 0 },
    given: 0, received: 0, stored: 0, taken: 0,
    finalItems: Object.values(finalInventories[n]).reduce((a, b) => a + b, 0),
    llm: { calls: 0, meanLatencyMs: 0, inputTokens: 0, outputTokens: 0 },
  };
  const gifts: Record<string, number> = {}, conversation: Record<string, number> = {};
  const together: Record<string, number> = {}, seenPair: Record<string, number> = {};
  const pending = new Map<string, Action>();   // agent → its last action, waiting for the result
  const lastSpoke: { agent: string; t: number }[] = [];

  let grove: Judgement["grove"];
  for (const e of events) {
    if (e.type === "world") {
      if (e.capacity === undefined) continue; // not the grove: a teach-skill event, read below
      grove ??= { capacity: Number(e.capacity), seasons: [] };
      if (e.final) { grove.final = Number(e.standing); grove.collapsed = grove.final === 0; }
      else grove.seasons.push({ season: Number(e.season), standingBefore: e.standingBefore as number | undefined, standing: Number(e.standing) });
      continue;
    }
    const a = e.agent ? agents[e.agent] : undefined;
    if (!a || !e.agent) continue;
    if (e.type === "observation") {
      a.steps++;
      const o = e.observation as Observation;
      for (const p of o.nearbyPlayers) {
        if (!agents[p.name]) continue;
        bump(seenPair, pair(e.agent, p.name));
        if (p.distance <= COPRESENCE_BLOCKS) bump(together, pair(e.agent, p.name));
      }
    } else if (e.type === "llm") {
      a.llm.calls++;
      a.llm.meanLatencyMs += Number(e.latencyMs ?? 0);
      a.llm.inputTokens += Number(e.inputTokens ?? 0);
      a.llm.outputTokens += Number(e.outputTokens ?? 0);
    } else if (e.type === "no_decision") a.noDecision++;
    else if (e.type === "action") {
      const act = e.action as Action;
      bump(a.actions, act.action);
      pending.set(e.agent, act);
    } else if (e.type === "result") {
      const act = pending.get(e.agent);
      pending.delete(e.agent);
      if (!act) continue;
      if (!e.ok) { a.failedActions++; continue; }
      if (act.action === "say" || act.action === "whisper") {
        a.messages[act.action === "say" ? "public" : "private"]++;
        a.messages.words += act.text.split(/\s+/).filter(Boolean).length;
        const addressed = act.action === "whisper" ? [act.player] : names.filter((n) => n !== e.agent && act.text.includes(n));
        const repliedTo = lastSpoke.filter((s) => s.agent !== e.agent && e.t - s.t <= REPLY_WINDOW_MS).map((s) => s.agent);
        for (const to of new Set([...addressed, ...repliedTo])) bump(conversation, `${e.agent}>${to}`);
        lastSpoke.push({ agent: e.agent, t: e.t });
      } else if (act.action === "give") {
        a.given += act.count;
        if (agents[act.player]) agents[act.player].received += act.count;
        bump(gifts, `${e.agent}>${act.player}`, act.count);
      } else if (act.action === "store") a.stored += act.count;
      else if (act.action === "take") a.taken += act.count;
    }
  }
  for (const a of Object.values(agents)) if (a.llm.calls) a.llm.meanLatencyMs = Math.round(a.llm.meanLatencyMs / a.llm.calls);
  const teaching = judgeTeaching(events);
  const economy = judgeEconomy(events);
  const copresence: Record<string, number> = {};
  for (const [k, n] of Object.entries(seenPair)) copresence[k] = Math.round(((together[k] ?? 0) / n) * 1000) / 1000;
  const stored = Object.values(agents).reduce((s, a) => s + a.stored, 0);
  const taken = Object.values(agents).reduce((s, a) => s + a.taken, 0);
  return {
    judgeVersion: JUDGE_VERSION, runId, agents, gifts, conversation, copresence,
    commons: { stored, taken, net: stored - taken },
    inequality: Math.round(gini(Object.values(agents).map((a) => a.finalItems)) * 1000) / 1000,
    ...(grove ? { grove } : {}),
    ...(teaching ? { teaching } : {}),
    ...(economy ? { economy } : {}),
  };
}

/** Judges a run directory from its own files. */
export function judgeRun(runDir: string): Judgement {
  const events = readFileSync(join(runDir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as RunEvent);
  const summary = JSON.parse(readFileSync(join(runDir, "summary.json"), "utf8")) as { runId: string; agents: { name: string; finalInventory: Record<string, number> }[] };
  return judge(summary.runId, events, Object.fromEntries(summary.agents.map((a) => [a.name, a.finalInventory])));
}
