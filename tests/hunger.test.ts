import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { helloPolicy } from "../src/llm/scripted.js";
import { Bank, Economy } from "../src/sim/economy.js";
import { type FoodBars, Hunger, HungerRules, hungerProblems } from "../src/sim/hunger.js";
import { RunLog, type RunEvent } from "../src/sim/log.js";
import { Scenario } from "../src/sim/scenario.js";
import { hungerLines } from "../src/sim/arrivals.js";
import { runInText } from "../src/sim/text-run.js";
import { VirtualClock } from "../src/sim/clock.js";
import { TextWorld } from "../src/world/text/world.js";
import { restoreSimHome, TWO_ZONE, writeTwoStorey } from "./schem-fixture.js";

const events = (dir: string): RunEvent[] => readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));

describe("the food bar while a run lasts", () => {
  /** A world's bars as the text twin keeps them: a level each, food in an inventory, who walks slowly. */
  const setup = () => {
    let t = 0;
    const dir = mkdtempSync(join(tmpdir(), "sim-hunger-"));
    const log = new RunLog(dir, 0, () => t);
    const bars: Record<string, number | undefined> = {}, slow: [string, boolean][] = [], given: [string, Record<string, number>][] = [];
    const world: FoodBars = {
      hold: (n, l) => { bars[n] = l; },
      drain: (n, k) => { bars[n] = Math.max(0, bars[n]! - k); return bars[n]; },
      give: (n, items) => { given.push([n, items]); },
      slow: (n, s) => { slow.push([n, s]); },
    };
    const rules = new HungerRules(Hunger.parse({ drain: 3 }), "canteen", ["Ana", "Bruno"], log, world, { snack: "apple" }, () => t);
    const period = (name: string) => log.event({ type: "institution", kind: "period", name });
    return { dir, log, rules, bars, slow, given, period, at: (ms: number) => { t = ms; } };
  };

  it("drains as each period starts, never below 0, and not at night", () => {
    const { log, rules, bars, period } = setup();
    expect(rules.level("Ana")).toBe(20);
    for (const p of ["class", "project", "lunch", "assembly", "study"]) period(p);
    expect(rules.level("Ana")).toBe(5);
    expect(bars.Ana).toBe(5);
    log.event({ type: "phase", name: "night-1", night: true });
    expect(rules.level("Ana")).toBe(5);
    period("class");
    period("project");
    expect(rules.level("Ana")).toBe(0);
  });

  it("hands the meal as food, once per lunch, in the canteen; the bar rises only by eating", async () => {
    const { rules, given, period } = setup();
    period("class");
    expect(await rules.take("Ana", "canteen")).toMatchObject({ ok: false, message: expect.stringContaining("not lunch now") });
    period("lunch");
    expect(await rules.take("Ana", "library")).toMatchObject({ ok: false, message: expect.stringContaining("go there first") });
    expect(rules.canTake("Ana", undefined)).toBe(false);
    expect(rules.canTake("Ana", "canteen")).toBe(true);
    expect(await rules.take("Ana", "canteen")).toMatchObject({ ok: true, message: "you were handed your meal in the canteen: 2 cooked_beef, in your inventory" });
    expect(given).toEqual([["Ana", { cooked_beef: 2 }]]);
    expect(rules.level("Ana")).toBe(14);
    expect(rules.canTake("Ana", "canteen")).toBe(false);
    expect(await rules.take("Ana", "canteen")).toMatchObject({ ok: false, message: "you already had your meal this lunch" });
    rules.ate("Ana", "cooked_beef", 20);
    expect(rules.level("Ana")).toBe(20);
    period("assembly");
    expect(rules.canTake("Ana", "canteen")).toBe(false);
    period("lunch");
    expect(rules.canTake("Ana", "canteen")).toBe(true);
  });

  it("is hungry at 6 or less: the world is told to slow one down, the line says so, and the minutes are counted", async () => {
    const { dir, rules, slow, period, at } = setup();
    for (const p of ["a", "b", "c", "d"]) period(p);
    expect(rules.level("Bruno")).toBe(8);
    expect(rules.hungry("Bruno")).toBe(false);
    expect(rules.line("Bruno", undefined)).toBe("peckish (food 8/20); you eat at the canteen at lunch.");
    at(60_000);
    period("e");
    expect(rules.hungry("Bruno")).toBe(true);
    expect(slow.at(-1)).toEqual(["Bruno", true]);
    expect(rules.line("Bruno", "canteen")).toBe("You are hungry (food 5/20): you walk slowly. Eat at the canteen at lunch.");
    at(150_000);
    period("lunch");
    await rules.take("Ana", "canteen");
    expect(rules.line("Ana", "canteen", { cooked_beef: 2, stick: 1 })).toBe('You are hungry (food 2/20): you walk slowly. Eat at the canteen at lunch. You hold food (2 cooked_beef): eat it now, {"action":"eat","item":"cooked_beef"}.');
    rules.ate("Ana", "cooked_beef", 10);
    rules.ate("Ana", "cooked_beef", 18);
    expect(slow.filter(([n]) => n === "Ana")).toEqual([["Ana", false], ["Ana", true], ["Ana", false]]);
    expect(rules.line("Ana", "canteen")).toBe("full (food 18/20); you eat at the canteen at lunch. You had your meal this lunch.");
    at(240_000);
    rules.end(dir);
    const out = JSON.parse(readFileSync(join(dir, "hunger.json"), "utf8"));
    expect(out).toMatchObject({ mealPeriods: 1, meals: { Ana: 1, Bruno: 0 }, eaten: { Ana: { cooked_beef: 2 }, Bruno: {} }, hungryMinutes: { Ana: 1.5, Bruno: 3 } });
  });

  it("hands a shop snack's food, to be eaten later", () => {
    const { log, rules, given, period } = setup();
    const bank = new Bank(Economy.parse({ start: 5, shop: [{ item: "snack", price: 1, limit: 3, food: "apple", text: "An apple." }] }), ["Ana", "Bruno"], log);
    for (const p of ["a", "b", "c", "d", "e"]) period(p);
    expect(bank.buy("Ana", "snack").ok).toBe(true);
    expect(given).toEqual([["Ana", { apple: 1 }]]);
    expect(rules.level("Ana")).toBe(5);
    rules.ate("Ana", "apple", 9);
    expect(rules.hungry("Ana")).toBe(false);
  });

  it("needs its meal period in the timetable, held in a room, and food it knows", () => {
    expect(hungerProblems(Hunger.parse({}), { timetable: [{ name: "class", room: "classroom-1" }] })).toEqual(["the meal is served in period lunch, which is not in the timetable"]);
    expect(hungerProblems(Hunger.parse({}), { timetable: [{ name: "lunch" }] })).toEqual(["period lunch has no room to serve the meal in"]);
    expect(hungerProblems(Hunger.parse({}), { timetable: [{ name: "lunch", room: "canteen" }] })).toEqual([]);
    expect(hungerProblems(Hunger.parse({ dish: { cake: 1 } }), { timetable: [{ name: "lunch", room: "canteen" }], shop: [{ item: "snack", food: "candy" }] }))
      .toEqual([expect.stringContaining("the meal's cake is not a food"), expect.stringContaining("shop item snack hands candy")]);
  });
});

describe("eating in the text twin, as Minecraft eats", () => {
  it("eats a held food item by its vanilla value, and refuses what it cannot eat", async () => {
    const clock = new VirtualClock(0, 0), world = new TextWorld(clock, 0), me = world.addBody("Ana", { x: 0, z: 0 });
    clock.enter();
    me.bar = 10;
    me.give("apple", 1);
    me.give("stick", 1);
    expect(await me.execute({ action: "eat", item: "bread" }, 5000)).toMatchObject({ ok: false, message: "you have no bread" });
    expect(await me.execute({ action: "eat", item: "stick" }, 5000)).toMatchObject({ ok: false, message: "stick is not something you can eat" });
    expect(await me.execute({ action: "eat", item: "apple" }, 5000)).toMatchObject({ ok: true, message: "you ate apple; food is now 14/20" });
    expect(me.observe().food).toBe(14);
    expect(me.count("apple")).toBe(0);
    me.bar = 20;
    me.give("apple", 1);
    expect(await me.execute({ action: "eat", item: "apple" }, 5000)).toMatchObject({ ok: false, message: "you are not hungry" });
    clock.leave();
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
    expect(prompts.some((p) => p.includes("Lunch is served in the hall: walk in and you are handed your free meal (2 cooked_beef)"))).toBe(true);
    const lunchObs = ev.find((e) => e.type === "observation" && (e.observation as { hunger?: string }).hunger?.includes("You are hungry"));
    expect((lunchObs?.observation as { food: number }).food).toBe(6);
    expect(ev.filter((e) => e.hunger === "meal").map((e) => e.agent).sort()).toEqual(["Ana", "Bruno"]);
    expect(ev.filter((e) => e.hunger === "ate").map((e) => [e.agent, e.item, e.level])).toEqual(expect.arrayContaining([["Ana", "cooked_beef", 14], ["Ana", "cooked_beef", 20]]));
    const out = JSON.parse(readFileSync(join(r.dir, "hunger.json"), "utf8"));
    expect(out.meals).toEqual({ Ana: 1, Bruno: 1 });
    expect(out.eaten).toEqual({ Ana: { cooked_beef: 2 }, Bruno: { cooked_beef: 2 } });
    expect(out.levels).toEqual({ Ana: 20, Bruno: 20 });
    expect(hungerLines(ev, r.dir)).toEqual(expect.arrayContaining([expect.stringContaining("lunch 2 handed, 4 eaten"), expect.stringMatching(/^Ana +1 meals, ate 2 cooked_beef, 0 snacks/)]));
  });
});
