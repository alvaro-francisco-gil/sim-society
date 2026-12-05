import { describe, expect, it } from "vitest";
import type { TeachingJudgement } from "../src/judge/metrics.js";
import { bootstrapMean, teachStats, wilson } from "../scripts/teach-stats.js";

describe("teach-skill headline numbers", () => {
  it("Wilson intervals match known values and stay in [0, 1]", () => {
    const [lo, hi] = wilson(13, 59);
    expect(lo).toBeCloseTo(0.134, 2);
    expect(hi).toBeCloseTo(0.344, 2);
    expect(wilson(0, 5)[0]).toBe(0);
    expect(wilson(5, 5)[1]).toBe(1);
  });
  it("a bootstrap interval holds the mean, is seeded, and is a point for constant data", () => {
    const xs = [0.1, 0.4, 0.5, 0.9, 1, 0.3];
    const ci = bootstrapMean(xs);
    expect(ci[0]).toBeLessThan(0.533);
    expect(ci[1]).toBeGreaterThan(0.533);
    expect(bootstrapMean(xs)).toEqual(ci);
    expect(bootstrapMean([0.5, 0.5, 0.5])).toEqual([0.5, 0.5]);
  });
  it("pools students across runs", () => {
    const t = (seed: number, scores: [number, number][]): TeachingJudgement => ({
      condition: "dialogue", seed, slots: 9, kinds: 4, chance: 0.25,
      students: Object.fromEntries(scores.map(([pre, post], i) => [`S${i}`, { pre: { right: 0, score: pre, exact: pre === 1 }, post: { right: 0, score: post, exact: post === 1 }, gain: post - pre }])),
      mean: { n: scores.length, pre: 0, post: 0, gain: 0, exactPre: 0, exactPost: 0 },
    });
    const s = teachStats([t(0, [[0.2, 1], [0.3, 0.5]]), t(1, [[0.1, 1]])]);
    expect(s.n).toBe(3);
    expect(s.post.mean).toBeCloseTo(0.833, 3);
    expect(s.exactPost.k).toBe(2);
    expect(s.seeds).toEqual([0, 1]);
  });
});
