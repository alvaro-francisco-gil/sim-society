import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { actionDocs, withActions } from "../src/agent/actions.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import { Bank, Economy, economyFromEvents } from "../src/sim/economy.js";
import { RunLog, type RunEvent } from "../src/sim/log.js";
import { Scenario } from "../src/sim/scenario.js";
import { skillFor } from "../src/sim/teach.js";
import { runRow } from "../src/sim/runs.js";
import { runInText } from "../src/sim/text-run.js";
import { viewData } from "../src/sim/view.js";

const tmp = () => mkdtempSync(join(tmpdir(), "sim-economy-"));
const events = (dir: string): RunEvent[] => readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
const PATTERN = ["red_wool", "blue_wool", "red_wool", "blue_wool"];

function bank(e: unknown, agents = ["Tomas", "Ana", "Bruno"]) {
  const log = new RunLog(tmp(), 0, () => 0);
  return { b: new Bank(Economy.parse(e), agents, log), log };
}

describe("the economy's rules", () => {
  it("pays a wage per phase and per minute, only to the agents and phases named", () => {
    const { b, log } = bank({ earn: [{ kind: "wage", amount: 2, phases: ["lesson"] }, { kind: "wage", agents: ["Tomas"], perMinute: 4 }] });
    log.event({ type: "phase", name: "lesson", agents: ["Tomas", "Ana"], seconds: 90 });
    log.event({ type: "phase", name: "post-test", agents: ["Ana", "Bruno"], seconds: 30 });
    expect(b.all()).toEqual({ Tomas: 2 + 6, Ana: 2, Bruno: 0 });
    expect(b.view("Tomas")).toMatch(/^You have 8 coins\. You earned 2 coins for taking part in lesson\. You earned 6 coins/);
    expect(b.view("Tomas")).toBe("You have 8 coins."); // news is told once
  });

  it("pays for a test from the pad the world read, above chance if asked, and the teacher for each slot gained", () => {
    const { b, log } = bank({ earn: [
      { kind: "test", tests: ["post"], perSlot: 1, aboveChance: true, exact: 5 },
      { kind: "gain", perSlot: 2 },
    ] });
    log.event({ type: "world", teach: "setup", pattern: PATTERN, kinds: 2, teacher: "Tomas", students: ["Ana", "Bruno"] });
    log.event({ type: "world", teach: "test", test: "pre", agent: "Ana", pad: ["blue_wool", "blue_wool", "empty", "empty"] }); // 1 right
    log.event({ type: "world", teach: "test", test: "pre", agent: "Bruno", pad: PATTERN }); // 4 right
    log.event({ type: "world", teach: "test", test: "post", agent: "Ana", pad: PATTERN }); // 4 right: 2 above chance, exact, gained 3
    log.event({ type: "world", teach: "test", test: "post", agent: "Bruno", pad: ["blue_wool", "blue_wool", "red_wool", "blue_wool"] }); // 3 right: 1 above, lost 1
    expect(b.all()).toEqual({ Tomas: 3 * 2, Ana: 2 + 5, Bruno: 1 });
  });

  it("pays between agents within the radius and never beyond a balance", () => {
    const { b, log } = bank({ start: { Ana: 5 }, pay: { radius: 4 } });
    expect(b.pay("Ana", "Bruno", 3, [{ name: "Bruno", distance: 9 }]).message).toMatch(/not close enough/);
    expect(b.pay("Ana", "Bruno", 6, [{ name: "Bruno", distance: 2 }]).message).toBe("you have only 5 coins");
    expect(b.pay("Ana", "Ana", 1, []).ok).toBe(false);
    expect(b.pay("Ana", "Zed", 1, []).ok).toBe(false);
    expect(b.pay("Ana", "Bruno", 3, [{ name: "Bruno", distance: 2 }])).toEqual({ ok: true, message: "you paid Bruno 3 coins; you have 2 left" });
    expect(b.view("Bruno")).toBe("You have 3 coins. Ana paid you 3 coins.");
    expect(b.end()).toMatchObject({ balances: { Tomas: 0, Ana: 2, Bruno: 3 }, total: 5 });
    const read = economyFromEvents(events(log.dir))!;
    expect(read).toMatchObject({ paid: 3, earned: 0, bought: 0, total: 5 });
    expect(read.gini).toBeGreaterThan(0);
  });

  it("sells the skill in words, once, to who can pay", () => {
    const { b, log } = bank({ start: 4, shop: [{ item: "hint", price: 3, text: "The rule: {skill}" }] });
    log.event({ type: "world", teach: "setup", pattern: PATTERN, kinds: 2, rule: "repeat red, blue", students: ["Ana"] });
    expect(b.buy("Ana", "map").ok).toBe(false);
    expect(b.buy("Ana", "hint")).toMatchObject({ ok: true, text: "The rule: repeat red, blue" });
    expect(b.buy("Ana", "hint").message).toMatch(/already bought/);
    expect(b.view("Ana")).toBe("You have 1 coins. The World sells: hint for 3 (buy action).");
  });

  it("refuses an economy its scenario cannot pay out", () => {
    const base = { id: "e", description: "", world: "", agents: [{ name: "Ana", description: "" }], budget: { seconds: 30, stepsPerAgent: 5 } };
    expect(() => Scenario.parse({ ...base, economy: { earn: [{ kind: "gain", perSlot: 1 }] } })).toThrow(/needs a teach-skill task/);
    expect(() => Scenario.parse({ ...base, economy: { start: { Zed: 3 } } })).toThrow(/Zed is not one of the players/);
    expect(() => Scenario.parse({ ...base, economy: { earn: [{ kind: "wage" }] } })).toThrow(/pays nothing/);
  });

  it("offers pay and buy only with an economy", () => {
    expect(actionDocs()).not.toMatch(/"pay"/);
    expect(actionDocs(withActions(undefined, ["pay"]))).toMatch(/"action":"pay"/);
    expect(withActions(["say", "wait"], ["pay", "buy"])).toEqual(["say", "wait", "pay", "buy"]);
  });
});

describe("the economy in a run (text twin)", () => {
  it("lets one agent pay another, who hears of it in the next step", async () => {
    const s = Scenario.parse({
      id: "pay-test", description: "", world: "A square.", agents: [{ name: "Ana", description: "" }, { name: "Bruno", description: "" }],
      actions: ["wait"], economy: { start: { Ana: 10 }, pay: {} }, budget: { seconds: 20, stepsPerAgent: 3 },
    });
    const prompts: string[] = [];
    const backend = new ScriptedBackend("pay", (req) => {
      const me = /You are (\w+)/.exec(req.system)![1];
      if (me === "Bruno") prompts.push(String(req.messages.at(-1)?.content));
      return me === "Ana" ? '{"action":"pay","player":"Bruno","amount":4}' : '{"action":"wait","seconds":2}';
    });
    const r = await runInText({ scenario: s, scenarioSha256: "test", backend, label: "test", seed: 0, runsDir: tmp() });
    const ev = events(r.dir);
    expect(ev.filter((e) => e.economy === "pay").map((e) => e.amount)).toEqual([4, 4]); // a third would overdraw
    expect(ev.filter((e) => e.type === "result" && e.agent === "Ana").map((e) => e.ok)).toEqual([true, true, false]);
    expect(prompts.some((p) => /Money: You have \d+ coins\. Ana paid you 4 coins\./.test(p))).toBe(true);
    expect(JSON.parse(readFileSync(join(r.dir, "economy.json"), "utf8"))).toMatchObject({ balances: { Ana: 2, Bruno: 8 }, total: 10, paid: 8 });
    expect(runRow(r.dir).money).toMatchObject({ currency: "coins", total: 10, paid: 8, earned: 0 });
    expect(viewData(r.dir).lines.some((l) => l.text === "money at the end: Ana 2, Bruno 8")).toBe(true);
  });

  it("pays told students for their post-test, and their tests are graded as before", async () => {
    const STUDENTS = ["EconAna", "EconBruno"];
    const s = Scenario.parse({
      id: "teach-economy", description: "", world: "A village of patterns.", agents: STUDENTS.map((name) => ({ name, description: "" })),
      teach: { version: 2, level: 1, seed: 0, slots: 6, practiceSlots: 4, kinds: 4, condition: "told", students: STUDENTS, testSeconds: 40, teachSeconds: 5 },
      economy: { earn: [{ kind: "test", tests: ["post"], perSlot: 1, exact: 4 }] },
      budget: { seconds: 100, stepsPerAgent: 200 }, actionTimeoutSeconds: 15,
    });
    const pattern = skillFor(s.teach!).pattern;
    const backend = new ScriptedBackend("told", (req) => {
      const pad = /your pad: (?:.*?\. )?(slot 1 .*)/.exec(String(req.messages.at(-1)?.content ?? ""))?.[1];
      if (!pad || !req.system.includes("You are told the village's rule")) return '{"action":"wait","seconds":2}';
      const i = pad.split(", ").map((x) => x.split(" ")[2]).findIndex((b, k) => b !== pattern[k]);
      return i < 0 ? '{"action":"wait","seconds":3}' : JSON.stringify({ action: "place_at", block: pattern[i], slot: i + 1 });
    });
    const r = await runInText({ scenario: s, scenarioSha256: "test", backend, label: "test", seed: 0, runsDir: tmp() });
    expect(JSON.parse(readFileSync(join(r.dir, "economy.json"), "utf8")).balances).toEqual({ EconAna: 10, EconBruno: 10 });
    expect(events(r.dir).filter((e) => e.economy === "earn").every((e) => e.test === "post" && e.right === 6)).toBe(true);
  });
});
