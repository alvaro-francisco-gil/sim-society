import { describe, expect, it } from "vitest";
import type { Days } from "../src/analysis/habit.js";
import { keeperLines, keepers } from "../src/analysis/keepers.js";
import { ACTS } from "../src/analysis/spread.js";
import { rng } from "../src/sim/teach.js";

/** Eight people over some days, each day busier or quieter for all. With `trades`, two of them do it far more than the rest. */
function village(seed: number, trades: boolean, days = 7): Days {
  const r = rng(seed), busy = Array.from({ length: days }, () => 0.1 + 0.4 * r());
  return { days: busy.map((_, i) => i + 1), people: Array.from({ length: 8 }, (_, n) => ({ name: `P${n}`, did: busy.map((b) => r() < (trades ? (n < 2 ? 0.8 : b / 2) : b)) })) };
}
const found = (trades: boolean, tries: number) => Array.from({ length: tries }, (_, t) => keepers(village(t + 1, trades), 300)).filter((k) => k && k.p < 0.05).length / tries;

describe("on whom an act rests", () => {
  it("counts the fewest people who make up half of it, out of those there", () => {
    const v: Days = { days: [1, 2, 3, 4], people: [{ name: "Ana", did: [true, true, true, true] }, { name: "Bruno", did: [false, true, false, null] }, { name: "Carla", did: [false, false, true, false] }] };
    expect(keepers(v, 100)).toMatchObject({ total: 6, half: 1, people: [{ name: "Ana", days: 4, there: 4 }, { name: "Bruno", days: 1, there: 3 }, { name: "Carla" }] });
    expect(keeperLines(ACTS.cook, [{ id: "v", days: v }])[0]).toMatch(/half of it by 1 of 3 people.*Ana 4 of 4/);
  });

  it("says nothing where nobody did it", () => {
    expect(keepers({ days: [1], people: [{ name: "Ana", did: [false] }] })).toBeUndefined();
  });

  it("finds work in few hands, and none where each day it falls to anyone", () => {
    expect(found(true, 30)).toBeGreaterThan(0.8);
    expect(found(false, 60)).toBeLessThan(0.15);
  });
});
