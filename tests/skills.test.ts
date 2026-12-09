import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { actionDocs, parseDecision } from "../src/agent/actions.js";
import type { Observation } from "../src/agent/observation.js";
import { Done, SkillLibrary, SkillsConfig, SkillsState } from "../src/agent/skills.js";
import type { CompletionRequest } from "../src/llm/backend.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import { runBranches } from "../src/sim/branch-run.js";
import { diffusionSkill } from "../src/sim/diffusion.js";
import type { LifeFile, LifeState } from "../src/sim/lives.js";
import { RunEvent, RunLog } from "../src/sim/log.js";
import { Scenario } from "../src/sim/scenario.js";
import { SkillGrades, Verdict } from "../src/sim/skill-grades.js";
import { skillFor } from "../src/sim/teach.js";
import { runInText } from "../src/sim/text-run.js";

const obs = (over: Partial<Observation> = {}): Observation => ({
  t: 0, position: { x: 0, y: 64, z: 0 }, health: 20, food: 20, timeOfDay: 1000,
  inventory: {}, nearbyBlocks: {}, nearbyPlayers: [], chat: [], ...over,
});
const ok = (action: Done["action"], message = "done"): Done => ({ action, ok: true, message });
const walk: Done["action"] = { action: "go_to", x: 16, y: 66, z: 0 };
const fell: Done["action"] = { action: "collect", block: "oak_log", count: 2 };
const lib = (over: Partial<SkillsConfig> = {}) => new SkillLibrary(SkillsConfig.parse(over));

describe("the skill library", () => {
  it("saves the last actions only when the world says they all worked and one changed it", () => {
    const k = lib();
    expect(k.save("fell", "get wood", 2, [ok(walk), { action: fell, ok: false, message: "no oak_log within 32 blocks" }]).message).toMatch(/action 2 of those 2 failed/);
    expect(k.save("hello", "greet", 1, [ok({ action: "say", text: "hi" })]).message).toMatch(/none of those actions changed the world/);
    expect(k.save("fell", "get wood", 3, [ok(fell)]).message).toMatch(/you have done only 1/);
    expect(k.save("noted", "write", 1, [ok({ action: "note", text: "x" })]).message).toMatch(/was note; a skill holds only actions in the world/);
    expect(k.skills).toHaveLength(0);
    const r = k.save("fell", "walk to the grove and get two logs", 2, [ok({ action: "say", text: "hi" }), ok(walk, "you reached 16 66 0"), ok(fell, "you collected 2 oak_log")]);
    expect(r).toEqual({ ok: true, message: "saved the skill fell (2 actions: go_to, collect)" });
    expect(k.get("fell")).toMatchObject({ steps: [walk, fell], evidence: ["you reached 16 66 0", "you collected 2 oak_log"], uses: 0 });
  });

  it("lists the skills most relevant to the moment within its budget, and says how many are not shown", () => {
    const k = lib({ promptTokens: 40 });
    k.save("fell", "get wood from the grove", 1, [ok(fell)]);
    k.save("red-row", "lay red wool on the pad", 1, [ok({ action: "place_at", block: "red_wool", slot: 1 })]);
    const text = k.recall(obs({ chat: [{ from: "Ana", text: "the pad needs red_wool", t: 0 }] }))!;
    expect(text).toContain("red-row: lay red wool on the pad (place_at red_wool 1)");
    expect(text).not.toContain("fell:");
    expect(text).toContain("(1 more not shown here)");
    expect(lib().recall(obs())).toBeUndefined();
  });

  it("drops the least successful, oldest first, when full, and replaces a skill saved again under its name", () => {
    const k = lib({ maxSkills: 2 });
    k.save("a", "a", 1, [ok(fell)]);
    k.save("b", "b", 1, [ok(fell)]);
    k.used("a", true);
    k.save("c", "c", 1, [ok(fell)]);
    expect(k.skills.map((x) => x.name)).toEqual(["a", "c"]);
    k.save("a", "a again", 1, [ok(walk), ok(fell)]);
    expect(k.get("a")!.description).toBe("a again");
    expect(new SkillLibrary(k.c, k.state() as SkillsState).state()).toEqual(k.state());
  });

  it("offers save_skill and use_skill only when named", () => {
    expect(actionDocs()).not.toContain("save_skill");
    expect(actionDocs(["say", "save_skill", "use_skill"])).toContain('"action":"use_skill"');
    expect(() => parseDecision('{"action":"save_skill","name":"Fell Trees","description":"x","steps":1}', ["save_skill"])).toThrow(/lowercase words joined by -/);
  });
});

// A grove 16 blocks east of where agents start (src/sim/text-run.ts), and a scripted villager who learns a routine.
const scenario = (over: Record<string, unknown> = {}) => Scenario.parse({
  id: "skills-test", description: "One villager saves a routine and reuses it.", world: "A village by a grove.",
  agents: [{ name: "Ana", description: "" }],
  commons: { kind: "grove", side: 4, spacing: 5, initial: 16, growth: 2, seasons: 1, seasonSeconds: 300 },
  actions: ["say", "go_to", "collect", "wait"], budget: { seconds: 120, stepsPerAgent: 9 },
  mind: { memorySteps: 2, temperature: 0, skills: {} }, ...over,
});
const PLAN = [
  { action: "go_to", x: 16, y: 66, z: 0 }, { action: "collect", block: "oak_log", count: 2 },
  { action: "save_skill", name: "fell-two", description: "walk to the grove and fell two logs", steps: 2 },
  { action: "say", text: "done" }, { action: "save_skill", name: "chat", description: "talk", steps: 1 },
  { action: "go_to", x: 0, y: 66, z: 0 }, { action: "use_skill", name: "fell-two" }, { action: "use_skill", name: "fly" },
  { action: "wait", seconds: 2 },
];
/** Follows PLAN in a first run; in a run where it already has the skill, uses it at once. */
function villager() {
  let n = 0;
  return new ScriptedBackend("villager", (req: CompletionRequest) => {
    if (req.system.includes("fell-two:") && n === 0) { n = PLAN.length - 1; return '{"action":"use_skill","name":"fell-two"}'; }
    return JSON.stringify(PLAN[Math.min(n++, PLAN.length - 1)]);
  });
}
const events = (dir: string) => readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as RunEvent);

describe("a run with a skill library", () => {
  it("saves what the world verified, refuses what it did not, and reuses a skill as the agent's own actions", async () => {
    const runsDir = join(mkdtempSync(join(tmpdir(), "skills-")), "runs");
    const r = await runInText({ scenario: scenario(), scenarioSha256: "x", backend: villager(), label: "t", seed: 0, runsDir });
    const ev = events(r.dir).filter((e) => e.agent === "Ana");
    const results = ev.filter((e) => e.type === "result" && !e.skill).map((e) => [e.step, e.ok, e.message]);
    expect(results[2]).toEqual([3, true, "saved the skill fell-two (2 actions: go_to, collect)"]);
    expect(results[4]).toEqual([5, false, "not saved: none of those actions changed the world (talk, walking and waiting alone are not a skill)"]);
    const steps = ev.filter((e) => e.skill === "fell-two" && (e.type === "action" || e.type === "result"));
    expect(steps.map((e) => [e.type, e.skillStep, e.ok])).toEqual([["action", 1, undefined], ["result", 1, true], ["action", 2, undefined], ["result", 2, true]]);
    const uses = ev.filter((e) => e.type === "skill" && e.kind === "use").map((e) => [e.name, e.ok]);
    expect(uses).toEqual([["fell-two", true], ["fly", false]]);
    expect(r.summaries[0].finalInventory).toEqual({ oak_log: 4 });
    expect(r.summaries[0].actions).toMatchObject({ collect: 2, use_skill: 2, save_skill: 2 });
    expect(JSON.parse(readFileSync(join(r.dir, "judge.json"), "utf8")).agents.Ana.actions).toMatchObject({ collect: 2, use_skill: 2 });
  });

  it("keeps skills with a life: in the next run the agent sees and uses them at once", async () => {
    const d = mkdtempSync(join(tmpdir(), "skills-life-"));
    const s = scenario({ lives: { id: "v" } });
    await runInText({ scenario: s, scenarioSha256: "x", backend: villager(), label: "t", seed: 0, runsDir: join(d, "runs") });
    const r2 = await runInText({ scenario: s, scenarioSha256: "x", backend: villager(), label: "t", seed: 0, runsDir: join(d, "runs") });
    const first = events(r2.dir).find((e) => e.type === "action" && e.agent === "Ana")!;
    expect(first.action).toEqual({ action: "use_skill", name: "fell-two" });
    const life = JSON.parse(readFileSync(join(d, "lives", "v", "Ana", "life.json"), "utf8")) as LifeFile;
    const skills = (JSON.parse(readFileSync(join(d, "lives", "v", "Ana", "states", `${life.head}.json`), "utf8")) as LifeState).mind!.skills as SkillsState;
    expect(skills.skills.map((k) => [k.name, k.uses, k.successes])).toEqual([["fell-two", 2, 2]]);
  });

  it("a branch replays a run with skills exactly", async () => {
    const runsDir = join(mkdtempSync(join(tmpdir(), "skills-branch-")), "runs");
    const parent = await runInText({ scenario: scenario(), scenarioSha256: "x", backend: villager(), label: "t", seed: 0, runsDir, checkpointAtMs: 30_000 });
    const [b] = await runBranches({ parentDir: parent.dir, atSeconds: 30, change: { remove: [], say: [], set: [] }, backend: villager(), runsDir });
    expect(b.divergences).toEqual([]);
    expect(b.checkpointSha256).toBe(parent.checkpointSha256);
  });
});

describe("skills in a task that grades its goal", () => {
  const place = (block: string, slot: number): Done["action"] => ({ action: "place_at", block, slot });
  const pattern = ["red_wool", "blue_wool", "red_wool"];
  /** A log with a diffusion's setup in it, and the grader listening to what follows. */
  const graded = () => {
    const log = new RunLog(mkdtempSync(join(tmpdir(), "skill-grades-")), 0, () => 0);
    log.event({ type: "world", diffusion: "setup", pattern, kinds: 4 });
    const verdicts: Verdict[] = [];
    return { log, verdicts, g: SkillGrades.forRun(log, (v) => verdicts.push(v))! };
  };
  const at = (period: number, ...actions: Done["action"][]): Done[] => actions.map((action) => ({ action, ok: true, message: "done", period }));

  it("keeps a skill only when every slot it laid reads right on the pad the test graded", () => {
    const { log, verdicts, g } = graded();
    log.event({ type: "phase", name: "test", agents: ["Ana", "Bob"], seconds: 30 });
    g.submit("Ana", "good", at(1, place("red_wool", 1), place("blue_wool", 2)));
    g.submit("Ana", "wrong", at(1, place("blue_wool", 3)));
    g.submit("Bob", "overwritten", at(1, place("red_wool", 1)));
    expect(verdicts).toEqual([]);
    log.event({ type: "world", diffusion: "test", agent: "Ana", pad: ["red_wool", "blue_wool", "blue_wool"] });
    log.event({ type: "world", diffusion: "test", agent: "Bob", pad: ["white_wool", "empty", "empty"] });
    expect(verdicts).toEqual([
      { agent: "Ana", name: "good", kept: true, why: "the test backs it up: the 2 slots it laid are right", grade: { test: "test", slots: [1, 2], right: 2, padRight: 2, padSlots: 3 } },
      { agent: "Ana", name: "wrong", kept: false, why: "the test does not back it up: 0 of the 1 slots it laid are right", grade: { test: "test", slots: [3], right: 0, padRight: 2, padSlots: 3 } },
      { agent: "Bob", name: "overwritten", kept: false, why: "when the test graded your pad, slot 1 no longer showed what the skill laid there" },
    ]);
  });

  it("drops a skill whose phase ends with no test for its agent, and grades a late save by its own phase's test", () => {
    const { log, verdicts, g } = graded();
    log.event({ type: "phase", name: "lesson", agents: ["Tea"], seconds: 30 });
    g.submit("Tea", "demo", at(1, place("red_wool", 1)));
    log.event({ type: "phase", name: "test", agents: ["Ana"], seconds: 30 });
    expect(verdicts.map((v) => [v.name, v.kept, v.why])).toEqual([["demo", false, "no test graded the pad it laid on"]]);
    log.event({ type: "world", diffusion: "test", agent: "Ana", pad: pattern });
    log.event({ type: "phase", name: "after", agents: ["Ana"], seconds: 30 });
    g.submit("Ana", "late", at(2, place("red_wool", 1), place("blue_wool", 2), place("red_wool", 3)));
    expect(verdicts.at(-1)).toMatchObject({ name: "late", kept: true });
    g.submit("Ana", "unfinished", at(3, place("red_wool", 1)));
    g.end();
    expect(verdicts.at(-1)).toMatchObject({ name: "unfinished", kept: false, why: "no test graded the pad it laid on" });
  });

  it("refuses at once what no test can grade", () => {
    const { log, g } = graded();
    log.event({ type: "phase", name: "test", agents: ["Ana"], seconds: 30 });
    expect(g.check(at(1, { action: "collect", block: "oak_log", count: 1 }))).toMatch(/none of those actions laid anything on a pad/);
    expect(g.check([...at(0, place("red_wool", 1)), ...at(1, place("red_wool", 2))])).toMatch(/different phases/);
    expect(g.check(at(1, { action: "place_pattern", blocks: ["empty", "blue_wool"] }))).toBeUndefined();
  });

  const names = ["Ana", "Bob"];
  const s = (over: Record<string, unknown> = {}) => Scenario.parse({
    id: "graded-skills", description: "Two villagers lay their pads and save what they laid.", world: "A village.",
    agents: names.map((name) => ({ name, description: "" })),
    diffusion: { holder: "Ana", seed: 3, level: 1, slots: 6, kinds: 4, mingleSeconds: 10, testSeconds: 60 },
    budget: { seconds: 70, stepsPerAgent: 40 }, mind: { memorySteps: 4, temperature: 0, skills: {} }, ...over,
  });
  const { skill } = diffusionSkill(s().diffusion!, names);
  const wrong = (slot: number) => (skill.pattern[slot - 1] === "red_wool" ? "blue_wool" : "red_wool");
  const plans: Record<string, Record<string, unknown>[]> = {
    Ana: [place(skill.pattern[0], 1), place(skill.pattern[1], 2), { action: "save_skill", name: "first-two", description: "the first two slots", steps: 2 },
      { action: "use_skill", name: "first-two" }, place(wrong(3), 3), { action: "save_skill", name: "third", description: "slot three", steps: 1 }],
    Bob: [place(skill.pattern[0], 1), { action: "save_skill", name: "one", description: "slot one", steps: 1 }, place(wrong(1), 1)],
  };
  /** Waits until its test, then follows its plan. */
  const tested = () => {
    const n: Record<string, number> = { Ana: 0, Bob: 0 };
    return new ScriptedBackend("graded", (req: CompletionRequest) => {
      const me = /You are (\w+),/.exec(req.system)![1];
      if (!req.system.includes("TEST, ALONE")) return '{"action":"wait","seconds":3}';
      return JSON.stringify(plans[me][n[me]++] ?? { action: "wait", seconds: 5 });
    });
  };

  it("a branch replays a graded run with skills exactly", async () => {
    const runsDir = join(mkdtempSync(join(tmpdir(), "skills-graded-branch-")), "runs");
    const parent = await runInText({ scenario: s(), scenarioSha256: "x", backend: tested(), label: "t", seed: 0, runsDir, checkpointAtMs: 30_000 });
    const [b] = await runBranches({ parentDir: parent.dir, atSeconds: 30, change: { remove: [], say: [], set: [] }, backend: tested(), runsDir });
    expect(b.divergences).toEqual([]);
    expect(b.checkpointSha256).toBe(parent.checkpointSha256);
  });

  it("in a run: a pad laid right is kept, laid wrong is refused, a pending skill cannot be used, and only kept skills go to the life", async () => {
    const d = mkdtempSync(join(tmpdir(), "skills-graded-"));
    const r = await runInText({ scenario: s({ lives: { id: "g" } }), scenarioSha256: "x", backend: tested(), label: "t", seed: 0, runsDir: join(d, "runs") });
    const ev = events(r.dir);
    const said = (who: string) => ev.filter((e) => e.type === "result" && e.agent === who && !e.skill).map((e) => e.message as string);
    expect(said("Ana")).toContainEqual(expect.stringMatching(/^the skill first-two \(2 actions: place_at, place_at\) waits for your test/));
    expect(ev.find((e) => e.type === "skill" && e.kind === "use")).toMatchObject({ name: "first-two", ok: false, message: "your skill first-two still waits for your test; it can be used once the test backs it up" });
    const verdicts = ev.filter((e) => e.type === "skill" && (e.kind === "verified" || e.kind === "refused")).map((e) => [e.agent, e.name, e.kind, e.why]);
    expect(verdicts).toEqual([
      ["Ana", "first-two", "verified", "the test backs it up: the 2 slots it laid are right"],
      ["Ana", "third", "refused", "the test does not back it up: 0 of the 1 slots it laid are right"],
      ["Bob", "one", "refused", "when the test graded your pad, slot 1 no longer showed what the skill laid there"],
    ]);
    const kept = (who: string) => {
      const life = JSON.parse(readFileSync(join(d, "lives", "g", who, "life.json"), "utf8")) as LifeFile;
      return (JSON.parse(readFileSync(join(d, "lives", "g", who, "states", `${life.head}.json`), "utf8")) as LifeState).mind!.skills as SkillsState;
    };
    expect(kept("Ana").skills.map((k) => [k.name, k.grade])).toEqual([["first-two", { test: "test", slots: [1, 2], right: 2, padRight: 2, padSlots: 6 }]]);
    expect(kept("Ana").pending).toBeUndefined();
    expect(kept("Bob").skills).toEqual([]);
  });

  it("holds a verdict until release: the skill is neither listed nor usable, kept or not, and the agent is told nothing", () => {
    const k = lib();
    const lay = { action: "place_at", block: "red_wool", slot: 1 } as const;
    expect(k.save("good", "slot one", 1, [ok(lay)], () => undefined).ok).toBe(true);
    expect(k.save("bad", "slot one", 1, [ok(lay)], () => undefined).ok).toBe(true);
    k.resolve("good", true, "the pre-test backs it up", undefined, true);
    k.resolve("bad", false, "the pre-test does not back it up", undefined, true);
    expect(k.recall(obs())).toBeUndefined();
    expect([k.get("good"), k.isHeld("good"), k.isHeld("bad"), k.isPending("good")]).toEqual([undefined, true, true, false]);
    expect(k.state().held!.map((h) => [h.skill.name, h.kept])).toEqual([["good", true], ["bad", false]]);
    k.release();
    expect(k.recall(obs())).toMatch(/^Your skill good is kept: the pre-test backs it up\.\nYour skill bad was not kept: the pre-test does not back it up\.\nSkills you have saved/);
    expect([k.skills.map((x) => x.name), k.isHeld("good"), k.state().held]).toEqual([["good"], false, undefined]);
  });
});

describe("skills in teach-skill: no verdict before the post-test", () => {
  const place = (block: string, slot: number): Done["action"] => ({ action: "place_at", block, slot });
  const at = (period: number, ...actions: Done["action"][]): Done[] => actions.map((action) => ({ action, ok: true, message: "done", period }));

  it("holds a pre-test verdict from the agent until its post-test is graded, and tells a post-test verdict at once", () => {
    const log = new RunLog(mkdtempSync(join(tmpdir(), "skill-grades-teach-")), 0, () => 0);
    log.event({ type: "world", teach: "setup", pattern: ["red_wool", "blue_wool"] });
    const verdicts: Verdict[] = [], told: string[] = [];
    const g = SkillGrades.forRun(log, (v) => verdicts.push(v), (a) => told.push(a))!;
    log.event({ type: "phase", name: "pre-test", agents: ["Ana"], seconds: 30 });
    g.submit("Ana", "pre", at(1, place("red_wool", 1)));
    log.event({ type: "world", teach: "test", test: "pre", agent: "Ana", pad: ["red_wool", "empty"] });
    expect(verdicts).toMatchObject([{ name: "pre", kept: true, held: true }]);
    log.event({ type: "phase", name: "lesson", agents: ["Ana"], seconds: 30 });
    log.event({ type: "phase", name: "post-test", agents: ["Ana"], seconds: 30 });
    g.submit("Ana", "post", at(3, place("blue_wool", 2)));
    expect(told).toEqual([]);
    log.event({ type: "world", teach: "test", test: "post", agent: "Ana", pad: ["red_wool", "blue_wool"] });
    expect(verdicts.at(-1)).toMatchObject({ name: "post", kept: true, held: true });
    expect(told).toEqual(["Ana"]);
    log.event({ type: "phase", name: "after", agents: ["Ana"], seconds: 30 });
    g.submit("Ana", "late", at(4, place("red_wool", 1)));
    g.end();
    expect(verdicts.at(-1)).toMatchObject({ name: "late", kept: false });
    expect(verdicts.at(-1)!.held).toBeUndefined();
    expect(told).toEqual(["Ana"]);
  });

  it("in a run: a skill saved in the pre-test is graded at once in the log, but the agent hears of it only after the post-test", async () => {
    const scenario = Scenario.parse({
      id: "teach-held-verdicts", description: "One student saves a skill in the pre-test.", world: "A village of patterns.",
      agents: [{ name: "Ana", description: "" }],
      teach: { version: 2, level: 3, seed: 0, slots: 9, practiceSlots: 6, kinds: 4, condition: "no-teacher", students: ["Ana"], testSeconds: 30, teachSeconds: 5 },
      budget: { seconds: 80, stepsPerAgent: 100 }, mind: { memorySteps: 4, temperature: 0, skills: {} }, lives: { id: "t" },
    });
    const { pattern } = skillFor(scenario.teach!);
    const prompts: { post: boolean; text: string }[] = [];
    const n = { pre: 0, post: 0 };
    const plan = {
      pre: [place(pattern[0], 1), { action: "save_skill", name: "first", description: "slot one", steps: 1 }],
      post: [{ action: "use_skill", name: "first" }],
    };
    const backend = new ScriptedBackend("teach-held", (req: CompletionRequest) => {
      if (!req.system.includes("TEST, ALONE")) return '{"action":"wait","seconds":2}';
      const post = req.system.includes("Nobody can help you now");
      prompts.push({ post, text: [req.system, ...req.messages.map((m) => String(m.content))].join("\n") });
      const which = post ? "post" : "pre";
      return JSON.stringify(plan[which][n[which]++] ?? { action: "wait", seconds: 5 });
    });
    const d = mkdtempSync(join(tmpdir(), "skills-teach-"));
    const r = await runInText({ scenario, scenarioSha256: "x", backend, label: "t", seed: 0, runsDir: join(d, "runs") });
    const ev = events(r.dir);
    const skill = ev.filter((e) => e.type === "skill").map((e) => [e.kind, e.name, e.held, e.ok, e.message]);
    expect(skill).toEqual([
      ["save", "first", undefined, undefined, undefined],
      ["verified", "first", true, undefined, undefined],
      ["use", "first", undefined, false, "your skill first has been tested; you hear whether it is kept after your last test, and until then it cannot be used"],
      ["told", undefined, undefined, undefined, undefined],
    ]);
    expect(prompts.some((p) => p.post)).toBe(true);
    expect(prompts.filter((p) => /Your skill first (is kept|was not kept)|first: slot one/.test(p.text))).toEqual([]);
    const life = JSON.parse(readFileSync(join(d, "lives", "t", "Ana", "life.json"), "utf8")) as LifeFile;
    const state = (JSON.parse(readFileSync(join(d, "lives", "t", "Ana", "states", `${life.head}.json`), "utf8")) as LifeState).mind!.skills as SkillsState;
    expect([state.skills.map((k) => k.name), state.held, state.pending]).toEqual([["first"], undefined, undefined]);
  });
});
