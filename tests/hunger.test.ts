import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { helloPolicy } from "../src/llm/scripted.js";
import { Bank, Economy } from "../src/sim/economy.js";
import { Hunger, HungerRules, hungerProblems } from "../src/sim/hunger.js";
import { RunLog, type RunEvent } from "../src/sim/log.js";
import { Scenario } from "../src/sim/scenario.js";
import { runInText } from "../src/sim/text-run.js";
import { restoreSimHome, TWO_ZONE, writeTwoStorey } from "./schem-fixture.js";

const events = (dir: string): RunEvent[] => readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));

describe("the food bar while a run lasts", () => {
  const setup = () => {
    let t = 0;
    const dir = mkdtempSync(join(tmpdir(), "sim-hunger-"));
    const log = new RunLog(dir, 0, () => t);
    const fed: [string, number | undefined, boolean][] = [];
    const rules = new HungerRules(Hunger.parse({ drain: 3 }), "canteen", ["Ana", "Bruno"], log, (n, l, h) => fed.push([n, l, h]), { snack: 4 }, () => t);
    const period = (name: string) => log.event({ type: "institution", kind: "period", name });
    return { dir, log, rules, fed, period, at: (ms: number) => { t = ms; } };
  };

  it("drains as each period starts, never below 0, and not at night", () => {
    const { log, rules, period } = setup();
    expect(rules.level("Ana")).toBe(20);
    for (const p of ["class", "project", "lunch", "assembly", "study"]) period(p);
    expect(rules.level("Ana")).toBe(5);
    log.event({ type: "phase", name: "night-1", night: true });
    expect(rules.level("Ana")).toBe(5);
    period("class");
    period("project");
    expect(rules.level("Ana")).toBe(0);
  });

  it("serves one meal per lunch, in the canteen, and fills the bar", () => {
    const { rules, period } = setup();
    period("class");
    expect(rules.eat("Ana", "canteen")).toMatchObject({ ok: false, message: expect.stringContaining("not lunch now") });
    period("lunch");
    expect(rules.eat("Ana", "library")).toMatchObject({ ok: false, message: expect.stringContaining("go there first") });
    expect(rules.eat("Ana", undefined).ok).toBe(false);
    expect(rules.canEat("Ana", "canteen")).toBe(true);
    expect(rules.eat("Ana", "canteen")).toMatchObject({ ok: true });
    expect(rules.level("Ana")).toBe(20);
    expect(rules.canEat("Ana", "canteen")).toBe(false);
    expect(rules.eat("Ana", "canteen")).toMatchObject({ ok: false, message: "you already had your meal this lunch" });
    period("assembly");
    expect(rules.eat("Ana", "canteen").ok).toBe(false);
    period("lunch");
    expect(rules.eat("Ana", "canteen").ok).toBe(true);
  });

  it("is hungry at 6 or less: the world is told to slow one down, the line says so, and the minutes are counted", () => {
    const { dir, rules, fed, period, at } = setup();
    for (const p of ["a", "b", "c", "d"]) period(p);
    expect(rules.level("Bruno")).toBe(8);
    expect(rules.hungry("Bruno")).toBe(false);
    expect(rules.line("Bruno", undefined)).toBe("peckish (food 8/20); you eat at the canteen at lunch.");
    at(60_000);
    period("e");
    expect(rules.hungry("Bruno")).toBe(true);
    expect(fed.at(-1)).toEqual(["Bruno", 5, true]);
    expect(rules.line("Bruno", "canteen")).toBe("You are hungry (food 5/20): you walk slowly. Eat at the canteen at lunch.");
    at(150_000);
    period("lunch");
    expect(rules.line("Ana", "canteen")).toContain('Your meal is ready here: {"action":"eat","item":"meal"}.');
    rules.eat("Ana", "canteen");
    expect(fed.at(-1)).toEqual(["Ana", 20, false]);
    expect(rules.line("Ana", "canteen")).toBe("full (food 20/20); you eat at the canteen at lunch. You had your meal this lunch.");
    at(240_000);
    rules.end(dir);
    expect(fed.slice(-2)).toEqual([["Ana", undefined, false], ["Bruno", undefined, false]]);
    const out = JSON.parse(readFileSync(join(dir, "hunger.json"), "utf8"));
    expect(out).toMatchObject({ mealPeriods: 1, meals: { Ana: 1, Bruno: 0 }, hungryMinutes: { Ana: 1.5, Bruno: 3 } });
  });

  it("tops the bar up with a snack bought from the shop", () => {
    const { log, rules, period } = setup();
    const bank = new Bank(Economy.parse({ start: 5, shop: [{ item: "snack", price: 1, limit: 3, food: 4, text: "You ate a snack." }] }), ["Ana", "Bruno"], log);
    for (const p of ["a", "b", "c", "d", "e"]) period(p);
    expect(bank.buy("Ana", "snack").ok).toBe(true);
    expect(rules.level("Ana")).toBe(9);
    expect(rules.hungry("Ana")).toBe(false);
  });

  it("needs its meal period in the timetable, held in a room", () => {
    expect(hungerProblems(Hunger.parse({}), { timetable: [{ name: "class", room: "classroom-1" }] })).toEqual(["the meal is served in period lunch, which is not in the timetable"]);
    expect(hungerProblems(Hunger.parse({}), { timetable: [{ name: "lunch" }] })).toEqual(["period lunch has no room to serve the meal in"]);
    expect(hungerProblems(Hunger.parse({}), { timetable: [{ name: "lunch", room: "canteen" }] })).toEqual([]);
  });
});

describe("hunger in the text twin", () => {
  const prev = process.env.SIM_HOME;
  let names: string;
  beforeAll(() => { ({ names } = writeTwoStorey()); });
  afterAll(() => restoreSimHome(prev));

  const scenario = () => Scenario.parse({
    id: "hunger", description: "", world: "A house.",
    agents: ["Ana", "Bruno"].map((name) => ({ name, description: "" })),
    actions: ["say", "go_to", "wait"],
    zones: [TWO_ZONE],
    buildings: { list: [{ zone: "campus", schematic: "two.schem", names }] },
    hunger: { drain: 7, meal: "lunch" },
    institution: {
      roles: { default: "student" },
      timetable: [
        { name: "class", seconds: 20, room: "classroom-1", brief: { "*": "Go to classroom-1 and listen." } },
        { name: "lunch", seconds: 30, room: "hall", brief: { "*": "Go to the hall for lunch." } },
      ],
    },
    budget: { seconds: 50, stepsPerAgent: 200 },
  });

  it("offers eat, tells the meal in the lunch brief, and feeds who eats in the room", async () => {
    const backend = helloPolicy(), complete = backend.complete.bind(backend), prompts: string[] = [];
    backend.complete = async (req) => { prompts.push(req.system); return complete(req); };
    const r = await runInText({ scenario: scenario(), scenarioSha256: "test", backend, label: "test", seed: 0, runsDir: mkdtempSync(join(tmpdir(), "sim-hunger-")) });
    const ev = events(r.dir);
    expect(prompts.every((p) => p.includes('{"action":"eat"'))).toBe(true);
    expect(prompts.some((p) => p.includes("Lunch is served in the hall: once there, eat your free meal"))).toBe(true);
    const lunchObs = ev.find((e) => e.type === "observation" && (e.observation as { hunger?: string }).hunger?.includes("You are hungry"));
    expect((lunchObs?.observation as { food: number }).food).toBe(6);
    expect(ev.filter((e) => e.hunger === "meal").map((e) => e.agent).sort()).toEqual(["Ana", "Bruno"]);
    const out = JSON.parse(readFileSync(join(r.dir, "hunger.json"), "utf8"));
    expect(out.meals).toEqual({ Ana: 1, Bruno: 1 });
    expect(out.levels).toEqual({ Ana: 20, Bruno: 20 });
  });
});
