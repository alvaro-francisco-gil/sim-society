import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { actionDocs, parseDecision } from "../src/agent/actions.js";
import { Observation } from "../src/agent/observation.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import { RunLog, RunEvent } from "../src/sim/log.js";
import { Body, runScenario } from "../src/sim/run.js";
import { VirtualClock } from "../src/sim/clock.js";
import { Scenario } from "../src/sim/scenario.js";
import { turnLines } from "../src/sim/arrivals.js";

const obs = (over: Partial<Observation> = {}): Observation => ({
  t: 0, position: { x: 0, y: 64, z: 0 }, health: 20, food: 20, timeOfDay: 1000,
  inventory: {}, nearbyBlocks: {}, nearbyPlayers: [], chat: [], ...over,
});

describe("notes beside an action: parsing and the offer", () => {
  it("keeps a note beside any action, and leaves it out of the action", () => {
    const d = parseDecision('{"action":"say","text":"hi","note":"Bruno likes red"}', undefined, "beside");
    expect(d.action).toEqual({ action: "say", text: "hi" });
    expect(d.note).toBe("Bruno likes red");
    expect(parseDecision('{"action":"say","text":"hi"}', undefined, "beside").note).toBeUndefined();
    expect(parseDecision('{"action":"say","text":"hi","note":"  "}', undefined, "beside").note).toBeUndefined();
  });
  it("by default reads no note beside, and still takes the note action", () => {
    const d = parseDecision('{"action":"say","text":"hi","note":"x"}');
    expect(d.note).toBeUndefined();
    expect(parseDecision('{"action":"note","text":"red"}').action).toEqual({ action: "note", text: "red" });
  });
  it("does not offer the note action beside, and says a note may ride on any action", () => {
    expect(actionDocs(undefined, "beside")).not.toContain('"action":"note"');
    expect(actionDocs(undefined, "beside")).toMatch(/Any action may also carry "note"/);
    expect(actionDocs()).toContain('"action":"note"');
    expect(actionDocs()).not.toMatch(/Any action may also carry/);
    expect(() => parseDecision('{"action":"note","text":"red"}', undefined, "beside")).toThrow(/not possible here/);
  });
  it("offers no note beside where the note action would not be offered", () => {
    expect(actionDocs(["say", "wait"], "beside")).not.toMatch(/"note"/);
    expect(parseDecision('{"action":"say","text":"hi","note":"x"}', ["say", "wait"], "beside").note).toBeUndefined();
  });
});

describe("notes beside an action: the runner", () => {
  const run = async (notes: "action" | "beside" | undefined, replies: string[]) => {
    const scenario = Scenario.parse({
      id: "t", description: "", world: "w", agents: [{ name: "Ana", description: "" }],
      budget: { seconds: 600, stepsPerAgent: replies.length }, actions: ["note", "say", "wait"],
      ...(notes ? { mind: { notes } } : {}),
    });
    const executed: string[] = [];
    const body: Body = { name: "Ana", quit() {}, observe: (last) => obs({ lastResult: last }), execute: async (a) => { executed.push(a.action); return { ok: true, message: "done" }; } };
    const systems: string[] = [];
    const backend = new ScriptedBackend("n", (req, i) => { systems.push(req.system); return replies[i] ?? '{"action":"wait","seconds":1}'; });
    const t0 = 1_000_000, clock = new VirtualClock(t0, 0);
    const dir = mkdtempSync(join(tmpdir(), "sim-notes-"));
    const log = new RunLog(dir, t0, () => clock.now());
    await runScenario({ scenario, scenarioSha256: "x", backend, bodies: [body], log, runId: "r", seed: 1, t0, world: {}, clock });
    const events = readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as RunEvent);
    return { scenario, executed, systems, events };
  };

  it("defaults to the note action, as recorded runs had it", async () => {
    const { scenario, systems } = await run(undefined, ['{"action":"note","text":"remember red"}', '{"action":"wait","seconds":1}']);
    expect(scenario.mind.notes).toBe("action");
    expect(systems[0]).toContain('"action":"note"');
    expect(systems[1]).toContain("- remember red");
  });

  it("writes a note beside the action, and the turn goes to the action", async () => {
    const { executed, systems, events } = await run("beside", ['{"action":"say","text":"hi","note":"Bruno likes red"}', '{"action":"wait","seconds":1}']);
    expect(executed).toEqual(["say", "wait"]);
    expect(systems[1]).toContain("- Bruno likes red");
    const result = events.find((e) => e.type === "result")!;
    expect(result.ok).toBe(true);
    expect(String(result.message)).toMatch(/done; you wrote it in your notebook \(1 notes\)/);
    expect(events.find((e) => e.type === "note")).toMatchObject({ agent: "Ana", text: "Bruno likes red", beside: true, ok: true });
    expect(events.find((e) => e.type === "action")).toMatchObject({ note: "Bruno likes red" });
  });

  it("refuses a note already written, and the action still went well", async () => {
    const { events } = await run("beside", ['{"action":"say","text":"hi","note":"red first"}', '{"action":"say","text":"yo","note":"Red first."}']);
    const results = events.filter((e) => e.type === "result");
    expect(results[1].ok).toBe(true);
    expect(results[1].wasted).toBeUndefined();
    expect(String(results[1].message)).toBe("done; note not written: already in your notebook");
    expect(events.filter((e) => e.type === "note").map((e) => e.refused ?? "written")).toEqual(["written", "already written"]);
    expect(turnLines(events).at(-1)).toBe("notes beside  1 written, 1 refused: 1 already written");
  });
});
