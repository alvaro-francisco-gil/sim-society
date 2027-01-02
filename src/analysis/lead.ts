/**
 * Whose doing is followed (docs/watching.md, "Who is followed"): having seen someone do a thing, do others do it more in the minutes after than in the
 * minutes before?
 *
 * Each who saw it is their own control. That others often do it soon after someone says little: it is so of whoever does it in the busy hour, and of
 * whoever is most in sight. Those raise the minutes before as much as the minutes after. And whoever sees it at the chest is often there for having just
 * done it, so that before outweighs after for everyone: each person is set against the village's own share of after.
 */
import type { RunEvent } from "../sim/log.js";
import { rng } from "../sim/teach.js";
import { type Act, doneNow, refusePeople, seenDoing } from "./spread.js";

/** How long before and after it is done. */
export const SOON_SECONDS = 180;
/** In one run, of the times `other` did it: how many came soon after `first` did it in their sight, and how many soon before. */
export interface Around { first: string; other: string; after: number; before: number }
export interface Village { id: string; people: string[]; days: { runId: string; around: Around[] }[] }

export function leadsOf(id: string, runs: readonly { runId: string; events: readonly RunEvent[] }[], act: Act, soon = SOON_SECONDS): Village {
  const people = new Set<string>();
  const days = runs.map(({ runId, events }) => {
    refusePeople(runId, events);
    const done = doneNow(act), did = new Map<string, number[]>(), sights = new Map<string, { first: string; other: string; at: { done: number; seen: number }[] }>();
    for (const e of events) {
      const n = e.agent as string | undefined;
      if (!n) continue;
      if (done(e)) did.set(n, [...(did.get(n) ?? []), e.t]);
      if (e.type !== "observation") continue;
      people.add(n);
      for (const first of new Set(seenDoing(e, act))) {
        const k = `${first} ${n}`, t = did.get(first)?.at(-1);
        if (t === undefined) continue;
        if (!sights.has(k)) sights.set(k, { first, other: n, at: [] });
        sights.get(k)!.at.push({ done: t, seen: e.t });
      }
    }
    const around = [...sights.values()].map(({ first, other, at }): Around => {
      const own = did.get(other) ?? [], count = (f: (t: number) => boolean) => own.filter(f).length;
      return { first, other, after: count((t) => at.some((s) => t >= s.seen && t <= s.done + soon * 1000)), before: count((t) => at.some((s) => t < s.done && t >= s.done - soon * 1000)) };
    });
    return { runId, around: around.filter((a) => a.after || a.before) };
  });
  return { id, people: [...people], days };
}

/** `after`, `before`: times others did it soon after, and soon before, they did it in sight; `more`: how many more after than the village's share; `p`: how likely chance alone is to put the difference as high. */
export interface Lead { name: string; after: number; before: number; more: number; p: number }
/** `p`: how likely chance alone is to make the village as uneven. Chance: for each two people, each day, more could as well have been less. */
export function leads(v: Village, draws = 2000, seed = 1): { people: Lead[]; p: number } {
  const random = rng(seed), all = v.days.flatMap((d) => d.around), sum = (n: string | undefined, f: (a: Around) => number) => all.reduce((t, a) => t + (n === undefined || a.first === n ? f(a) : 0), 0);
  const usual = sum(undefined, (a) => a.after) / (sum(undefined, (a) => a.after + a.before) || 1);
  /** How many more came after `n` than the village's share of after would give. */
  const net = (xs: readonly Around[], n: string) => xs.reduce((t, a) => t + (a.first === n ? a.after - usual * (a.after + a.before) : 0), 0);
  const real = v.people.map((n) => net(all, n));
  const pairs = v.days.flatMap((d) => v.people.flatMap((a, i) => v.people.slice(i + 1).map((b, j) => {
    const between = d.around.filter((x) => (x.first === a && x.other === b) || (x.first === b && x.other === a));
    return { a: i, b: i + 1 + j, ofA: net(between, a), ofB: net(between, b) };
  }))).filter((p) => p.ofA || p.ofB);
  const uneven = (xs: number[]) => xs.reduce((n, x) => n + x * x, 0), above = v.people.map(() => 1);
  let wider = 1;
  for (let k = 0; k < draws; k++) {
    const by = v.people.map(() => 0);
    for (const { a, b, ofA, ofB } of pairs) { const s = random() < 0.5 ? 1 : -1; by[a] += s * ofA; by[b] += s * ofB; }
    by.forEach((x, i) => { if (x >= real[i] - 1e-9) above[i]++; });
    if (uneven(by) >= uneven(real) - 1e-9) wider++;
  }
  return { p: wider / (draws + 1), people: v.people.map((name, i) => ({ name, after: sum(name, (a) => a.after), before: sum(name, (a) => a.before), more: real[i], p: above[i] / (draws + 1) })).sort((x, y) => y.more - x.more) };
}

export function leadLines(act: Act, villages: readonly Village[]): string[] {
  const p = (x: number) => (x < 0.001 ? "< 0.001" : x.toFixed(3));
  return villages.flatMap((v) => {
    const l = leads(v);
    return l.people.some((x) => x.after || x.before) ? [
      `${v.id}: ${act.what}, what others did within ${SOON_SECONDS} s of seeing it; more uneven than chance: p ${p(l.p)}`,
      ...l.people.map((x) => `  ${x.name.padEnd(10)} others did it after ${String(x.after).padStart(3)}, before ${String(x.before).padStart(3)}   p ${p(x.p)}`),
    ] : [`${v.id}: ${act.what}, nobody did it near the time another did`];
  });
}
