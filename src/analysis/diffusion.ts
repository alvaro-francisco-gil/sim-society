/**
 * Who could lay the rule at the end of a diffusion run (src/sim/diffusion.ts), graded from the pads
 * as the judge grades a teach-skill test, and the path the rule plausibly took: an agent is reached
 * by the first message it hears that names two or more of the rule's colours and comes from an agent
 * already reached (the holder from the start). A whisper reaches its addressee; a say reaches the
 * agents logged as hearing it under hearing by distance (src/world/hearing.ts), and everyone
 * otherwise (chat is server-wide in Minecraft and in the text twin).
 */
import { scoreTest } from "../judge/metrics.js";
import type { RunEvent } from "../sim/log.js";
import { colour } from "../sim/diffusion.js";
import { messagesOf } from "./rhythm.js";

/** Two or more of the rule's colours named in one message: it carries the rule, or part of it. */
export const COLOURS_TO_CARRY = 2;

export interface DiffusionAnalysis {
  holder: string;
  rule: string;
  /** Per agent: the world's grade of its pad, and how the rule reached it. */
  agents: Record<string, { score: number; exact: boolean; reached: boolean; from?: string; at?: number; via?: "say" | "whisper"; path?: string[] }>;
  /** Messages that carried the rule, by who sent them. */
  carriers: Record<string, number>;
  summary: { agents: number; exact: number; reached: number; meanScoreReached?: number; meanScoreNotReached?: number; chance: number };
}

const round3 = (x: number) => Math.round(x * 1000) / 1000;
const mean = (xs: number[]) => (xs.length ? round3(xs.reduce((a, b) => a + b, 0) / xs.length) : undefined);

/** Colours count as said, "red", or as the block, "red_wool". */
export function carriesRule(text: string, colours: string[]): boolean {
  const t = text.toLowerCase();
  return colours.filter((c) => new RegExp(`(?<![a-z])${c.replace(/ /g, "[ _]")}(?![a-z])`).test(t)).length >= COLOURS_TO_CARRY;
}

export function analyzeDiffusion(events: RunEvent[]): DiffusionAnalysis | undefined {
  const setup = events.find((e) => e.type === "world" && e.diffusion === "setup");
  if (!setup) return undefined;
  // Agents a branch removed part way (src/sim/branch.ts) took no test: they are left out.
  const gone = new Set(events.filter((e) => e.type === "world" && e.branch === "change").flatMap((e) => e.remove as string[]));
  const holder = String(setup.holder), names = (setup.agents as string[]).filter((n) => !gone.has(n)), pattern = setup.pattern as string[];
  const colours = [...new Set([...(setup.sequence as string[]), ...(setup.end ? [String(setup.end)] : [])])].map(colour);
  const all = setup.agents as string[];
  const reached = new Map<string, { from?: string; at?: number; via?: "say" | "whisper" }>([[holder, {}]]);
  const carriers: Record<string, number> = {};
  for (const m of messagesOf(events)) {
    if (!carriesRule(m.text, colours)) continue;
    carriers[m.agent] = (carriers[m.agent] ?? 0) + 1;
    if (!reached.has(m.agent)) continue;
    for (const to of m.private ? [m.to!] : (m.heard ?? all.filter((n) => n !== m.agent)))
      if (all.includes(to) && !reached.has(to)) reached.set(to, { from: m.agent, at: m.t, via: m.private ? "whisper" : "say" });
  }
  const pathTo = (n: string): string[] => { const out = [n]; let r = reached.get(n); while (r?.from) { out.unshift(r.from); r = reached.get(r.from); } return out; };
  const agents: DiffusionAnalysis["agents"] = {};
  for (const n of names) {
    const pad = events.find((e) => e.type === "world" && e.diffusion === "test" && e.agent === n)?.pad as string[] | undefined;
    const s = scoreTest(pattern, pad ?? []);
    const r = reached.get(n);
    agents[n] = { score: s.score, exact: s.exact, reached: !!r, ...(r?.from ? { from: r.from, at: r.at, via: r.via, path: pathTo(n) } : {}) };
  }
  const others = names.filter((n) => n !== holder).map((n) => agents[n]);
  return {
    holder, rule: String(setup.rule), agents, carriers,
    summary: {
      agents: names.length, exact: Object.values(agents).filter((a) => a.exact).length, reached: Object.values(agents).filter((a) => a.reached).length,
      ...(others.some((a) => a.reached) ? { meanScoreReached: mean(others.filter((a) => a.reached).map((a) => a.score)) } : {}),
      ...(others.some((a) => !a.reached) ? { meanScoreNotReached: mean(others.filter((a) => !a.reached).map((a) => a.score)) } : {}),
      chance: round3(1 / Number(setup.kinds)),
    },
  };
}
