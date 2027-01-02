/**
 * On how few people an act rests (docs/watching.md, "On whom an act rests"), after the truck factor of software teams: how many would have to
 * leave before half of it is gone? And do people share the work out, or does each day's fall to whoever is there?
 *
 * Counted in days on which someone did it, as one busy hour is one day's work. Chance: each day as many did it as did, but any of those there.
 */
import { rng } from "../sim/teach.js";
import type { Days } from "./habit.js";
import type { Act } from "./spread.js";

/** `half`: the fewest people who make up half of the days it was done; `shuffled`: how many by chance. `p`: how likely chance alone is to gather it in as few hands. */
export interface Keepers { total: number; people: { name: string; days: number; there: number }[]; half: number; shuffled: number; p: number }

const halfOf = (counts: readonly number[]): number => {
  const all = counts.reduce((a, b) => a + b, 0);
  let sum = 0, n = 0;
  for (const c of [...counts].sort((a, b) => b - a)) { if (2 * sum >= all) break; sum += c; n++; }
  return n;
};
/** Higher the fewer hands it is in. */
const gathered = (counts: readonly number[]) => counts.reduce((n, c) => n + c * c, 0);

export function keepers(v: Days, draws = 2000, seed = 1): Keepers | undefined {
  const real = v.people.map((p) => p.did.filter(Boolean).length), total = real.reduce((a, b) => a + b, 0);
  if (!total) return undefined;
  const random = rng(seed);
  const days = v.days.map((_, d) => ({ there: v.people.flatMap((p, i) => (p.did[d] === null ? [] : [i])), did: v.people.filter((p) => p.did[d]).length }));
  let as = 1, half = 0;
  for (let k = 0; k < draws; k++) {
    const counts = v.people.map(() => 0);
    for (const { there, did } of days) {
      const left = [...there];
      for (let n = 0; n < did; n++) counts[left.splice(Math.floor(random() * left.length), 1)[0]]++;
    }
    half += halfOf(counts);
    if (gathered(counts) >= gathered(real)) as++;
  }
  return {
    total, half: halfOf(real), shuffled: half / draws, p: as / (draws + 1),
    people: v.people.map((p, i) => ({ name: p.name, days: real[i], there: p.did.filter((d) => d !== null).length })).sort((a, b) => b.days - a.days),
  };
}

export function keeperLines(act: Act, villages: readonly { id: string; days: Days }[]): string[] {
  return villages.map(({ id, days }) => {
    const k = keepers(days), did = k?.people.filter((p) => p.days) ?? [];
    return k ? `${id}: ${act.what}, half of it by ${k.half} of ${k.people.length} people; by chance ${k.shuffled.toFixed(1)} (p ${k.p < 0.001 ? "< 0.001" : k.p.toFixed(3)}). Days each did it: ${did.map((p) => `${p.name} ${p.days} of ${p.there}`).join(", ")}${did.length < k.people.length ? `; ${k.people.length - did.length} never` : ""}`
      : `${id}: ${act.what}, nobody did it`;
  });
}
