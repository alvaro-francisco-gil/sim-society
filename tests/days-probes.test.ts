import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Notebook } from "../src/agent/notebook.js";
import { CompletionRequest } from "../src/llm/backend.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import { withDays } from "../src/sim/days.js";
import type { RunEvent } from "../src/sim/log.js";
import { probeTimes } from "../src/sim/probes.js";
import { Scenario } from "../src/sim/scenario.js";
import { runInText } from "../src/sim/text-run.js";
import { viewData } from "../src/sim/view.js";

const runsDir = () => mkdtempSync(join(tmpdir(), "sim-days-"));
const events = (dir: string): RunEvent[] => readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
const last = (req: CompletionRequest) => String(req.messages.at(-1)?.content ?? "");

function villageScenario(days: Record<string, unknown>, probes: unknown[] = []) {
  return Scenario.parse({
    id: "text-days", description: "Two villagers over two days.", world: "A village.",
    agents: [{ name: "DayAna", description: "" }, { name: "DayBruno", description: "" }],
    actions: ["note", "wait", "press"],
    days, probes,
    budget: { seconds: 120, stepsPerAgent: 200 }, actionTimeoutSeconds: 10,
  });
}

/** Writes one note on day 1, presses its button once, then waits; rewrites its notebook at night;
 *  answers every probe. Every system prompt it saw is kept, to check what the agent was shown. */
function villager(systems: string[], opts: { reflect?: string; probeReply?: string } = {}) {
  const wrote = new Set<string>(), pressed = new Set<string>();
  return new ScriptedBackend("villager", (req) => {
    const me = /You are (\w+)/.exec(req.system)![1];
    systems.push(req.system);
    const q = last(req);
    if (q.startsWith("Night falls")) return opts.reflect ?? `{"notebook":["${me} learned that the red stone marks the well"]}`;
    if (q.startsWith("A short question")) return opts.probeReply ?? (q.includes("yes\" or \"no") ? '{"answer":"yes","why":"the others are kind"}' : '{"answer":4,"why":"I like it here"}');
    if (!wrote.has(me)) { wrote.add(me); return `{"action":"note","text":"${me}: the well is by the red stone"}`; }
    if (!pressed.has(me)) { pressed.add(me); return '{"action":"press"}'; }
    return '{"action":"wait","seconds":5}';
  });
}

const PROBES = [
  { id: "belong", question: "How much do you feel you belong here?", answer: "scale", at: [10], afterPhases: ["night-1"] },
  { id: "moved", question: "Did something move you today?", answer: "yes-no", afterPhases: ["day-2"] },
];

describe("days and nights", () => {
  it("runs days with a night between, where each agent rewrites its notebook", async () => {
    const systems: string[] = [];
    const s = villageScenario({ count: 2, dayMinutes: 0.5 }, PROBES);
    const r = await runInText({ scenario: s, scenarioSha256: "t", backend: villager(systems), label: "t", seed: 0, runsDir: runsDir() });
    const ev = events(r.dir);
    expect(ev.filter((e) => e.type === "phase").map((e) => e.name)).toEqual(["day-1", "night-1", "day-2"]);
    const refl = ev.filter((e) => e.type === "reflection");
    expect(refl.map((e) => e.agent).sort()).toEqual(["DayAna", "DayBruno"]);
    const ana = refl.find((e) => e.agent === "DayAna")!;
    expect(ana.before).toEqual(["DayAna: the well is by the red stone"]);
    expect(ana.after).toEqual(["DayAna learned that the red stone marks the well"]);
    // On day 2 the prompt shows the rewritten notebook, not the old note.
    const day2 = ev.find((e) => e.type === "phase" && e.name === "day-2")!.t;
    const laterObs = ev.find((e) => e.type === "observation" && e.agent === "DayAna" && e.t >= day2)!;
    expect((laterObs.observation as { chat: { from: string; text: string }[] }).chat.map((c) => c.text)).toContain("Day 2 of 2 begins.");
    expect(systems.at(-1)).toContain("learned that the red stone marks the well");
    expect(systems.at(-1)).not.toContain("the well is by the red stone");
  });

  it("asks probes out of turn, at times and after phases, and writes probes.csv with the presses", async () => {
    const s = villageScenario({ count: 2, dayMinutes: 0.5 }, PROBES);
    const r = await runInText({ scenario: s, scenarioSha256: "t", backend: villager([]), label: "t", seed: 0, runsDir: runsDir() });
    const ev = events(r.dir);
    const probes = ev.filter((e) => e.type === "probe");
    // belong: at 10 s and after the night; moved: after day 2. Two agents each.
    expect(probes.map((e) => `${e.probe}/${e.trigger}`).sort()).toEqual([
      "belong/after night-1", "belong/after night-1", "belong/at 10 s", "belong/at 10 s", "moved/after day-2", "moved/after day-2",
    ]);
    expect(probes.find((e) => e.probe === "belong")).toMatchObject({ answer: 4, why: "I like it here", kind: "scale" });
    expect(probes.find((e) => e.probe === "moved")).toMatchObject({ answer: "yes", kind: "yes-no" });
    // Answering costs no step: the judge's step count equals the observations.
    expect(ev.filter((e) => e.type === "llm").length).toBe(ev.filter((e) => e.type === "observation").length);
    const csv = readFileSync(join(r.dir, "probes.csv"), "utf8").trim().split("\n");
    expect(csv[0]).toBe("t,agent,kind,probe,trigger,answer,why,error");
    const rows = csv.slice(1).map((l) => l.split(",")[2]);
    expect(rows.filter((k) => k === "press")).toHaveLength(2);
    expect(rows.filter((k) => k === "probe")).toHaveLength(6);
    // The replay shows them: answers per probe and moment, presses per agent, nights in the timeline.
    const v = viewData(r.dir);
    expect(v.selfReports).toHaveLength(6);
    expect(v.presses).toEqual({ DayAna: 1, DayBruno: 1 });
    expect(v.lines.filter((l) => l.kind === "reflection")).toHaveLength(2);
  });

  it("logs an unusable probe answer as an error, and the run goes on", async () => {
    const s = villageScenario({ count: 1, dayMinutes: 0.5 }, [{ id: "belong", question: "How much do you belong?", answer: "scale", at: [5] }]);
    const r = await runInText({ scenario: s, scenarioSha256: "t", backend: villager([], { probeReply: '{"answer":9}' }), label: "t", seed: 0, runsDir: runsDir() });
    const p = events(r.dir).filter((e) => e.type === "probe");
    expect(p).toHaveLength(2);
    expect(p[0].error).toMatch(/answer/);
    expect(p[0].replies).toHaveLength(2);
  });

  it("wipes notebooks at night for a control, and keeps them when a rewrite is unusable", async () => {
    const wiped: string[] = [];
    await runInText({ scenario: villageScenario({ count: 2, dayMinutes: 0.5, reflection: false, wipeNotebooks: true }), scenarioSha256: "t", backend: villager(wiped), label: "t", seed: 0, runsDir: runsDir() });
    expect(wiped.at(-1)).toContain("Your notebook is empty.");
    const kept: string[] = [];
    const r = await runInText({ scenario: villageScenario({ count: 2, dayMinutes: 0.5 }), scenarioSha256: "t", backend: villager(kept, { reflect: "I would rather not" }), label: "t", seed: 0, runsDir: runsDir() });
    expect(kept.at(-1)).toContain("the well is by the red stone");
    expect(events(r.dir).find((e) => e.type === "reflection")!.error).toBeTruthy();
  });

  it("puts a teach-skill night between the lesson and the post-test", () => {
    const phase = (name: string) => ({ name, seconds: 10, agents: ["A"] });
    const out = withDays({ count: 2, dayMinutes: 3, reflection: true, reflectionChars: 800, reflectionPasses: 1, wipeNotebooks: false, keepMemory: false, homes: {}, presentation: false },
      [phase("pre-test"), phase("lesson"), phase("post-test")], ["A"])!;
    expect(out.map((p) => p.name)).toEqual(["pre-test", "lesson", "night-1", "post-test"]);
    expect(out[0].opening).toBe("Day 1 of 2 begins.");
    expect(out[3].opening).toBe("Day 2 of 2 begins.");
  });

  it("refuses days the scenario cannot hold", () => {
    expect(() => villageScenario({ count: 3, dayMinutes: 1 })).toThrow(/budget/);
    const teach = { version: 2, level: 1, seed: 0, slots: 9, practiceSlots: 6, kinds: 4, condition: "told", students: ["DayAna"], testSeconds: 20, teachSeconds: 10 };
    expect(() => Scenario.parse({ id: "x", description: "", world: "", agents: [{ name: "DayAna", description: "" }], teach, days: { count: 3 }, budget: { seconds: 100, stepsPerAgent: 9 } })).toThrow(/2/);
    expect(() => villageScenario({ count: 1, dayMinutes: 0.5 }, [{ id: "p", question: "Who are you?", answer: "scale", agents: ["Nobody"] }])).toThrow(/Nobody/);
  });
});

describe("the notebook's rewrite and the probe clock", () => {
  it("keeps a rewrite to its bound, first lines first", () => {
    const nb = new Notebook();
    nb.add("old");
    expect(nb.replace(["aaaa", "bbbb", "cccc"], 9)).toEqual(["aaaa", "bbbb"]);
  });

  it("falls due at set times and every so often, within the budget", () => {
    expect(probeTimes({ id: "x", question: "x?xxx", answer: "scale", at: [5, 30], every: 20, afterPhases: [] }, 60_000)).toEqual([5000, 20000, 30000, 40000]);
  });
});
