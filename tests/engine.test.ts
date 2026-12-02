import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseDecision } from "../src/agent/actions.js";
import { LlmMind } from "../src/agent/mind.js";
import { Observation, renderObservation } from "../src/agent/observation.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import { RunLog } from "../src/sim/log.js";
import { Body, runScenario } from "../src/sim/run.js";
import { Scenario, loadScenario } from "../src/sim/scenario.js";
import { compareRuns } from "../src/sim/compare.js";

const obs = (over: Partial<Observation> = {}): Observation => ({
  t: 0, position: { x: 1.2, y: 64, z: -3.7 }, health: 20, food: 20, timeOfDay: 1000,
  inventory: {}, nearbyBlocks: { oak_log: 5 }, nearbyPlayers: [{ name: "Bruno", distance: 3.4 }], chat: [], ...over,
});

describe("parseDecision", () => {
  it("reads a bare action", () => {
    expect(parseDecision('{"action":"say","text":"hi"}').action).toEqual({ action: "say", text: "hi" });
  });
  it("finds the object inside prose, code fences and think blocks", () => {
    const d = parseDecision('<think>{"no":1}</think>Sure!\n```json\n{"thought":"wood first","action":"collect","block":"oak_log","count":2}\n```');
    expect(d.action).toEqual({ action: "collect", block: "oak_log", count: 2 });
    expect(d.thought).toBe("wood first");
  });
  it("handles braces inside strings", () => {
    expect(parseDecision('{"action":"say","text":"a } b {"}').action).toEqual({ action: "say", text: "a } b {" });
  });
  it("rejects unknown actions and bad fields", () => {
    expect(() => parseDecision('{"action":"fly"}')).toThrow(/invalid action/);
    expect(() => parseDecision('{"action":"collect","block":"oak_log","count":99}')).toThrow(/count/);
    expect(() => parseDecision("I will collect wood")).toThrow(/no JSON/);
  });
});

describe("renderObservation", () => {
  it("states what the agent perceives, including the last result and chat", () => {
    const text = renderObservation(obs({ chat: [{ from: "Bruno", text: "hola", t: 5 }], lastResult: { ok: false, message: "no oak_log within 32 blocks" } }));
    expect(text).toContain("Your last action failed: no oak_log within 32 blocks");
    expect(text).toContain("Bruno: hola");
    expect(text).toContain("oak_log x5");
    expect(text).toContain("Bruno (3 m)");
    expect(text).toContain("Inventory: empty");
  });
  it("marks whispers as private and lists what was seen", () => {
    const text = renderObservation(obs({ chat: [{ from: "Bruno", text: "psst", t: 1, private: true }], seen: ["Bruno picked up 2 oak_log"] }));
    expect(text).toContain("Bruno (to you only): psst");
    expect(text).toContain("Seen:\n  Bruno picked up 2 oak_log");
  });
});

describe("LlmMind", () => {
  const config = { persona: { name: "Ana", description: "x" }, world: "a forest", memorySteps: 2, temperature: 0.5, seed: 7 };
  it("retries once with the error when the reply is unusable", async () => {
    const replies = ["let me think", '{"action":"wait","seconds":2}'];
    const llm = new ScriptedBackend("t", (_r, i) => replies[i]);
    const step = await new LlmMind(llm, config).decide(obs());
    expect(step.decision?.action).toEqual({ action: "wait", seconds: 2 });
    expect(step.attempts).toHaveLength(2);
    expect(step.attempts[0].error).toMatch(/no JSON/);
  });
  it("gives up after two unusable replies", async () => {
    const step = await new LlmMind(new ScriptedBackend("t", () => "nope"), config).decide(obs());
    expect(step.decision).toBeUndefined();
  });
  it("keeps only the last N exchanges as memory", async () => {
    const seen: number[] = [];
    const llm = new ScriptedBackend("t", (req) => { seen.push(req.messages.length); return '{"action":"wait","seconds":1}'; });
    const mind = new LlmMind(llm, config);
    for (let i = 0; i < 5; i++) await mind.decide(obs());
    expect(seen).toEqual([1, 3, 5, 5, 5]);
  });
});

describe("runScenario", () => {
  it("runs every agent to its step budget and logs each step", async () => {
    const scenario = Scenario.parse({
      id: "t", description: "", world: "w", agents: [{ name: "Ana", description: "" }, { name: "Bruno", description: "" }],
      budget: { seconds: 60, stepsPerAgent: 3 },
    });
    const fake = (name: string): Body => ({
      name, quit() {},
      observe: () => obs(),
      execute: async (a) => ({ ok: a.action !== "collect", message: "done" }),
    });
    const policy = ['{"action":"say","text":"hi"}', '{"action":"collect","block":"oak_log","count":1}', "garbage"];
    const backend = new ScriptedBackend("p", (_r, i) => policy[i % policy.length]);
    const dir = mkdtempSync(join(tmpdir(), "sim-run-"));
    const log = new RunLog(dir, Date.now());
    const sums = await runScenario({ scenario, scenarioSha256: "x", backend, bodies: [fake("Ana"), fake("Bruno")], log, runId: "r", seed: 1, t0: Date.now(), world: {} });
    expect(sums.map((s) => s.steps)).toEqual([3, 3]);
    const events = readFileSync(log.eventsPath, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(events[0].type).toBe("run_start");
    expect(events.at(-1).type).toBe("run_end");
    expect(events.filter((e) => e.type === "observation")).toHaveLength(6);
    expect(JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")).backend).toBe("scripted:p");
  });
});

describe("scenarios", () => {
  it("hello-world parses", () => {
    expect(loadScenario(join(import.meta.dirname, "../scenarios/hello-world.json")).scenario.agents).toHaveLength(2);
  });
});

describe("compareRuns", () => {
  const trace = (actions: string[], inv: Record<string, number>, dx = 0) => ({
    steps: actions.map((a, i) => ({ action: a, ok: true, message: "m", position: { x: i + dx, y: 64, z: 0 } })),
    finalInventory: inv,
  });
  it("finds the first step where two runs part", () => {
    const [d] = compareRuns({ Ana: trace(["a", "b", "c"], { oak_log: 2 }) }, { Ana: trace(["a", "x", "c"], { oak_log: 2 }, 3) });
    expect(d).toEqual({ agent: "Ana", firstDifferentStep: 2, sameFinalInventory: true, maxPositionGap: 3 });
  });
  it("reports identical runs as identical", () => {
    const [d] = compareRuns({ Ana: trace(["a"], { a: 1, b: 2 }) }, { Ana: trace(["a"], { b: 2, a: 1 }) });
    expect(d.firstDifferentStep).toBeUndefined();
    expect(d.sameFinalInventory).toBe(true);
  });
});
