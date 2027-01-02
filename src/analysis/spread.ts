/**
 * How an act passes from one to many (docs/watching.md, "How an act spreads"): for each person, the first time they did it, and
 * whether before that they had seen another do it or been told of it. Read from logs alone, over the days of one village or the
 * runs of several.
 *
 * Having seen it first says little by itself, as in a small village everyone soon has. So each first time is set against
 * the others who had not begun at that moment, as epidemiology sets a case against its risk set: had those who began seen it
 * more often than the ones still waiting? What makes one both see and do, such as
 * living beside the furnace, is not taken out: this is a sign of copying, never a proof.
 */
import type { Action } from "../agent/actions.js";
import type { RunEvent } from "../sim/log.js";
import { messagesOf } from "./rhythm.js";

export interface Act { what: string; does: (a: Action) => boolean; seen: RegExp; said: RegExp }
const RAW = /^(beef|porkchop|chicken|mutton|rabbit|cod|salmon|potato)$/;
/** `seen`: what the world says of it in sight, its doer first. `said`: words that speak of it. */
export const ACTS: Record<string, Act> = {
  cook: { what: "cooking food", does: (a) => a.action === "smelt" && RAW.test(a.item), seen: /^(\w+) smelted \d+ (cooked_|baked_potato)/, said: /\b(cook\w*|roast\w*|smelt\w*)\b/i },
  plant: { what: "planting", does: (a) => a.action === "plant", seen: /^(\w+) planted /, said: /\bplant(s|ed|ing)?\b/i },
  store: { what: "storing things in a chest", does: (a) => a.action === "store", seen: /^(\w+) stored /, said: /\bstor(e|es|ed|ing)\b/i },
  give: { what: "handing things to others", does: (a) => a.action === "give", seen: /^(\w+) handed /, said: /\b(giv(e|es|ing)|gave|shar(e|es|ed|ing)|hand(s|ed|ing)?)\b/i },
};

export function refusePeople(runId: string, events: readonly RunEvent[]): void {
  if (events.some((e) => e.human)) throw new Error(`${runId} has real people in it: no numbers are made about them (AGENTS.md)`);
}

/** Told each event in turn, says whether it is someone having just done the act: an action, then its result when it went well. */
export function doneNow(act: Act): (e: RunEvent) => boolean {
  const doing = new Map<unknown, Action>();
  return (e) => {
    if (e.type === "action") doing.set(e.agent, e.action as Action);
    if (e.type !== "result") return false;
    const a = doing.get(e.agent);
    doing.delete(e.agent);
    return !!a && !!e.ok && act.does(a);
  };
}
/** The others an observation shows doing it, once for each time. */
export const seenDoing = (e: RunEvent, act: Act): string[] =>
  ((e.observation as { seen?: string[] }).seen ?? []).flatMap((s) => { const by = act.seen.exec(s)?.[1]; return by && by !== e.agent ? [by] : []; });

export interface Met { times: number; by: string[]; last?: string }
export interface Start {
  runId: string; name: string; day?: number; second: number;
  /** Before it: others seen doing it, and others heard speaking of it. */
  seen: Met; told: Met;
  /** The others who had not begun then: how often each had seen it, and been told of it. */
  waiting: { seen: number[]; told: number[] };
}
export interface Spread { starts: Start[]; never: { name: string; seen: number; told: number }[] }

/** One village: its runs in the order they were lived. */
export function spreadOf(runs: readonly { runId: string; events: readonly RunEvent[] }[], act: Act): Spread {
  const met = new Map<string, { seen: Met; told: Met }>(), begun = new Set<string>(), starts: Start[] = [];
  const of = (n: string) => { let m = met.get(n); if (!m) met.set(n, (m = { seen: { times: 0, by: [] }, told: { times: 0, by: [] } })); return m; };
  const add = (m: Met, by: string) => { m.times++; m.last = by; if (!m.by.includes(by)) m.by.push(by); };
  for (const { runId, events } of runs) {
    refusePeople(runId, events);
    const until = new Map<string, number>();
    for (const e of events) if (e.type === "observation") until.set(String(e.agent), e.t);
    const said = messagesOf([...events]).filter((m) => act.said.test(m.text));
    const done = doneNow(act);
    let day: number | undefined, next = 0;
    for (const e of events) {
      for (; next < said.length && said[next].t <= e.t; next++) {
        const m = said[next];
        for (const n of m.private ? [m.to!] : (m.heard ?? [...until.keys()])) if (n !== m.agent && until.has(n)) add(of(n).told, m.agent);
      }
      if (e.type === "world" && e.wild === "day") day = Number(e.day);
      const n = e.agent as string | undefined;
      if (!n || !until.has(n)) continue;
      if (e.type === "observation") for (const by of seenDoing(e, act)) add(of(n).seen, by);
      if (done(e) && !begun.has(n)) {
        const waiting = [...until].filter(([w, t]) => !begun.has(w) && w !== n && t >= e.t).map(([w]) => of(w)), m = of(n);
        starts.push({
          runId, name: n, ...(day === undefined ? {} : { day }), second: Math.round(e.t / 1000), seen: { ...m.seen, by: [...m.seen.by] }, told: { ...m.told, by: [...m.told.by] },
          waiting: { seen: waiting.map((w) => w.seen.times), told: waiting.map((w) => w.told.times) },
        });
        begun.add(n);
      }
    }
    for (const n of until.keys()) of(n);
  }
  return { starts, never: [...met].filter(([n]) => !begun.has(n)).map(([name, m]) => ({ name, seen: m.seen.times, told: m.told.times })) };
}

/** `ahead`: of the others waiting, the mean share who had met it less often than the one who began (a tie counts half): 0.5 by
 *  chance. `p`: how likely chance alone is to put it as high. `telling`: the first times at which those waiting differed; the rest say nothing. */
export interface Against { ahead: number; p: number; telling: number }
/** Each who began against those who still waited, as if any of them could have been the one to begin. */
export function against(starts: readonly Start[], how: "seen" | "told"): Against | undefined {
  const sets = starts.map((s) => [s[how].times, ...s.waiting[how]]).filter((xs) => new Set(xs).size > 1);
  if (!sets.length) return undefined;
  const ahead = (xs: number[], i: number) => xs.reduce((n, x, j) => n + (j === i ? 0 : x < xs[i] ? 1 : x === xs[i] ? 0.5 : 0), 0) / (xs.length - 1);
  const mean = sets.reduce((n, xs) => n + ahead(xs, 0), 0) / sets.length;
  const spread = Math.sqrt(sets.reduce((n, xs) => n + xs.reduce((v, _, i) => v + (ahead(xs, i) - 0.5) ** 2, 0) / xs.length, 0)) / sets.length;
  return { ahead: mean, p: upper((mean - 0.5) / spread), telling: sets.length };
}
/** The normal curve above z (Abramowitz and Stegun 26.2.17). */
function upper(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z)), q = (Math.exp((-z * z) / 2) / Math.sqrt(2 * Math.PI)) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z >= 0 ? q : 1 - q;
}

/** Copies of a village share the days before they parted: a first time lived once is counted once. */
export const pooled = (all: readonly Spread[]): Start[] => [...new Map(all.flatMap((s) => s.starts).map((s) => [`${s.runId} ${s.name}`, s])).values()];

const by = (m: Met) => (m.times ? `${m.times} times (${m.by.join(", ")})` : "never");
export function spreadLines(act: Act, villages: readonly { id: string; spread: Spread }[]): string[] {
  const all = pooled(villages.map((v) => v.spread)), count = (f: (s: Start) => boolean) => all.filter(f).length;
  const line = (how: "seen" | "told", words: string) => {
    const a = against(all, how);
    return a ? `${words} more often than ${Math.round(100 * a.ahead)} % of the others still waiting; 50 % by chance (p ${a.p < 0.001 ? "< 0.001" : a.p.toFixed(3)}, from ${a.telling} first times)` : `${words}: nothing to tell, as those waiting were always alike`;
  };
  return [
    ...villages.flatMap(({ id, spread }) => [
      `${id}: ${act.what}, ${spread.starts.length} began, ${spread.never.length} never did${spread.never.length ? ` (${spread.never.map((n) => n.name).join(", ")})` : ""}`,
      ...spread.starts.map((s) => `  ${s.day === undefined ? "" : `day ${s.day}, `}${s.second} s: ${s.name}; had seen it ${by(s.seen)}, been told of it ${by(s.told)}`),
    ]),
    `together, each first time once: ${all.length} began; ${count((s) => s.seen.times > 0)} had seen it, ${count((s) => !s.seen.times && s.told.times > 0)} had only been told, ${count((s) => !s.seen.times && !s.told.times)} neither`,
    line("seen", "those who began had seen it"),
    line("told", "those who began had been told of it"),
  ];
}
