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
import type { LifeFile, LifeState } from "../src/sim/lives.js";
import type { RunEvent } from "../src/sim/log.js";
import { Scenario } from "../src/sim/scenario.js";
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
