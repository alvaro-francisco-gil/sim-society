import { describe, expect, it } from "vitest";
import { leadLines, leads, leadsOf } from "../src/analysis/lead.js";
import { ACTS } from "../src/analysis/spread.js";
import type { RunEvent } from "../src/sim/log.js";
import { rng } from "../src/sim/teach.js";

const act = ACTS.store;
const look = (t: number, agent: string, ...by: string[]) => ({ t: t * 1000, type: "observation", agent, observation: { seen: by.map((b) => `${b} stored 3 bread in the chest`) } }) as unknown as RunEvent;
const stores = (t: number, agent: string, ok = true) => [{ t: t * 1000, type: "action", agent, action: { action: "store", item: "bread", count: 3 } }, { t: t * 1000, type: "result", agent, ok }] as unknown as RunEvent[];

/** Eight people who store at rates of their own, in sight of each other half the time. With `leader`, whoever has just seen P0 do it
 *  often does too; with `star`, P0 is only seen more; at the `chest`, one sees mostly
 *  after having stored. */
function village(seed: number, leader: boolean, days = 15, sight: "even" | "star" | "chest" = "even") {
  const r = rng(seed), names = Array.from({ length: 8 }, (_, i) => `P${i}`), rate = names.map(() => 0.02 + 0.08 * r());
  return leadsOf(`v${seed}`, Array.from({ length: days }, (_, d) => {
    const events: RunEvent[] = [];
    let last: string[] = [], before: string[] = [];
    for (let t = 0; t < 40; t++) {
      const now: string[] = [];
      names.forEach((n, i) => {
        const sees = last.filter((b) => b !== n && r() < (sight === "star" && b === "P0" ? 0.9 : sight === "chest" ? (before.includes(n) ? 0.9 : 0.2) : 0.5));
        events.push(look(t * 30, n, ...sees));
        if (r() < rate[i] + (leader && sees.includes("P0") ? 0.4 : 0)) { now.push(n); events.push(...stores(t * 30 + 10, n)); }
      });
      [before, last] = [[...last, ...now], now];
    }
    return { runId: `d${d}`, events };
  }), act);
}
const first = (leader: boolean, sight: "even" | "star" | "chest", tries: number) => Array.from({ length: tries }, (_, t) => leads(village(t + 1, leader, 15, sight), 300).people.find((x) => x.name === "P0")!).filter((x) => x.p < 0.05).length / tries;

describe("who is followed", () => {
  it("counts who did it soon after seeing another do it, and not long after, unseen or in vain", () => {
    const v = leadsOf("v", [{ runId: "a", events: [
      look(0, "Ana"), ...stores(0, "Ana"), look(10, "Bruno", "Ana"), ...stores(20, "Bruno"), look(30, "Carla", "Ana"), ...stores(40, "Carla", false), ...stores(900, "Carla"), look(1000, "Dario"), ...stores(1001, "Dario"),
    ] }], act);
    expect(v.days[0].around).toEqual([{ first: "Ana", other: "Bruno", after: 1, before: 0 }]);
    expect(leads(v, 50).people[0]).toMatchObject({ name: "Ana", after: 1, before: 0 });
    expect(leadLines(act, [v])[1]).toMatch(/Ana .* after {3}1, before {3}0/);
  });

  it("finds the one others follow, and not one who is only seen more", () => {
    expect(first(true, "even", 20)).toBeGreaterThan(0.8);
    expect(first(true, "chest", 20)).toBeGreaterThan(0.5);
    expect(first(false, "star", 40)).toBeLessThan(0.15);
    expect(first(false, "chest", 40)).toBeLessThan(0.15);
  });

  it("makes no numbers about real people", () => {
    expect(() => leadsOf("v", [{ runId: "r", events: [{ t: 0, type: "join", agent: "Guest", human: true } as unknown as RunEvent] }], act)).toThrow(/real people/);
  });
});
