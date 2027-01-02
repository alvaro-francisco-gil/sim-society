import { describe, expect, it } from "vitest";
import { type Days, daysOf, habit, habitLines, onlyNew } from "../src/analysis/habit.js";
import { ACTS } from "../src/analysis/spread.js";
import type { RunEvent } from "../src/sim/log.js";
import { rng } from "../src/sim/teach.js";

const act = ACTS.cook;
const ev = (e: object) => e as unknown as RunEvent;
const day = (d: number) => ev({ t: 0, type: "world", wild: "day", day: d });
const here = (agent: string) => ev({ t: 0, type: "observation", agent, observation: {} });
const cooks = (agent: string, ok = true) => [ev({ t: 1, type: "action", agent, action: { action: "smelt", item: "beef", count: 1 } }), ev({ t: 1, type: "result", agent, ok })];

/** Eight people over some days. Each has a rate of their own and each day a pull of its own; with `habit`, who did it yesterday mostly does it again. */
function village(seed: number, withHabit: boolean, days = 10): Days {
  const r = rng(seed), pull = Array.from({ length: days }, () => r() * 1.6 + 0.2);
  return { days: pull.map((_, i) => i + 1), people: Array.from({ length: 8 }, (_, n) => {
    const own = 0.1 + 0.4 * r(), did: boolean[] = [];
    for (const p of pull) did.push(r() < (withHabit && did.at(-1) ? 0.75 : own * p));
    return { name: `P${n}`, did };
  }) };
}
const shareFound = (withHabit: boolean, tries: number, villages: number) => Array.from({ length: tries }, (_, t) => habit(Array.from({ length: villages }, (_, v) => village(1000 * t + v + 1, withHabit)), 200)!.p).filter((p) => p < 0.05).length / tries;

describe("whether an act lasts", () => {
  it("reads who did it each day, across a village's runs, and leaves out whoever was not there", () => {
    const one = [day(1), here("Ana"), here("Bruno"), here("Carla"), ...cooks("Ana"), ...cooks("Bruno", false), day(2), here("Ana"), here("Carla"), ...cooks("Ana")];
    const v = daysOf([{ runId: "a", events: one }, { runId: "b", events: [day(3), here("Ana"), here("Bruno"), ...cooks("Bruno")] }], act);
    expect(v).toEqual({ days: [1, 2, 3], people: [{ name: "Ana", did: [true, true, false] }, { name: "Bruno", did: [false, null, true] }, { name: "Carla", did: [false, false, null] }] });
    expect(habit([v], 50)).toMatchObject({ after: 0.5, afterDays: 2, otherwise: 0, otherwiseDays: 1, again: 1 });
    expect(habitLines(act, [{ id: "v", days: v }]).join("\n")).toContain("Ana        ##.");
  });

  it("counts once the days that copies of a village share", () => {
    const runs = (...ids: string[]) => ids.map((runId) => ({ runId }));
    expect(onlyNew([{ id: "a", runs: runs("1", "2") }, { id: "b", runs: runs("1", "3") }]).map((v) => v.runs.map((r) => r.runId))).toEqual([["1", "2"], ["3"]]);
  });

  it("finds a habit where there is one, and none where people and days only differ", () => {
    expect(shareFound(true, 20, 3)).toBeGreaterThan(0.8);
    expect(shareFound(false, 40, 3)).toBeLessThan(0.15);
  });

  it("makes no numbers about real people", () => {
    expect(() => daysOf([{ runId: "r", events: [ev({ t: 0, type: "join", agent: "Guest", human: true })] }], act)).toThrow(/real people/);
  });
});
