/**
 * Whether an act becomes a habit (docs/watching.md, "Whether an act lasts"): having done it one day, is one likelier to do it the next?
 *
 * Doing it often is not yet a habit: some people simply do it more, and some days ask it of everyone (meat in hand, a full chest). So the days
 * are set against the same days shuffled, with what each person did in all and how many did it each day left as they were.
 */
import type { Action } from "../agent/actions.js";
import type { RunEvent } from "../sim/log.js";
import { rng } from "../sim/teach.js";
import { type Act, refusePeople } from "./spread.js";

/** One village: who was there each day, and whether they did it. `null`: not there. */
export interface Days { days: number[]; people: { name: string; did: (boolean | null)[] }[] }
type Run = { runId: string; events: readonly RunEvent[] };

/** One village: its runs in the order they were lived. */
export function daysOf(runs: readonly Run[], act: Act): Days {
  const at = new Map<number, Map<string, boolean>>();
  let day = 0;
  for (const { runId, events } of runs) {
    refusePeople(runId, events);
    const doing = new Map<string, Action>();
    for (const e of events) {
      if (e.type === "world" && e.wild === "day") day = Number(e.day);
      const n = e.agent as string | undefined;
      if (!n) continue;
      if (e.type === "observation") {
        if (!at.has(day)) at.set(day, new Map());
        at.get(day)!.set(n, at.get(day)!.get(n) ?? false);
      }
      else if (e.type === "action") doing.set(n, e.action as Action);
      else if (e.type === "result") {
        const a = doing.get(n);
        doing.delete(n);
        if (a && e.ok && act.does(a)) at.get(day)?.set(n, true);
      }
    }
  }
  const days = [...at.keys()].sort((a, b) => a - b), names = [...new Set([...at.values()].flatMap((m) => [...m.keys()]))];
  return { days, people: names.map((name) => ({ name, did: days.map((d) => at.get(d)!.get(name) ?? null) })) };
}

/** Copies of a village share the days before they parted: each run is read in the first village that has it. */
export function onlyNew<R extends { runId: string }>(villages: readonly { id: string; runs: readonly R[] }[]): { id: string; runs: R[] }[] {
  const read = new Set<string>();
  return villages.map(({ id, runs }) => ({ id, runs: runs.filter((r) => !read.has(r.runId) && read.add(r.runId)) }));
}

/** Each day that has a day before it, for those there on both. */
const pairs = (v: Days): [boolean, boolean][] => v.people.flatMap((p) => v.days.flatMap((d, i): [boolean, boolean][] => {
  const was = p.did[i - 1], is = p.did[i];
  return i && v.days[i - 1] === d - 1 && was != null && is != null ? [[was, is]] : [];
}));
const again = (v: Days) => pairs(v).filter(([was, is]) => was && is).length;

/** `after`, `otherwise`: how often it was done the day after doing it, and after not doing it. `again`: days done straight after another;
 *  `shuffled`: how many there would be by chance; `p`: how likely chance alone is to give as many. */
export interface Habit { after: number; afterDays: number; otherwise: number; otherwiseDays: number; again: number; shuffled: number; p: number }

export function habit(villages: readonly Days[], draws = 1000, seed = 1): Habit | undefined {
  const all = villages.flatMap(pairs), share = (xs: typeof all) => (xs.length ? xs.filter(([, is]) => is).length / xs.length : 0);
  const after = all.filter(([was]) => was), otherwise = all.filter(([was]) => !was);
  if (!after.length || !otherwise.length) return undefined;
  const random = rng(seed), int = (n: number) => Math.floor(random() * n);
  const copies = villages.filter((v) => v.people.length > 1 && v.days.length > 1).map((v): Days => ({ days: v.days, people: v.people.map((p) => ({ ...p, did: [...p.did] })) }));
  /** Two people and two days, one each and crosswise: turned over, neither the people's sums nor the days' change. */
  const shake = (v: Days, times: number) => {
    for (let k = v.people.length * v.days.length * times; k > 0; k--) {
      const a = v.people[int(v.people.length)].did, b = v.people[int(v.people.length)].did, i = int(v.days.length), j = int(v.days.length);
      if (a[i] === null || a[j] === null || b[i] === null || b[j] === null || a[i] === a[j] || a[i] !== b[j] || a[j] !== b[i]) continue;
      [a[i], a[j], b[i], b[j]] = [a[j], a[i], b[j], b[i]];
    }
  };
  for (const v of copies) shake(v, 50);
  const fixed = villages.filter((v) => !(v.people.length > 1 && v.days.length > 1)).reduce((n, v) => n + again(v), 0);
  const chance = Array.from({ length: draws }, () => copies.reduce((n, v) => { shake(v, 5); return n + again(v); }, fixed));
  const real = villages.reduce((n, v) => n + again(v), 0);
  return {
    after: share(after), afterDays: after.length, otherwise: share(otherwise), otherwiseDays: otherwise.length, again: real,
    shuffled: chance.reduce((a, b) => a + b, 0) / draws, p: (1 + chance.filter((c) => c >= real).length) / (draws + 1),
  };
}

export function habitLines(act: Act, villages: readonly { id: string; days: Days }[]): string[] {
  const h = habit(villages.map((v) => v.days)), pct = (x: number) => `${Math.round(100 * x)} %`;
  return [
    ...villages.flatMap(({ id, days: v }) => [
      `${id}: ${act.what}, days ${v.days[0] ?? "-"} to ${v.days.at(-1) ?? "-"} (# did it, . did not, blank not there)`,
      ...v.people.map((p) => `  ${p.name.padEnd(10)} ${p.did.map((d) => (d === null ? " " : d ? "#" : ".")).join("")}`),
    ]),
    ...(h ? [
      `done the day after doing it: ${pct(h.after)} of ${h.afterDays} days; after a day without: ${pct(h.otherwise)} of ${h.otherwiseDays}`,
      `days done straight after another: ${h.again}; with the same people and days shuffled ${h.shuffled.toFixed(1)} (p ${h.p < 0.002 ? "< 0.002" : h.p.toFixed(3)})`,
    ] : ["nothing to tell: it was done on every day or on none"]),
  ];
}
