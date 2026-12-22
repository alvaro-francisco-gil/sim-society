import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ScriptedBackend } from "../src/llm/scripted.js";
import { RunLog, RunEvent } from "../src/sim/log.js";
import { Body, runScenario } from "../src/sim/run.js";
import { VirtualClock } from "../src/sim/clock.js";
import { Scenario } from "../src/sim/scenario.js";

const NOTE = '{"action":"note","text":"Bruno likes red wool"}', WAIT = '{"action":"wait","seconds":1}';

/** One agent writes the same note again and again; the results as logged. */
const results = async (wastedTurns?: "plain" | "told", replies = [NOTE, NOTE, NOTE]) => {
  const scenario = Scenario.parse({
    id: "t", description: "", world: "w", agents: [{ name: "Ana", description: "" }],
    budget: { seconds: 600, stepsPerAgent: replies.length }, actions: ["note", "wait"], ...(wastedTurns ? { mind: { wastedTurns } } : {}),
  });
  const heard: string[] = [];
  const body: Body = {
    name: "Ana", quit() {}, execute: async () => ({ ok: true, message: "waited" }),
    observe: (last) => { heard.push(last?.message ?? ""); return { t: 0, position: { x: 0, y: 64, z: 0 }, health: 20, food: 20, timeOfDay: 1000, inventory: {}, nearbyBlocks: {}, nearbyPlayers: [], chat: [], lastResult: last }; },
  };
  const t0 = 1_000_000, clock = new VirtualClock(t0, 0), dir = mkdtempSync(join(tmpdir(), "sim-wasted-"));
  const log = new RunLog(dir, t0, () => clock.now());
  await runScenario({ scenario, scenarioSha256: "x", backend: new ScriptedBackend("w", (_, i) => replies[i] ?? WAIT), bodies: [body], log, runId: "r", seed: 1, t0, world: {}, clock });
  const events = readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as RunEvent);
  return { results: events.filter((e) => e.type === "result"), heard };
};

describe("mind.wastedTurns", () => {
  it("told: a wasted turn's result says so, counts them in a row, and starts again after a useful turn", async () => {
    const { results: r, heard } = await results("told");
    expect(r.map((e) => /That turn changed nothing(.*): choose a different action now$/.exec(String(e.message))?.[1]))
      .toEqual([undefined, "", ", the 2nd in a row"]);
    expect(heard[2]).toBe(r[1].message);
    const { results: apart } = await results("told", [NOTE, NOTE, WAIT, NOTE]);
    expect(apart[1].wasted && apart[3].wasted).toBeTruthy();
    expect(String(apart[3].message)).toMatch(/That turn changed nothing: choose/);
  });
  it("changes only the words: the same turns are counted as wasted, and plain is the default", async () => {
    const [told, plain, unset] = [await results("told"), await results("plain"), await results()];
    expect(told.results.map((e) => e.wasted)).toEqual(plain.results.map((e) => e.wasted));
    expect(plain.results.filter((e) => e.wasted)).toHaveLength(2);
    expect(unset.results.map((e) => e.message)).toEqual(plain.results.map((e) => e.message));
    expect(JSON.stringify(plain.results)).not.toContain("changed nothing: choose");
  });
});
