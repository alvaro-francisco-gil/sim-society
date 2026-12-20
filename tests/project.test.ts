import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { helloPolicy } from "../src/llm/scripted.js";
import { Bank } from "../src/sim/economy.js";
import { RunLog, type RunEvent } from "../src/sim/log.js";
import { Project, ProjectRules, formTeams, holderOf, projectProblems } from "../src/sim/project.js";
import { Scenario } from "../src/sim/scenario.js";
import { runInText } from "../src/sim/text-run.js";
import { restoreSimHome, TWO_ZONE, writeTwoStorey } from "./schem-fixture.js";

const PIECES = [
  { name: "the cobblestone", items: { cobblestone: 3 } },
  { name: "the sticks", items: { stick: 2 } },
  { name: "the recipe", know: "a stone pickaxe is 3 cobblestone and 2 sticks at a crafting table.", maker: true },
];
const project = (rooms: string[]) => Project.parse({ make: "stone_pickaxe", period: "project", rooms, pieces: PIECES });
const events = (dir: string): RunEvent[] => readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));

describe("teams and pieces", () => {
  it("deals people first into teams of near-equal size, one per room", () => {
    expect(formTeams(["POWERVARO", "Ana", "Bruno", "Carla", "Diego", "Elena", "Felix", "Greta", "Hugo"], ["c2", "c3", "c4"]).map((t) => t.members))
      .toEqual([["POWERVARO", "Ana", "Bruno"], ["Carla", "Diego", "Elena"], ["Felix", "Greta", "Hugo"]]);
    expect(formTeams(["Ana", "Bruno", "Carla", "Diego", "Elena", "Felix", "Greta", "Hugo"], ["c2", "c3", "c4"]).map((t) => t.members.length)).toEqual([3, 3, 2]);
    expect(formTeams(["Ana", "Bruno"], ["c2", "c3", "c4"]).map((t) => t.room)).toEqual(["c2"]);
  });

  it("moves every piece on to the next member each round, so a member of three holds each piece once in three days", () => {
    const team = ["POWERVARO", "Ana", "Bruno"];
    expect([0, 1, 2].map((r) => holderOf(0, r, team))).toEqual(["POWERVARO", "Ana", "Bruno"]);
    expect([0, 1, 2].map((r) => [0, 1, 2].map((k) => holderOf(k, r, team)))).toEqual([
      ["POWERVARO", "Ana", "Bruno"], ["Ana", "Bruno", "POWERVARO"], ["Bruno", "POWERVARO", "Ana"],
    ]);
  });

  it("refuses a project whose period, rooms or maker do not hold", () => {
    const p = Project.parse({ make: "stone_pickaxe", period: "lab", rooms: ["c2", "c2", "attic"], pieces: [{ name: "a" }, { name: "b" }] });
    expect(projectProblems(p, { periods: ["class"], rooms: () => ["c2"] })).toEqual([
      "the project is worked on in period lab, which is not in the timetable",
      "team room attic is not a named room of the scenario's schematic buildings",
      "two teams share a room",
      "exactly one piece is the maker's",
    ]);
  });
});

describe("a project while a run lasts", () => {
  const roles: Record<string, string> = { Tomas: "teacher" };
  const setup = () => {
    const log = new RunLog(mkdtempSync(join(tmpdir(), "sim-project-")), 0, () => 0);
    const handed: Record<string, Record<string, number>> = {};
    const rules = new ProjectRules(project(["classroom-2"]), log, (n, give) => { handed[n] = give; }, (n) => roles[n] ?? "student");
    const bank = new Bank({ currency: "coins", start: 0, earn: [{ kind: "project", amount: 5 }], shop: [] }, ["Tomas", "POWERVARO", "Ana", "Bruno"], log);
    rules.form(["POWERVARO", "Tomas", "Ana", "Bruno"]);
    return { log, rules, bank, handed };
  };

  it("hands each member a piece as the period starts, and tells each who holds what and what to do next", () => {
    const { log, rules, handed } = setup();
    log.event({ type: "institution", kind: "period", name: "project" });
    expect(handed).toEqual({ POWERVARO: { cobblestone: 3 }, Ana: { stick: 2 }, Bruno: {} });
    const everyone = ["POWERVARO", "Tomas", "Ana", "Bruno"];
    expect(rules.line("Bruno", everyone)).toContain("POWERVARO holds 3 cobblestone; Ana holds 2 stick; you hold the recipe and make it.");
    expect(rules.line("Bruno", everyone)).toContain("You know: a stone pickaxe is 3 cobblestone and 2 sticks");
    expect(rules.line("Bruno", everyone)).toContain("You still need 3 cobblestone from POWERVARO and 2 stick from Ana: ask for them.");
    expect(rules.line("POWERVARO", everyone)).toContain("Bruno needs your 3 cobblestone: give it to Bruno.");
    expect(rules.line("Tomas", everyone)).toBe("teams make a stone pickaxe (stone_pickaxe) and show it to you: team 1 (POWERVARO, Ana and Bruno) in classroom-2, not done yet.");
    rules.observed("POWERVARO", {}, []);
    rules.observed("Bruno", { cobblestone: 3 }, []);
    expect(rules.line("Bruno", everyone)).toContain("You still need 2 stick from Ana");
    rules.observed("Ana", {}, []);
    rules.observed("Bruno", { cobblestone: 3, stick: 2 }, []);
    expect(rules.line("Bruno", everyone)).toContain("You have every piece: craft stone_pickaxe at the crafting table in classroom-2.");
  });

  it("finishes a team when one of it holds the item near the teacher, and pays every member once a round", () => {
    const { log, rules, bank } = setup();
    log.event({ type: "institution", kind: "period", name: "project" });
    expect(rules.observed("Bruno", { stone_pickaxe: 1 }, [{ name: "Tomas", distance: 9 }])).toBeUndefined();
    expect(rules.observed("Bruno", { stone_pickaxe: 1 }, [{ name: "Ana", distance: 1 }, { name: "Tomas", distance: 4 }])?.name).toBe("team 1");
    expect(rules.observed("Bruno", { stone_pickaxe: 1 }, [{ name: "Tomas", distance: 4 }])).toBeUndefined();
    expect(rules.line("Ana", ["Tomas"])).toContain("Your team is done for this round");
    expect(bank.all()).toEqual({ Tomas: 0, POWERVARO: 5, Ana: 5, Bruno: 5 });
    log.event({ type: "institution", kind: "period", name: "project" });
    expect(rules.line("Ana", ["Tomas"])).toContain("you hold 3 cobblestone");
    rules.observed("POWERVARO", { stone_pickaxe: 1 }, [{ name: "Tomas", distance: 2 }]);
    expect(bank.all()).toEqual({ Tomas: 0, POWERVARO: 10, Ana: 10, Bruno: 10 });
  });
});

describe("the scripted policy on a team project, in the text twin", () => {
  const prev = process.env.SIM_HOME;
  let names: string;
  beforeAll(() => { ({ names } = writeTwoStorey()); });
  afterAll(() => restoreSimHome(prev));

  const scenario = (extra: Record<string, unknown> = {}) => Scenario.parse({
    id: "project", description: "", world: "A house.",
    agents: ["Tomas", "Ana", "Bruno", "Carla", "Diego"].map((name) => ({ name, description: "" })),
    actions: ["say", "go_to", "go_to_player", "give", "craft", "wait"],
    zones: [TWO_ZONE],
    buildings: { list: [{ zone: "campus", schematic: "two.schem", names }] },
    days: { count: 2, dayMinutes: 1, reflection: false },
    economy: { start: 0, earn: [{ kind: "project", amount: 5 }] },
    project: { make: "stone_pickaxe", period: "project", rooms: ["classroom-1", "hall"], pieces: PIECES },
    institution: {
      roles: { assigned: { Tomas: "teacher" }, default: "student" },
      timetable: [
        { name: "class", seconds: 20, room: "classroom-1", brief: { "*": "Go to classroom-1 and listen." } },
        { name: "project", seconds: 40, brief: { teacher: "Go to classroom-1 and wait: teams come to show you what they made.", student: "Make it with your team." } },
      ],
    },
    budget: { seconds: 120, stepsPerAgent: 200 },
    ...extra,
  });

  it("every team finishes every round: each piece handed to the maker, crafted, shown to the teacher, paid", async () => {
    const r = await runInText({ scenario: scenario(), scenarioSha256: "test", backend: helloPolicy(), label: "test", seed: 0, runsDir: mkdtempSync(join(tmpdir(), "sim-project-")) });
    const ev = events(r.dir);
    expect(ev.filter((e) => e.project === "done").map((e) => `${e.team}@${e.round}`)).toEqual(expect.arrayContaining(["team 1@1", "team 2@1", "team 1@2", "team 2@2"]));
    expect(ev.filter((e) => e.project === "done")).toHaveLength(4);
    const gives = ev.filter((e) => e.type === "action" && (e.action as { action: string }).action === "give");
    expect(gives.length).toBeGreaterThanOrEqual(4);
    const economy = JSON.parse(readFileSync(join(r.dir, "economy.json"), "utf8"));
    expect(economy.balances).toMatchObject({ Tomas: 0, Ana: 10, Bruno: 10, Carla: 10, Diego: 10 });
    expect(JSON.parse(readFileSync(join(r.dir, "project.json"), "utf8")).done).toEqual({ "team 1": 2, "team 2": 2 });
  });

  it("a stand-in keeps its piece until a teammate speaks to it", async () => {
    const r = await runInText({ scenario: scenario(), scenarioSha256: "test", backend: helloPolicy(), agentBackends: { Ana: helloPolicy({ standIn: true }) }, label: "test", seed: 0, runsDir: mkdtempSync(join(tmpdir(), "sim-project-")) });
    const ev = events(r.dir);
    const gave = ev.findIndex((e) => e.type === "action" && e.agent === "Ana" && (e.action as { action: string }).action === "give");
    expect(gave).toBeGreaterThan(0);
    const heard = ev.slice(0, gave).some((e) => e.type === "observation" && e.agent === "Ana" && (e.observation as { chat: { from: string }[] }).chat.some((c) => c.from === "Bruno"));
    expect(heard).toBe(true);
    expect(ev.filter((e) => e.type === "action" && e.agent === "Ana" && ["say", "whisper"].includes((e.action as { action: string }).action))).toHaveLength(0);
  });
});
