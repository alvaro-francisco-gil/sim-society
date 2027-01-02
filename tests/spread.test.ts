import { describe, expect, it } from "vitest";
import { ACTS, type Spread, against, pooled, spreadLines, spreadOf } from "../src/analysis/spread.js";
import type { RunEvent } from "../src/sim/log.js";
import { rng } from "../src/sim/teach.js";

const act = ACTS.cook;
const look = (t: number, agent: string, ...seen: string[]): RunEvent => ({ t, type: "observation", agent, observation: { seen } }) as unknown as RunEvent;
const did = (t: number, agent: string, action: object, more: object = {}): RunEvent[] => [{ t, type: "action", agent, action }, { t, type: "result", agent, ok: true, ...more }] as unknown as RunEvent[];
const cooks = (t: number, agent: string) => did(t, agent, { action: "smelt", item: "beef", count: 1 });
const names = ["Ana", "Bruno", "Carla", "Dario", "Elena", "Felix", "Greta", "Hugo"];

/** A village in which two start on their own, each cook is seen by some, and the rest start at any moment or, `copying`, mostly after seeing it. */
function village(seed: number, copying: boolean): Spread {
  const r = rng(seed), seen = new Set<string>(), begun = new Set<string>(), events: RunEvent[] = [];
  for (let t = 1; t <= 60; t++) for (const n of names) {
    const sights = [...begun].filter((b) => b !== n && r() < 0.03).map((b) => `${b} smelted 1 cooked_beef`);
    if (sights.length) seen.add(n);
    events.push(look(t * 1000, n, ...sights));
    if (!begun.has(n) && r() < (copying ? (seen.has(n) ? 0.15 : 0.005) : 0.03)) { begun.add(n); events.push(...cooks(t * 1000 + 500, n)); }
  }
  return spreadOf([{ runId: `v${seed}`, events }], act);
}

describe("how an act spreads", () => {
  it("says for each first time what was seen and heard of it before, across a village's days", () => {
    const one: RunEvent[] = [
      look(0, "Ana"), look(0, "Bruno"), look(0, "Carla"), ...did(500, "Ana", { action: "smelt", item: "raw_iron", count: 1 }), ...cooks(1000, "Ana"),
      look(2000, "Bruno", "Ana smelted 1 cooked_beef", "Bruno smelted 1 cooked_beef"),
      ...did(3000, "Ana", { action: "say", text: "Cooked beef fills more." }, { heard: ["Carla"] }), look(9000, "Ana"), look(9000, "Bruno"), look(9000, "Carla"),
    ];
    const two: RunEvent[] = [look(0, "Ana"), look(0, "Bruno"), look(0, "Carla"), ...cooks(1000, "Ana"), ...cooks(2000, "Bruno"), look(9000, "Carla")];
    const s = spreadOf([{ runId: "day-1", events: one }, { runId: "day-2", events: two }], act);
    expect(s.starts.map((x) => [x.runId, x.name, x.seen.by, x.told.by])).toEqual([["day-1", "Ana", [], []], ["day-2", "Bruno", ["Ana"], []]]);
    expect(s.starts[1].waiting).toEqual({ seen: [0], told: [1] });
    expect(s.never).toEqual([{ name: "Carla", seen: 0, told: 1 }]);
    expect(pooled([s, s])).toHaveLength(2);
    expect(spreadLines(act, [{ id: "v", spread: s }]).join("\n")).toContain("Bruno; had seen it 1 times (Ana), been told of it never");
  });

  it("leaves out of those waiting whoever was no longer there", () => {
    const s = spreadOf([{ runId: "r", events: [look(0, "Ana"), look(0, "Bruno"), look(0, "Carla"), ...cooks(5000, "Ana"), look(6000, "Bruno")] }], act);
    expect(s.starts[0].waiting.seen).toHaveLength(1);
  });

  it("finds copying where there is copying, and none where people start by themselves", () => {
    const of = (copying: boolean) => against(pooled(Array.from({ length: 12 }, (_, i) => village(i + 1, copying))), "seen")!;
    const copied = of(true), alone = of(false);
    expect(copied.ahead).toBeGreaterThan(0.6);
    expect(copied.p).toBeLessThan(0.001);
    expect(alone.ahead).toBeCloseTo(0.5, 1);
    expect(alone.p).toBeGreaterThan(0.05);
  });

  it("makes no numbers about real people", () => {
    expect(() => spreadOf([{ runId: "r", events: [{ t: 0, type: "join", agent: "Guest", human: true } as unknown as RunEvent] }], act)).toThrow(/real people/);
  });
});
