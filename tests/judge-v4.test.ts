import { describe, expect, it } from "vitest";
import { JUDGE_VERSION, judge, scoreTest, shiftedChance, shiftedRight } from "../src/judge/metrics.js";
import type { RunEvent } from "../src/sim/log.js";

const P = ["y", "r", "g", "y", "r", "g", "y", "r", "b"];

describe("the shifted score (judge 4)", () => {
  it("is the strict score when the pad is laid in place", () => {
    expect(scoreTest(P, P)).toEqual({ right: 9, score: 1, exact: true, shifted: 1 });
  });

  it("credits the right rhythm laid one slot late, which the strict score does not", () => {
    const late = ["g", ...P.slice(0, 8)];
    const s = scoreTest(P, late);
    expect(s.score).toBeLessThan(0.4);
    expect(s.shifted).toBe(0.889); // 8 of 9: the first slot has nothing to match
    expect(shiftedRight(P, ["r", "g", "y", "r", "g", "y", "r", "b", "b"])).toBe(8); // one slot early
  });

  it("gives a wrong rhythm no more than its best reading", () => {
    // A cycle of four where the rule is a cycle of three: no reading fits it well.
    expect(scoreTest(P, ["y", "r", "g", "b", "y", "r", "g", "b", "y"]).shifted).toBeLessThan(0.5);
  });

  it("has a guessing level above 1 / kinds, the same every time", () => {
    const kinds = ["y", "r", "g", "b"];
    const c = shiftedChance(P, kinds);
    expect(c).toBeGreaterThan(0.25);
    expect(c).toBeLessThan(0.5);
    expect(shiftedChance(P, kinds)).toBe(c);
  });
});

describe("judge 4 on a run", () => {
  const ev = (e: Partial<RunEvent>): RunEvent => ({ t: 0, type: "world", ...e }) as RunEvent;
  const events: RunEvent[] = [
    ev({ teach: "setup", condition: "told", seed: 0, slots: 9, kinds: 4, pattern: P, students: ["Ana"] }),
    ev({ teach: "test", test: "pre", agent: "Ana", pad: ["b", "b", "b", "b", "b", "b", "b", "b", "b"] }),
    ev({ teach: "test", test: "post", agent: "Ana", pad: ["g", ...P.slice(0, 8)] }),
    ev({ economy: "start", currency: "coins", balances: { Ana: 3, Bo: 3 } }),
    ev({ economy: "earn", agent: "Ana", amount: 5 }),
    ev({ economy: "pay", agent: "Ana", to: "Bo", amount: 2 }),
    ev({ economy: "buy", agent: "Bo", item: "hint", price: 4 }),
    ev({ economy: "end", balances: { Ana: 6, Bo: 1 } }),
  ];
  const j = judge("r", events, {});

  it("is version 4", () => expect(JUDGE_VERSION).toBe("4"));

  it("reports the shifted means beside the strict ones", () => {
    expect(j.teaching!.mean.post).toBeLessThan(0.4);
    expect(j.teaching!.mean.shiftedPost).toBe(0.889);
    expect(j.teaching!.shiftedChance).toBeGreaterThan(j.teaching!.chance);
  });

  it("grades the economy from the World's events", () => {
    expect(j.economy).toMatchObject({ currency: "coins", earned: 5, paid: 2, bought: 1, balances: { Ana: 6, Bo: 1 }, total: 7 });
    expect(j.economy!.gini).toBeCloseTo(0.357, 3);
  });

  it("has no economy section without an economy", () => {
    expect(judge("r", events.filter((e) => !e.economy), {}).economy).toBeUndefined();
  });
});
