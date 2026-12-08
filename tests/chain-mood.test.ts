import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Analysis } from "../src/analysis/index.js";
import { analyzeMood } from "../src/analysis/mood.js";
import type { CompletionRequest } from "../src/llm/backend.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import { chainSkill } from "../src/sim/chain.js";
import { colour } from "../src/sim/diffusion.js";
import type { RunEvent } from "../src/sim/log.js";
import { Scenario } from "../src/sim/scenario.js";
import { runInText } from "../src/sim/text-run.js";

const runsDir = () => mkdtempSync(join(tmpdir(), "sim-chain-"));
const events = (dir: string): RunEvent[] => readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
const last = (req: CompletionRequest) => String(req.messages.at(-1)?.content ?? "");

function chainScenario(mode: string) {
  return Scenario.parse({
    id: "chain-test", description: "A rule passed along three links.", world: "A village.",
    agents: ["Ana", "Bob", "Cyd", "Dia"].map((name) => ({ name, description: "" })),
    chain: { links: ["Ana", "Bob", "Cyd", "Dia"], mode, seed: 3, level: 1, slots: 6, kinds: 4, lessonSeconds: 30, testSeconds: 30 },
    budget: { seconds: 300, stepsPerAgent: 400 },
  });
}

describe("a transmission chain, in the text twin", () => {
  const scenario = chainScenario("talk");
  const { skill } = chainSkill(scenario.chain!);
  const said = `the rule is ${skill.rule!.sequence.map(colour).join(", ")} repeated`;

  /** Ana knows the rule and says it; Bob notes what he hears and says it on; Cyd notes it but tells Dia
   *  nothing. In a test, whoever knows or noted the rule lays it; the others lay white. */
  function links(systems: Record<string, string[]>) {
    return new ScriptedBackend("chain", (req) => {
      const me = /You are (\w+),/.exec(req.system)![1];
      (systems[me] ??= []).push(req.system);
      const seen = last(req);
      const knows = req.system.includes("You know the village's rule") || req.system.includes(said);
      if (req.system.includes("TEST, ALONE")) {
        const empty = /empty: (\d+)/.exec(seen);
        if (!empty) return '{"action":"wait","seconds":2}';
        const slot = Number(empty[1]);
        return JSON.stringify({ action: "place_at", block: knows ? skill.pattern[slot - 1] : "white_wool", slot });
      }
      if (req.system.includes("Now teach it to")) return me === "Cyd" || !knows ? '{"action":"wait","seconds":5}' : JSON.stringify({ action: "say", text: said });
      if (!knows && seen.includes(said)) return JSON.stringify({ action: "note", text: said });
      return '{"action":"wait","seconds":3}';
    });
  }

  it("tests each link alone after its lesson and grades the fidelity at every hand-over", async () => {
    const systems: Record<string, string[]> = {};
    const run = await runInText({ scenario, scenarioSha256: "test", backend: links(systems), label: "test", seed: 0, runsDir: runsDir() });
    const ev = events(run.dir);
    expect(ev.filter((e) => e.type === "phase").map((e) => e.name)).toEqual(["test-0", "lesson-1", "test-1", "lesson-2", "test-2", "lesson-3", "test-3"]);
    expect(ev.find((e) => e.type === "phase" && e.name === "lesson-2")!.agents).toEqual(["Bob", "Cyd"]);
    const a: Analysis = JSON.parse(readFileSync(join(run.dir, "analysis.json"), "utf8"));
    const c = a.chain!;
    expect(c.links.map((l) => [l.agent, l.exact])).toEqual([["Ana", true], ["Bob", true], ["Cyd", true], ["Dia", false]]);
    expect(c.links[2].from).toBe("Bob");
    expect(c.drops.map((d) => d.drop > 0)).toEqual([false, false, true]);
    expect(c.summary).toMatchObject({ links: 4, first: 1, exactLinks: 3, chance: 0.25 });
    // Cyd met only Bob: Ana's words never reached Cyd while it waited for its turn.
    expect(ev.some((e) => e.type === "observation" && e.agent === "Cyd" && JSON.stringify(e.observation).includes("Ana:"))).toBe(false);
    // Talk only: no teacher is offered place_at, nobody shows a pad. The judge does not read chains.
    expect(systems.Ana.some((s) => s.includes("Now teach it to") && /place_at/.test(s.split("choose one action").pop()!))).toBe(false);
    expect(ev.some((e) => e.type === "world" && e.chain === "shown")).toBe(false);
    expect(JSON.parse(readFileSync(join(run.dir, "judge.json"), "utf8")).teaching).toBeUndefined();
  });

  it("in show mode the teacher lays the rule on the practice pad, cannot talk, and the learner sees the pad", async () => {
    const s = chainScenario("show");
    const sk = chainSkill(s.chain!).skill;
    const learnerSaw: string[] = [];
    const backend = new ScriptedBackend("show", (req) => {
      const seen = last(req);
      if (req.system.includes("Now teach it to")) {
        expect(req.system).toMatch(/you cannot speak now/);
        const empty = /slot (\d+) empty/.exec(seen);
        return empty ? JSON.stringify({ action: "place_at", block: sk.taughtExample[Number(empty[1]) - 1] ?? "white_wool", slot: Number(empty[1]) }) : '{"action":"wait","seconds":3}';
      }
      if (req.system.includes("LESSON.")) learnerSaw.push(seen);
      return '{"action":"wait","seconds":3}';
    });
    const run = await runInText({ scenario: { ...s, chain: { ...s.chain!, links: ["Ana", "Bob"] } }, scenarioSha256: "test", backend, label: "test", seed: 0, runsDir: runsDir() });
    const shown = events(run.dir).find((e) => e.type === "world" && e.chain === "shown")!;
    expect(shown).toMatchObject({ link: 1, agent: "Ana" });
    expect((shown.pad as string[]).every((b) => b !== "empty")).toBe(true);
    expect(learnerSaw.some((o) => o.includes("the practice pad:") && !o.includes("slot 1 empty"))).toBe(true);
  });

  it("refuses a chain that names a stranger or runs past the budget", () => {
    expect(() => Scenario.parse({ ...chainScenario("talk"), chain: { links: ["Ana", "Zed"], seed: 1, lessonSeconds: 30, testSeconds: 30 } })).toThrow(/Zed is not one of/);
    expect(() => Scenario.parse({ ...chainScenario("talk"), budget: { seconds: 60, stepsPerAgent: 10 } })).toThrow(/shorter than the protocol/);
  });
});

describe("mood as state", () => {
  it("asks every agent its mood every so often, and shows others how it looks", async () => {
    const s = Scenario.parse({
      id: "mood-test", description: "Three villagers in one square.", world: "A square.",
      agents: ["Ana", "Bob", "Cyd"].map((name) => ({ name, description: "" })),
      actions: ["say", "wait"], mood: { every: 10, visible: true },
      budget: { seconds: 40, stepsPerAgent: 100 },
    });
    const seenBy: string[] = [];
    const level: Record<string, number> = { Ana: 5, Bob: 1, Cyd: 3 };
    const backend = new ScriptedBackend("mood", (req) => {
      const me = /You are (\w+),/.exec(req.system)![1];
      const q = last(req);
      if (q.startsWith("A short question")) return JSON.stringify({ answer: level[me], why: "just so" });
      if (me === "Cyd") seenBy.push(q);
      return '{"action":"wait","seconds":4}';
    });
    const run = await runInText({ scenario: s, scenarioSha256: "test", backend, label: "test", seed: 0, runsDir: runsDir() });
    const reports = events(run.dir).filter((e) => e.type === "probe" && e.probe === "mood");
    expect(reports.filter((e) => e.agent === "Ana").length).toBeGreaterThanOrEqual(4); // at 0, 10, 20, 30 s
    expect(seenBy.some((o) => /Ana \(\d+ m, looks full of energy\)/.test(o) && /Bob \(\d+ m, looks exhausted\)/.test(o))).toBe(true);
    expect(seenBy[0]).not.toMatch(/looks/); // nothing was reported before the first step
    const a: Analysis = JSON.parse(readFileSync(join(run.dir, "analysis.json"), "utf8"));
    expect(a.mood!.agents.Ana.mean).toBe(5);
    expect(readFileSync(join(run.dir, "probes.csv"), "utf8")).toMatch(/mood/);
  });

  it("measures contagion against shuffled pairs", () => {
    // A (5) and B together, C (1) and D together; B drifts toward 5 and D toward 1.
    const ev: RunEvent[] = [];
    const series: Record<string, number[]> = { A: [5, 5, 5, 5, 5], B: [3, 4, 4, 5, 5], C: [1, 1, 1, 1, 1], D: [3, 2, 2, 1, 1] };
    const partner: Record<string, string> = { A: "B", B: "A", C: "D", D: "C" };
    for (let k = 0; k < 5; k++) for (const n of Object.keys(series)) {
      ev.push({ t: k * 10_000, type: "probe", agent: n, probe: "mood", answer: series[n][k] });
      ev.push({ t: k * 10_000 + 5000, type: "observation", agent: n, observation: { nearbyPlayers: [{ name: partner[n], distance: 2 }, { name: Object.keys(series).find((x) => x !== n && x !== partner[n])!, distance: 40 }] } });
    }
    const m = analyzeMood(ev)!;
    expect(m.samples).toBe(16);
    expect(m.r!).toBeGreaterThan(0.5);
    expect(m.baseline!.mean).toBeLessThan(m.r!);
    expect(m.baseline!.share).toBeLessThan(0.05);
  });

  it("refuses a probe that takes the mood's id", () => {
    expect(() => Scenario.parse({
      id: "x-mood", description: "", world: "", agents: [{ name: "Ana", description: "" }], mood: {},
      probes: [{ id: "mood", question: "How are you?", answer: "scale", at: [5] }], budget: { seconds: 20, stepsPerAgent: 5 },
    })).toThrow(/mood reports use it/);
  });
});
