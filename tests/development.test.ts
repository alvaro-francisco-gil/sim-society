import { describe, expect, it } from "vitest";
import { development, trendOf } from "../src/analysis/development.js";
import { analyze } from "../src/analysis/index.js";
import type { RunEvent } from "../src/sim/log.js";

const obs = (t: number, agent: string, near: [string, number][] = [], inventory: Record<string, number> = {}): RunEvent =>
  ({ t, type: "observation", agent, observation: { position: { x: 0, y: 64, z: 0 }, inventory, nearbyPlayers: near.map(([name, distance]) => ({ name, distance })) } });
const act = (t: number, agent: string, action: Record<string, unknown>, ok = true, extra: Record<string, unknown> = {}): RunEvent[] =>
  [{ t, type: "action", agent, action }, { t: t + 1, type: "result", agent, ok, message: "", ...extra }];

/** Two days of three agents with money, a test, a mood probe, roles and a refusal. */
function days(): RunEvent[] {
  return [
    { t: 0, type: "run_start" },
    ...["Ana", "Bruno", "Carla"].map((a) => ({ t: 0, type: "join" as const, agent: a })),
    { t: 0, type: "world", economy: "start", currency: "coins", balances: { Ana: 4, Bruno: 4, Carla: 4 } },
    { t: 0, type: "institution", kind: "roles", roles: { Ana: "teacher", Bruno: "student", Carla: "student" } },
    { t: 0, type: "world", teach: "setup", pattern: ["red", "blue", "red"], kinds: 2 },
    { t: 10, type: "phase", name: "day-1", agents: ["Ana", "Bruno", "Carla"], seconds: 60 },
    obs(100, "Ana", [["Bruno", 3], ["Carla", 9]], { red_wool: 2 }),
    obs(100, "Bruno", [["Ana", 3]]),
    ...act(200, "Ana", { action: "whisper", player: "Bruno", text: "red blue red" }),
    ...act(300, "Bruno", { action: "say", text: "thanks" }, true, { heard: ["Ana", "Carla"] }),
    ...act(400, "Carla", { action: "go_to", x: 1, z: 1 }, false),
    { t: 401, type: "institution", kind: "refused", agent: "Carla", rule: "zone", action: "go_to" },
    { t: 500, type: "world", economy: "pay", agent: "Ana", to: "Bruno", amount: 3, balances: { Ana: 1, Bruno: 7 } },
    { t: 600, type: "probe", agent: "Bruno", probe: "mood", answer: 2 },
    { t: 60_000, type: "phase", name: "night-1", agents: [], seconds: 0, night: true },
    { t: 60_100, type: "phase", name: "day-2", agents: ["Ana", "Bruno", "Carla"], seconds: 60 },
    { t: 61_000, type: "world", teach: "test", test: "post", agent: "Bruno", pad: ["red", "blue", "red"] },
    { t: 61_000, type: "world", economy: "earn", agent: "Bruno", amount: 5, rule: "test", balance: 12 },
    { t: 61_500, type: "world", teach: "test", test: "post", agent: "Carla", pad: ["blue", "blue", "blue"] },
    { t: 62_000, type: "probe", agent: "Bruno", probe: "mood", answer: 4 },
    { t: 62_000, type: "probe", agent: "Carla", probe: "mood", answer: 3 },
    obs(62_100, "Ana", [], { red_wool: 1 }),
    { t: 63_000, type: "run_end" },
  ];
}

describe("how a population developed", () => {
  it("cuts a run with nights into its days, and marks its phases", () => {
    const d = development(days());
    expect(d.windowing).toBe("days");
    expect(d.windows.map((w) => w.label)).toEqual(["day 1", "day 2"]);
    expect(d.windows[0]).toMatchObject({ from: 0, to: 60_000 });
    expect(d.marks.map((m) => m.label)).toEqual(["day-1", "day-2"]);
    expect(d.agents).toEqual(["Ana", "Bruno", "Carla"]);
  });

  it("follows money: balances carried from day to day, their total and Gini, what moved", () => {
    const d = development(days());
    expect(d.currency).toBe("coins");
    expect(d.agentSeries["money (coins)"]).toEqual({ Ana: [1, 1], Bruno: [7, 12], Carla: [4, 4] });
    expect(d.population["money (coins): total"]).toEqual([12, 17]);
    expect(d.population["money (coins): Gini"]![0]).toBeCloseTo(0.333, 3);
    expect(d.population.paid).toEqual([3, 0]);
    expect(d.population.earned).toEqual([0, 5]);
    expect(d.run.paid).toBe(3);
  });

  it("follows knowledge, contact, mood, refusals and items", () => {
    const d = development(days());
    expect(d.agentSeries["test score"]).toEqual({ Ana: [null, null], Bruno: [null, 1], Carla: [null, 0.333] });
    expect(d.population["mean test score"]).toEqual([null, 0.667]);
    expect(d.population["exact tests"]).toEqual([0, 1]);
    // Ana whispered to Bruno, Bruno's say was heard by Ana and Carla: two pairs; only Ana–Bruno were within 5 blocks.
    expect(d.population.messages).toEqual([2, 0]);
    expect(d.population["pairs who talked"]).toEqual([2, 0]);
    expect(d.networks.talk[0]).toEqual(expect.arrayContaining([["Ana", "Bruno", 2], ["Bruno", "Carla", 1]]));
    expect(d.networks.near[0]).toEqual([["Ana", "Bruno", 2]]);
    expect(d.agentSeries["probe: mood"]).toEqual({ Ana: [null, null], Bruno: [2, 4], Carla: [null, 3] });
    expect(d.population["probe: mood (mean)"]).toEqual([2, 3.5]);
    expect(d.roles).toEqual({ Ana: "teacher", Bruno: "student", Carla: "student" });
    expect(d.population["refused: zone"]).toEqual([1, 0]);
    expect(d.population["failed actions"]).toEqual([1, 0]);
    expect(d.agentSeries["items held"].Ana).toEqual([2, 1]);
    expect(d.end.Bruno).toMatchObject({ "money (coins)": 12, "test score": 1, "probe: mood": 4, "messages sent": 1 });
  });

  it("cuts a run without days into about 20 windows of a round length", () => {
    const d = development([{ t: 0, type: "run_start" }, ...act(1000, "Ana", { action: "say", text: "hi" }), { t: 90_000, type: "run_end" }]);
    expect(d.windowing).toBe("time");
    expect(d.windows).toHaveLength(19);
    expect(d.windows[1]).toEqual({ from: 5000, to: 10_000, label: "0:05–0:10" });
    expect(d.population.messages[0]).toBe(1);
  });

  it("goes into analysis.json without the per-agent part", () => {
    const a = analyze("r", days());
    expect(a.development).toEqual(trendOf(development(days())));
    expect(a.development).not.toHaveProperty("agentSeries");
    expect(a.development).not.toHaveProperty("networks");
  });

  it("reads a long run of 100 agents (120,000 events) in one pass", () => {
    const names = Array.from({ length: 100 }, (_, i) => `A${i}`);
    const events: RunEvent[] = [];
    for (let i = 0; i < 40_000; i++) {
      const a = names[i % 100], b = names[(i + 1) % 100];
      events.push(obs(i * 10, a, [[b, 2], [names[(i + 50) % 100], 30]]), ...act(i * 10 + 1, a, { action: "whisper", player: b, text: "x" }));
    }
    expect(events).toHaveLength(120_000);
    const start = Date.now();
    const d = development(events);
    expect(Date.now() - start).toBeLessThan(5000);
    expect(d.agents).toHaveLength(100);
    expect(d.windows.length).toBeLessThanOrEqual(20);
    expect(d.run.messages).toBe(40_000);
    expect(d.run["pairs who talked"]).toBe(100);
  });
});
