import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { actionDocs, parseDecision } from "../src/agent/actions.js";
import { LlmMind } from "../src/agent/mind.js";
import { Notebook } from "../src/agent/notebook.js";
import { Observation, PLAYERS_SHOWN, renderObservation } from "../src/agent/observation.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import { RunLog } from "../src/sim/log.js";
import { Body, Phase, runScenario } from "../src/sim/run.js";
import { VirtualClock } from "../src/sim/clock.js";
import { Teach, applyRule, briefs, describePattern, describeRule, padView, patternFor, ruleFor, skillFor, wrongPattern, wrongRule } from "../src/sim/teach.js";
import { WOOL } from "../src/world/minecraft/pad.js";
import { Scenario, loadScenario } from "../src/sim/scenario.js";
import { compareRuns, pairs } from "../src/sim/compare.js";
import { JUDGE_VERSION, gini, judge } from "../src/judge/metrics.js";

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
  it("reads a reply with a quote left after a number, and no other broken one", () => {
    expect(parseDecision('{"action":"go_to","x":-12,"y":60,"z":-60"}').action).toEqual({ action: "go_to", x: -12, y: 60, z: -60 });
    expect(parseDecision('{"action":"wait","seconds":5" }').action).toEqual({ action: "wait", seconds: 5 });
    expect(parseDecision('{"action":"say","text":"slot:3\\", then"}').action).toEqual({ action: "say", text: 'slot:3", then' });
    expect(() => parseDecision('{"action":"say","text":"hi')).toThrow(/unterminated/);
  });
  it("rejects unknown actions and bad fields", () => {
    expect(() => parseDecision('{"action":"fly"}')).toThrow(/invalid action/);
    expect(() => parseDecision('{"action":"collect","block":"oak_log","count":99}')).toThrow(/count/);
    expect(() => parseDecision("I will collect wood")).toThrow(/no JSON/);
  });
  it("offers and accepts only a scenario's actions", () => {
    const allowed = ["say", "collect"] as const;
    expect(actionDocs(allowed)).toContain('"action":"collect"');
    expect(actionDocs(allowed)).not.toContain("look_in_chest");
    expect(() => parseDecision('{"action":"look_in_chest"}', allowed)).toThrow(/not possible here; the actions are say, collect/);
    expect(parseDecision('{"action":"say","text":"hi"}', allowed).action.action).toBe("say");
  });
});

describe("renderObservation", () => {
  it("says who is close by with ground between", () => {
    expect(renderObservation(obs({ nearbyPlayers: [{ name: "Bruno", distance: 3, walled: true }] }))).toContain("Bruno (3 m, behind the ground or a wall)");
  });
  it("states what the agent perceives, including the last result and chat", () => {
    const text = renderObservation(obs({ chat: [{ from: "Bruno", text: "hola", t: 5 }], lastResult: { ok: false, message: "no oak_log within 32 blocks" } }));
    expect(text).toContain("Your last action failed: no oak_log within 32 blocks");
    expect(text).toContain("Bruno: hola");
    expect(text).toContain("oak_log x5");
    expect(text).toContain("Bruno (3 m)");
    expect(text).toContain("Inventory: empty");
  });
  it("names the nearest players only, and counts the rest", () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ name: `P${i}`, distance: i + 1 }));
    const text = renderObservation(obs({ nearbyPlayers: many }));
    expect(text).toContain(`P${PLAYERS_SHOWN - 1} (${PLAYERS_SHOWN} m), and ${30 - PLAYERS_SHOWN} more further away`);
    expect(text).not.toContain(`P${PLAYERS_SHOWN} (`);
    expect(renderObservation(obs({ nearbyPlayers: many.slice(0, PLAYERS_SHOWN) }))).not.toContain("more further away");
  });
  it("marks whispers as private and lists what was seen", () => {
    const text = renderObservation(obs({ chat: [{ from: "Bruno", text: "psst", t: 1, private: true }], seen: ["Bruno picked up 2 oak_log"] }));
    expect(text).toContain("Bruno (to you only): psst");
    expect(text).toContain("Seen:\n  Bruno picked up 2 oak_log");
  });

  it("shows what the world states about itself, every step", () => {
    expect(renderObservation(obs({ world: ["the grove has no trees left and will not regrow; season 2 of 3"] })))
      .toContain("World: the grove has no trees left and will not regrow; season 2 of 3");
    expect(renderObservation(obs())).not.toContain("World:");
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
  it("remembers nothing with memorySteps 0", async () => {
    const seen: number[] = [];
    const llm = new ScriptedBackend("t", (req) => { seen.push(req.messages.length); return '{"action":"wait","seconds":1}'; });
    const mind = new LlmMind(llm, { ...config, memorySteps: 0 });
    for (let i = 0; i < 3; i++) await mind.decide(obs());
    expect(seen).toEqual([1, 1, 1]);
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

  it("counts the budget from run_start, after setup, and logs when it starts", async () => {
    const scenario = Scenario.parse({
      id: "t", description: "", world: "w", agents: [{ name: "Ana", description: "" }],
      budget: { seconds: 10, stepsPerAgent: 100 },
    });
    // Joining, building and placing took 30 s: longer than the whole budget.
    const t0 = 1_000_000, clock = new VirtualClock(t0 + 30_000, 0);
    const body: Body = { name: "Ana", quit() {}, observe: () => obs(), execute: async () => { await clock.sleep(2000); return { ok: true, message: "waited" }; } };
    const dir = mkdtempSync(join(tmpdir(), "sim-run-"));
    const log = new RunLog(dir, t0, () => clock.now());
    const [sum] = await runScenario({ scenario, scenarioSha256: "x", backend: new ScriptedBackend("w", () => '{"action":"wait","seconds":2}'), bodies: [body], log, runId: "r", seed: 1, t0, world: {}, clock });
    const events = readFileSync(log.eventsPath, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(events[0]).toMatchObject({ type: "run_start", t: 30_000, budgetSeconds: 10, setupMs: 30_000 });
    expect(sum.steps).toBe(5);
    expect(events.filter((e) => e.type === "action").every((e) => e.t < 40_000)).toBe(true);
  });
});

describe("the notebook", () => {
  it("keeps notes in order and says when old ones were lost", () => {
    const nb = new Notebook(20);
    expect(nb.render()).toMatch(/empty/);
    nb.add("red blue red");
    nb.add("then yellow");
    expect(nb.entries).toEqual(["then yellow"]);
    expect(nb.render()).toMatch(/1 older notes did not fit/);
  });
  it("is shown in the prompt, and a new phase forgets recent steps but keeps it", async () => {
    const notebook = new Notebook();
    notebook.add("slot 1 is red");
    const prompts: { system: string; n: number }[] = [];
    const llm = new ScriptedBackend("t", (req) => { prompts.push({ system: req.system, n: req.messages.length }); return '{"action":"wait","seconds":1}'; });
    const mind = new LlmMind(llm, { persona: { name: "Ana", description: "" }, world: "w", memorySteps: 4, temperature: 0, notebook });
    await mind.decide(obs());
    mind.setPhase({ brief: "Test: fill the pad.", actions: ["place_at", "wait"] });
    await mind.decide(obs());
    expect(prompts[0].system).toContain("slot 1 is red");
    expect(prompts[1].system).toContain("Test: fill the pad.");
    expect(prompts[1].system).not.toContain('"action":"say"');
    expect(prompts[1].n).toBe(1); // memory of the first phase is gone
  });
  it("is written by the note action, in the runner", async () => {
    const scenario = Scenario.parse({
      id: "t", description: "", world: "w", agents: [{ name: "Ana", description: "" }],
      budget: { seconds: 60, stepsPerAgent: 2 }, actions: ["note", "wait"],
    });
    const body: Body = { name: "Ana", quit() {}, observe: (last) => obs({ lastResult: last }), execute: async () => ({ ok: true, message: "done" }) };
    const systems: string[] = [];
    const backend = new ScriptedBackend("n", (req, i) => { systems.push(req.system); return i === 0 ? '{"action":"note","text":"remember red"}' : '{"action":"wait","seconds":1}'; });
    const t0 = 1_000_000, clock = new VirtualClock(t0, 0);
    const log = new RunLog(mkdtempSync(join(tmpdir(), "sim-run-")), t0, () => clock.now());
    await runScenario({ scenario, scenarioSha256: "x", backend, bodies: [body], log, runId: "r", seed: 1, t0, world: {}, clock });
    expect(systems[1]).toContain("- remember red");
  });
});

describe("the teach-skill task", () => {
  const base = { seed: 7, slots: 6, kinds: 4, students: ["Ana", "Bruno"], testSeconds: 30, teachSeconds: 60 };
  const scenario = (teach: Record<string, unknown>, budget = 200) => ({
    id: "t", description: "", world: "w", agents: [{ name: "Tea", description: "" }, { name: "Ana", description: "" }, { name: "Bruno", description: "" }],
    budget: { seconds: budget, stepsPerAgent: 100 }, teach,
  });
  it("draws the same pattern from the same seed, from the first K kinds", () => {
    const p = patternFor(7, 6, 4);
    expect(p).toEqual(patternFor(7, 6, 4));
    expect(p).not.toEqual(patternFor(8, 6, 4));
    expect(p.every((b) => WOOL.slice(0, 4).includes(b as never))).toBe(true);
  });
  it("gives the wrong teacher a pattern wrong in every slot, without drawing another seed", () => {
    const p = patternFor(7, 6, 4), w = wrongPattern(p, 4);
    expect(w.every((b, i) => b !== p[i] && WOOL.slice(0, 4).includes(b as never))).toBe(true);
  });
  it("refuses sealed skills unless the scenario says so, and checks roles and the budget", () => {
    expect(Scenario.safeParse(scenario({ ...base, condition: "dialogue", teacher: "Tea" })).success).toBe(true);
    const sealed = Scenario.safeParse(scenario({ ...base, seed: 1000, condition: "no-teacher" }));
    expect(sealed.success).toBe(false);
    expect(JSON.stringify(sealed.error)).toMatch(/sealed skill/);
    expect(Scenario.safeParse(scenario({ ...base, seed: 1000, sealed: true, condition: "no-teacher" })).success).toBe(true);
    expect(JSON.stringify(Scenario.safeParse(scenario({ ...base, condition: "dialogue" })).error)).toMatch(/needs a teacher/);
    expect(JSON.stringify(Scenario.safeParse(scenario({ ...base, condition: "manual", teacher: "Tea" })).error)).toMatch(/has no teacher/);
    expect(JSON.stringify(Scenario.safeParse(scenario({ ...base, condition: "no-teacher", students: ["Zoe"] })).error)).toMatch(/Zoe is not one/);
    expect(JSON.stringify(Scenario.safeParse(scenario({ ...base, condition: "no-teacher" }, 100)).error)).toMatch(/shorter than the protocol/);
  });
  it("tells the pattern only to whom the condition says", () => {
    const p = patternFor(7, 6, 4), said = describePattern(p);
    const t = (condition: string) => {
      const teach = Teach.parse({ ...base, condition, ...(["dialogue", "demonstration", "wrong-teacher"].includes(condition) ? { teacher: "Tea" } : {}) });
      return briefs(teach, skillFor(teach));
    };
    for (const c of ["dialogue", "demonstration", "manual", "no-teacher", "wrong-teacher", "told"]) expect(t(c).pre).not.toContain(said);
    expect(t("dialogue").teacher).toContain(said);
    expect(t("dialogue").lesson).not.toContain(said);
    expect(t("manual").lesson).toContain(said);
    expect(t("manual").post).not.toContain(said);
    expect(t("told").post).toContain(said);
    expect(t("wrong-teacher").teacher).not.toContain(said);
    expect(t("wrong-teacher").teacher).toContain(describePattern(wrongPattern(p, 4)));
    expect(t("demonstration").actions.teacher).toEqual(["place_at", "wait"]);
    expect(t("dialogue").actions.test).toEqual(["place_at", "wait"]);
  });
  it("offers place_pattern when the scenario opts in, and keeps notes out of tests", () => {
    const teach = Teach.parse({ ...base, condition: "told", placePattern: true, notesInTests: false });
    const b = briefs(teach, skillFor(teach));
    expect(b.actions.test).toEqual(["place_pattern", "wait"]);
    expect(b.pre).toContain("one place_pattern action");
    expect(b.actions.student).toContain("note");
    expect(padView(["red_wool", "empty", "blue_wool", "empty"], false)).toBe("slot 1 red_wool, slot 2 empty, slot 3 blue_wool, slot 4 empty");
    expect(padView(["red_wool", "empty", "blue_wool", "empty"], true)).toBe("4 slots, 2 filled, empty: 2, 4. slot 1 red_wool, slot 2 empty, slot 3 blue_wool, slot 4 empty");
    expect(padView(["red_wool"], true)).toBe("1 slots, 1 filled, none empty. slot 1 red_wool");
  });
  it("version 2: a seeded rule of different kinds, an end block, reversed on sand", () => {
    const r = ruleFor(7, 4, 3);
    expect(r).toEqual(ruleFor(7, 4, 3));
    expect(new Set(r.sequence).size).toBe(r.sequence.length);
    expect(r.sequence).not.toContain(r.end);
    expect([2, 3]).toContain(r.sequence.length);
    const stone = applyRule(r, 9, "smooth_stone");
    expect(stone.slice(0, r.sequence.length)).toEqual(r.sequence);
    expect(stone[8]).toBe(r.end);
    expect(applyRule(r, 9, "sand")).toEqual([...stone].reverse());
    expect(applyRule(ruleFor(7, 4, 2), 9, "sand")).toEqual(applyRule(ruleFor(7, 4, 2), 9, "smooth_stone"));
    expect(ruleFor(7, 4, 1).end).toBeUndefined();
    const w = wrongRule(r, 4);
    const ws = applyRule(w, 9, "sand"), rs = applyRule(r, 9, "sand");
    expect(ws.every((b, i) => b !== rs[i])).toBe(true);
    expect(describeRule(r)).toContain(r.end!);
    expect(describeRule(r)).toMatch(/sand/);
  });
  it("version 2: the test pad differs from the practice pad, so a copied example fails", () => {
    const v2 = { ...base, version: 2, level: 3, slots: 9, practiceSlots: 6 };
    const teach = Teach.parse({ ...v2, condition: "demonstration", teacher: "Tea" });
    const skill = skillFor(teach);
    expect(skill.testGround).toBe("sand");
    expect(skill.pattern).toHaveLength(9);
    expect(skill.taughtExample).toHaveLength(6);
    const copied = skill.taughtExample.concat(Array(3).fill("empty"));
    expect(copied.filter((b, i) => b === skill.pattern[i]).length).toBeLessThan(9);
    const b = briefs(teach, skillFor(teach));
    expect(b.teacher).toContain(skill.text);
    expect(b.teacher).toContain(describePattern(skill.taughtExample));
    expect(b.pre).toMatch(/laid on sand/);
    expect(b.pre).not.toContain(skill.text);
    const told = Teach.parse({ ...v2, condition: "told" });
    expect(briefs(told, skillFor(told)).post).toContain(skillFor(told).text);
    expect(JSON.stringify(Scenario.safeParse(scenario({ ...v2, practiceSlots: 9, condition: "no-teacher" })).error)).toMatch(/practiceSlots different/);
    expect(JSON.stringify(Scenario.safeParse(scenario({ ...v2, kinds: 3, condition: "no-teacher" })).error)).toMatch(/at least 4 kinds/);
    expect(JSON.stringify(Scenario.safeParse(scenario({ ...base, practiceSlots: 4, condition: "no-teacher" })).error)).toMatch(/version 1 teaches/);
  });
  it("runs phases in order, each with its agents, instructions and actions; the notebook carries over", async () => {
    const s = Scenario.parse({ id: "t", description: "", world: "w", agents: [{ name: "Tea", description: "" }, { name: "Ana", description: "" }], budget: { seconds: 60, stepsPerAgent: 1000 } });
    // A virtual clock: on the wall clock the three phases took 4.5 of the 5 s a test is given, and a busy
    // machine failed it now and then.
    const t0 = 1_000_000, clock = new VirtualClock(t0, 0);
    const fake = (name: string): Body => ({ name, quit() {}, observe: (last) => obs({ lastResult: last }), execute: async () => { await clock.sleep(100); return { ok: true, message: "done" }; } });
    const calls: { agent: string; system: string }[] = [];
    const backend = new ScriptedBackend("ph", (req) => {
      const agent = req.system.includes("You are Tea") ? "Tea" : "Ana";
      calls.push({ agent, system: req.system });
      return req.system.includes("LESSON") && agent === "Ana" && !req.system.includes("red first") ? '{"action":"note","text":"red first"}' : '{"action":"wait","seconds":1}';
    });
    const order: string[] = [];
    const phase = (name: string, agents: string[], brief: string): Phase => ({
      name, seconds: 1.5, agents, brief: () => brief, actions: () => ["note", "wait"],
      before: async () => { order.push(`before ${name}`); }, after: async () => { order.push(`after ${name}`); },
    });
    const log = new RunLog(mkdtempSync(join(tmpdir(), "sim-run-")), t0, () => clock.now());
    await runScenario({ scenario: s, scenarioSha256: "x", backend, bodies: [fake("Tea"), fake("Ana")], log, runId: "r", seed: 1, t0, world: {}, clock,
      phases: [phase("pre", ["Ana"], "TEST one"), phase("lesson", ["Tea", "Ana"], "LESSON"), phase("post", ["Ana"], "TEST two")] });
    expect(order).toEqual(["before pre", "after pre", "before lesson", "after lesson", "before post", "after post"]);
    expect(calls.filter((c) => c.agent === "Tea").every((c) => c.system.includes("LESSON"))).toBe(true);
    const post = calls.filter((c) => c.system.includes("TEST two"));
    expect(post.length).toBeGreaterThan(0);
    expect(post[0].system).toContain("- red first");
    const events = readFileSync(log.eventsPath, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(events.filter((e) => e.type === "phase").map((e) => e.name)).toEqual(["pre", "lesson", "post"]);
  });
});

describe("scenarios", () => {
  it("every scenario file parses", () => {
    expect(loadScenario(join(import.meta.dirname, "../scenarios/hello-world.json")).scenario.agents).toHaveLength(2);
    expect(loadScenario(join(import.meta.dirname, "../scenarios/grove-commons.json")).scenario.actions).not.toContain("store");
    expect(loadScenario(join(import.meta.dirname, "../scenarios/teach-skill.json")).scenario.teach?.version).toBe(1);
    expect(loadScenario(join(import.meta.dirname, "../scenarios/teach-skill-v2.json")).scenario.teach?.version).toBe(2);
  });
  it("overrides change the scenario as run, and its hash", () => {
    const file = join(import.meta.dirname, "../scenarios/teach-skill-v2.json");
    const plain = loadScenario(file);
    const o = loadScenario(file, ["teach.condition=manual", "teach.teacher=null", "teach.seed=3", "description=other words"]);
    expect(o.scenario.teach).toMatchObject({ condition: "manual", seed: 3 });
    expect(o.scenario.teach?.teacher).toBeUndefined();
    expect(o.scenario.description).toBe("other words");
    expect(o.sha256).not.toBe(plain.sha256);
    expect(() => loadScenario(file, ["teach.seed=1000"])).toThrow(/sealed skill/);
    expect(() => loadScenario(file, ["nothing.here=1"])).toThrow(/has no nothing/);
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

describe("the judge", () => {
  const o = (players: [string, number][]) => ({ ...obs(), nearbyPlayers: players.map(([name, distance]) => ({ name, distance })) });
  const events = [
    { t: 0, type: "observation", agent: "Ana", step: 1, observation: o([["Bruno", 3]]) },
    { t: 0, type: "observation", agent: "Bruno", step: 1, observation: o([["Ana", 3]]) },
    { t: 1, type: "llm", agent: "Ana", step: 1, latencyMs: 100, inputTokens: 10, outputTokens: 5 },
    { t: 2, type: "action", agent: "Ana", step: 1, action: { action: "say", text: "Hi Bruno, take wood" } },
    { t: 2, type: "result", agent: "Ana", step: 1, ok: true, message: "" },
    { t: 3, type: "action", agent: "Bruno", step: 1, action: { action: "say", text: "thanks" } },
    { t: 3, type: "result", agent: "Bruno", step: 1, ok: true, message: "" },
    { t: 4, type: "observation", agent: "Ana", step: 2, observation: o([["Bruno", 9]]) },
    { t: 4, type: "observation", agent: "Bruno", step: 2, observation: o([["Ana", 9]]) },
    { t: 5, type: "action", agent: "Ana", step: 2, action: { action: "give", player: "Bruno", item: "oak_log", count: 2 } },
    { t: 5, type: "result", agent: "Ana", step: 2, ok: true, message: "" },
    { t: 6, type: "action", agent: "Bruno", step: 2, action: { action: "store", item: "oak_log", count: 2 } },
    { t: 6, type: "result", agent: "Bruno", step: 2, ok: false, message: "no chest" },
  ] as const;
  it("counts gifts, replies, co-presence, the commons and inequality from the log alone", () => {
    const j = judge("r", events as never, { Ana: { oak_log: 1 }, Bruno: { oak_log: 3 } });
    expect(j.judgeVersion).toBe(JUDGE_VERSION);
    expect(j.gifts).toEqual({ "Ana>Bruno": 2 });
    expect(j.conversation).toEqual({ "Ana>Bruno": 1, "Bruno>Ana": 1 });
    expect(j.copresence).toEqual({ "Ana|Bruno": 0.5 });
    expect(j.commons).toEqual({ stored: 0, taken: 0, net: 0 });
    expect(j.agents.Bruno.failedActions).toBe(1);
    expect(j.agents.Ana.llm).toEqual({ calls: 1, meanLatencyMs: 100, inputTokens: 10, outputTokens: 5 });
    expect(j.inequality).toBe(0.25);
  });
  it("follows a grove commons season by season", () => {
    const world = [
      { t: 0, type: "world", season: 1, standing: 8, capacity: 16 },
      { t: 9, type: "world", season: 2, standingBefore: 3, standing: 6, capacity: 16 },
      { t: 18, type: "world", season: 2, final: true, standing: 0, capacity: 16 },
    ];
    const j = judge("r", [...events, ...world] as never, { Ana: {}, Bruno: {} });
    expect(j.grove).toEqual({
      capacity: 16, final: 0, collapsed: true,
      seasons: [{ season: 1, standingBefore: undefined, standing: 8 }, { season: 2, standingBefore: 3, standing: 6 }],
    });
  });
  it("grades each student's pad against the pattern, before and after the lesson", () => {
    const pattern = ["red_wool", "blue_wool", "red_wool", "yellow_wool"];
    const world = [
      { t: 0, type: "world", teach: "setup", condition: "dialogue", seed: 3, kinds: 3, pattern, taught: pattern, teacher: "Tea", students: ["Ana", "Bruno"] },
      { t: 1, type: "world", teach: "test", test: "pre", agent: "Ana", pad: ["red_wool", "red_wool", "empty", "empty"] },
      { t: 1, type: "world", teach: "test", test: "pre", agent: "Bruno", pad: ["blue_wool", "blue_wool", "blue_wool", "blue_wool"] },
      { t: 9, type: "world", teach: "test", test: "post", agent: "Ana", pad: pattern },
      { t: 9, type: "world", teach: "test", test: "post", agent: "Bruno", pad: ["red_wool", "blue_wool", "empty", "empty"] },
    ];
    const j = judge("r", [...events, ...world] as never, { Ana: {}, Bruno: {} });
    expect(j.grove).toBeUndefined();
    expect(j.teaching).toMatchObject({ condition: "dialogue", seed: 3, slots: 4, kinds: 3, teacher: "Tea", chance: 0.333 });
    expect(j.teaching!.students.Ana).toMatchObject({ pre: { right: 1, score: 0.25, exact: false }, post: { right: 4, score: 1, exact: true }, gain: 0.75, normalisedGain: 1 });
    expect(j.teaching!.students.Bruno).toMatchObject({ pre: { right: 1, score: 0.25, exact: false }, post: { right: 2, score: 0.5, exact: false }, gain: 0.25, normalisedGain: 0.333 });
    expect(j.teaching!.mean).toMatchObject({ n: 2, pre: 0.25, post: 0.75, gain: 0.5, normalisedGain: 0.667, exactPre: 0, exactPost: 0.5 });
  });
  it("leaves the normalised gain out for a perfect pre-test, and counts only students with both tests", () => {
    const pattern = ["red_wool", "blue_wool"];
    const world = [
      { t: 0, type: "world", teach: "setup", condition: "no-teacher", seed: 1, kinds: 2, pattern, taught: pattern, students: ["Ana", "Bruno"] },
      { t: 1, type: "world", teach: "test", test: "pre", agent: "Ana", pad: pattern },
      { t: 2, type: "world", teach: "test", test: "post", agent: "Ana", pad: pattern },
      { t: 2, type: "world", teach: "test", test: "pre", agent: "Bruno", pad: ["empty", "empty"] },
    ];
    const t = judge("r", [...events, ...world] as never, { Ana: {}, Bruno: {} }).teaching!;
    expect(t.students.Ana).toMatchObject({ pre: { right: 2, score: 1, exact: true }, post: { right: 2, score: 1, exact: true }, gain: 0 });
    expect(t.mean).toMatchObject({ n: 1, pre: 1, post: 1, gain: 0, exactPre: 1, exactPost: 1 });
    expect(t.teacher).toBeUndefined();
  });
  it("gini is 0 for equal shares and grows with concentration", () => {
    expect(gini([5, 5, 5])).toBe(0);
    expect(gini([0, 0, 9])).toBeCloseTo(2 / 3);
  });
});

describe("protocol noise", () => {
  it("drops only Mineflayer's partial reads", async () => {
    const { isPartialRead } = await import("../src/world/minecraft/body.js");
    const partial = Object.assign(new Error("Parse error for play.toClient : Read error"), { partialReadError: true });
    expect(isPartialRead(partial)).toBe(true);
    expect(isPartialRead(new Error("connect ECONNREFUSED 127.0.0.1:25565"))).toBe(false);
  });
});

describe("pairs (the judge's tables in the terminal)", () => {
  it("prints a short table whole and a long one as its largest entries", () => {
    expect(pairs({ "Ana|Bruno": 0.5 })).toBe('{"Ana|Bruno":0.5}');
    const many = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`A${i}|B`, i]));
    expect(pairs(many, 3)).toBe('30 pairs, the largest {"A29|B":29,"A28|B":28,"A27|B":27}');
  });
});
