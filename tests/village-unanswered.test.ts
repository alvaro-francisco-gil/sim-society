import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ScriptedBackend } from "../src/llm/scripted.js";
import { VirtualClock } from "../src/sim/clock.js";
import { RunLog } from "../src/sim/log.js";
import { type Body, UNANSWERED_PER_AGENT, type VillageSide, runScenario } from "../src/sim/run.js";
import { Scenario } from "../src/sim/scenario.js";

const village: VillageSide = { lines: () => [], act: () => undefined };

/** One agent for twenty turns, whose model fails on the calls `fails` says. */
const live = async (fails: (call: number) => boolean, side?: VillageSide) => {
  const scenario = Scenario.parse({ id: "t", description: "", world: "w", agents: [{ name: "Ana", description: "" }], budget: { seconds: 600, stepsPerAgent: 20 }, actions: ["wait"] });
  const body: Body = {
    name: "Ana", quit() {}, execute: async () => ({ ok: true, message: "waited" }),
    observe: (last) => ({ t: 0, position: { x: 0, y: 64, z: 0 }, health: 20, food: 20, timeOfDay: 1000, inventory: {}, nearbyBlocks: {}, nearbyPlayers: [], chat: [], lastResult: last }),
  };
  let call = 0;
  const backend = new ScriptedBackend("w", () => { if (fails(call++)) throw new Error("fetch failed"); return '{"action":"wait","seconds":1}'; });
  const t0 = 1_000_000, clock = new VirtualClock(t0, 0), log = new RunLog(mkdtempSync(join(tmpdir(), "sim-unanswered-")), t0, () => clock.now());
  return (await runScenario({ scenario, scenarioSha256: "x", backend, bodies: [body], log, runId: "r", seed: 1, t0, world: {}, clock, village: side }))[0];
};

describe("a model that stops answering", () => {
  it("ends a village's run, so that its days are not kept as lived", async () => {
    await expect(live((n) => n >= 5, village)).rejects.toThrow(`the model stopped answering (${UNANSWERED_PER_AGENT} calls in a row): fetch failed`);
  });
  it("does not when it answers in between, nor in a run that is no village", async () => {
    expect((await live((n) => n % 2 === 0, village)).llmErrors).toBe(10);
    expect((await live(() => true)).llmErrors).toBe(20);
  });
});
