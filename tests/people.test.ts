import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Bank, Economy } from "../src/sim/economy.js";
import { Institution, InstitutionRules } from "../src/sim/institution.js";
import { RunLog, type RunEvent } from "../src/sim/log.js";
import { PeopleRules, parseCommand, parsePos } from "../src/sim/people.js";
import { Project, ProjectRules } from "../src/sim/project.js";
import type { ActionResult } from "../src/sim/run.js";
import { Scenario } from "../src/sim/scenario.js";
import type { Box } from "../src/world/buildings.js";

const hall = { name: "hall", x1: 0, z1: 0, x2: 10, z2: 10 };

/** A person (Me) beside two agents, under a bank and a hierarchy; the server is a fake rcon. */
function setup(inst: object = {}) {
  const log = new RunLog(mkdtempSync(join(tmpdir(), "sim-people-")), 0, () => 0);
  const sent: string[] = [];
  const records: { name: string; action: Record<string, unknown>; result: ActionResult }[] = [];
  let me = { x: 20, y: 64, z: 20 };
  const rcon = (cmd: string) => {
    sent.push(cmd);
    if (cmd === "data get entity Me Inventory[0].id") return 'Me has the following entity data: "minecraft:cobblestone"';
    if (cmd === "data get entity Me Inventory[0].count") return "Me has the following entity data: 3";
    return cmd === "data get entity Me Pos" ? `Me has the following entity data: [${me.x}d, ${me.y}d, ${me.z}d]` : "";
  };
  const people = new PeopleRules({
    names: ["Me"], log, rcon, chooseSeconds: 1,
    agentsAt: () => [{ name: "Tea", x: 22, y: 64, z: 20 }, { name: "Ana", x: 90, y: 64, z: 90 }],
    record: (name, action, result) => records.push({ name, action, result }),
  });
  const bank = new Bank(Economy.parse({ start: 10, pay: { radius: 6 }, shop: [{ item: "hint", price: 4, text: "lay red first" }] }), ["Tea", "Ana", "Me"], log);
  const rules = new InstitutionRules(Institution.parse({ roles: { assigned: { Tea: "teacher" }, default: "student" }, ...inst }), [hall], (e) => log.event(e as never));
  rules.presetRoles([{ name: "Tea" }, { name: "Ana" }, { name: "Me" }]);
  people.attach(bank, rules);
  const told = () => sent.filter((c) => c.startsWith("tellraw Me")).map((c) => JSON.parse(c.slice("tellraw Me ".length)).map((p: { text?: string }) => p.text ?? "").join(""));
  const events = (): RunEvent[] => readFileSync(log.eventsPath, "utf8").trim().split("\n").map((l) => JSON.parse(l));
  return { people, bank, rules, sent, records, told, events, log, move: (p: typeof me) => { me = p; } };
}

afterEach(() => vi.useRealTimers());

describe("people's commands", () => {
  it("reads pay, buy and the rest, and says how to type a malformed one", () => {
    expect(parseCommand("hello")).toBeUndefined();
    expect(parseCommand("!pay Ana 3")).toEqual({ kind: "trade", action: { action: "pay", player: "Ana", amount: 3 } });
    expect(parseCommand("!buy HINT")).toEqual({ kind: "trade", action: { action: "buy", item: "hint" } });
    expect(parseCommand("!pay Ana lots")).toMatchObject({ kind: "usage" });
    expect(parseCommand("!money")).toEqual({ kind: "money" });
    expect(parseCommand("!study")).toEqual({ kind: "study" });
    expect(parseCommand("!restart")).toEqual({ kind: "restart" });
    expect(parseCommand("!read")).toEqual({ kind: "study" });
    expect(parseCommand("!eat")).toEqual({ kind: "eat" });
    expect(parseCommand("!role student")).toEqual({ kind: "role", choice: "student" });
    expect(parseCommand("!whatever")).toEqual({ kind: "help" });
    expect(parseCommand("!give Ana")).toEqual({ kind: "give", to: "Ana" });
    expect(parseCommand("!give Ana Cobblestone 3")).toEqual({ kind: "give", to: "Ana", item: "cobblestone", count: 3 });
    expect(parseCommand("!give Ana cobblestone none")).toMatchObject({ kind: "usage" });
    expect(parseCommand("!project")).toEqual({ kind: "project" });
    expect(parsePos("Me has the following entity data: [1.5d, 64.0d, -2.25d]")).toEqual({ x: 1.5, y: 64, z: -2.25 });
  });
});

describe("a person under the run's bank and rules", () => {
  it("pays through the same bank, within the radius, in any case of the name", () => {
    const s = setup();
    s.people.command("Me", "!pay tea 3");
    s.people.command("Me", "!pay Ana 3"); // 70 blocks away
    expect(s.bank.all()).toMatchObject({ Me: 7, Tea: 13, Ana: 10 });
    expect(s.records.map((r) => r.result.ok)).toEqual([true, false]);
    expect(s.records[1].result.message).toMatch(/Ana is not close enough/);
    expect(s.events().filter((e) => e.economy === "pay")).toHaveLength(1);
  });

  it("gives an item to someone within reach, logged as a give; refused when they are far", () => {
    const s = setup();
    s.people.command("Me", "!give tea cobblestone 3");
    expect(s.sent).toEqual(expect.arrayContaining(["clear Me cobblestone 3", "give Tea cobblestone 3"]));
    s.people.command("Me", "!give Ana cobblestone 3");
    expect(s.records.map((r) => [r.action.action, r.result.ok])).toEqual([["give", true], ["give", false]]);
    expect(s.records[1].result.message).toBe("Ana is 99 blocks away; walk within 6 blocks first");
    s.people.command("Me", "!give Tea stick");
    expect(s.records[2].result).toEqual({ ok: false, message: "you have no stick" });
  });

  it("buys from the shop and is told what was bought", () => {
    const s = setup();
    s.people.command("Me", "!buy hint");
    expect(s.bank.balance("Me")).toBe(6);
    expect(s.told().at(-1)).toMatch(/You bought hint for 4 coins: lay red first/);
  });

  it("is told when an agent pays them", () => {
    const s = setup();
    s.bank.pay("Tea", "Me", 2, [{ name: "Me", distance: 2 }]);
    expect(s.told().at(-1)).toBe("[World] Tea paid you 2 coins.");
  });

  it("is not heard by agents when the speech rule refuses, and is told why", () => {
    const s = setup({ speech: "hierarchical" });
    expect(s.people.hears("Me", "hello all")).toBe(false);
    expect(s.people.hears("Me", "a question", "Tea")).toBe(true);
    expect(s.people.hears("Me", "!money")).toBe(false);
    expect(s.people.hears("Tea", "hello all")).toBe(true);
    expect(s.people.spoke("Me", { action: "say", text: "hello all" })).toMatchObject({ ok: false });
    expect(s.told().at(-1)).toMatch(/Not heard: only the teacher speaks to everyone/);
    expect(s.events().find((e) => e.kind === "refused")).toMatchObject({ agent: "Me", human: true, rule: "speech" });
  });

  it("talks to the whole team: a whisper to each teammate that is an agent, and one line for those the rules refuse", () => {
    for (const [speech, heard] of [["flat", true], ["hierarchical", false]] as const) {
      const s = setup({ speech });
      const project = new ProjectRules(Project.parse({ period: "project", rooms: ["hall"], quests: [{ name: "a stone pickaxe", make: "stone_pickaxe", steps: [{ item: "stone_pickaxe", count: 1 }],
        pieces: [{ name: "the cobblestone", items: { cobblestone: 3 } }, { name: "the sticks", items: { stick: 2 } }, { name: "the recipe", maker: true }] }] }),
        s.log, () => {}, (n) => s.rules.roleOf(n));
      project.form(["Me", "Tea", "Ana"]);
      s.people.attach(s.bank, s.rules, project);
      s.people.command("Me", "!team who has the sticks?");
      expect(s.sent.filter((c) => c.startsWith("execute as"))).toEqual(heard ? ["execute as Me run msg Ana who has the sticks?"] : []);
      if (!heard) {
        expect(s.told().at(-1)).toMatch(/Not heard by: Ana \(a student/);
        expect(s.events().find((e) => e.kind === "refused")).toMatchObject({ agent: "Me", human: true, rule: "speech" });
        expect(s.records.at(-1)).toMatchObject({ name: "Me", action: { action: "whisper", player: "Ana" }, result: { ok: false } });
      }
    }
    const lone = setup();
    lone.people.command("Me", "!team hello");
    expect(lone.sent.some((c) => c.startsWith("execute as"))).toBe(false);
    expect(parseCommand("!team")).toMatchObject({ kind: "usage" });
  });

  it("is moved back out of a closed zone, but not out of one they were in as it closed", () => {
    vi.useFakeTimers();
    const s = setup({ timetable: [{ name: "market", seconds: 60, open: [] }] });
    s.rules.startPeriod(s.rules.inst.timetable[0]);
    s.people.ready();
    vi.advanceTimersByTime(1000); // outside: noted
    s.move({ x: 5, y: 64, z: 5 });
    vi.advanceTimersByTime(1000); // walked into the closed hall
    expect(s.sent).toContain("tp Me 20 64 20");
    expect(s.records.at(-1)).toMatchObject({ action: { action: "go_to" }, result: { ok: false } });
    // Inside when it closed (no earlier spot outside): left there.
    const t = setup({ timetable: [{ name: "market", seconds: 60, open: [] }] });
    t.move({ x: 5, y: 64, z: 5 });
    t.rules.startPeriod(t.rules.inst.timetable[0]);
    t.people.ready();
    vi.advanceTimersByTime(2000);
    expect(t.sent.some((c) => c.startsWith("tp "))).toBe(false);
    s.people.end(); t.people.end();
  });

  it("pushed back again and again, is moved to the period's room instead, with a zone_pinned warning", () => {
    vi.useFakeTimers();
    const s = setup({ timetable: [{ name: "lunch", seconds: 60, room: "canteen", open: [] }] });
    s.rules.roomEntry = (room) => (room === "canteen" ? { x: 40, y: 64, z: 40 } : undefined);
    s.rules.startPeriod(s.rules.inst.timetable[0]);
    s.people.ready();
    vi.advanceTimersByTime(1000); // outside: noted
    s.move({ x: 5, y: 64, z: 5 }); // and the push back never lands: the person keeps stepping in
    vi.advanceTimersByTime(3000);
    expect(s.sent.filter((c) => c.startsWith("tp "))).toEqual(["tp Me 20 64 20", "tp Me 20 64 20", "tp Me 40.5 64 40.5"]);
    expect(s.events().filter((e) => e.kind === "zone_pinned")).toEqual([expect.objectContaining({ agent: "Me", zone: "hall", pushes: 3, room: "canteen", to: { x: 40.5, y: 64, z: 40.5 } })]);
    s.move({ x: 40.5, y: 64, z: 40.5 });
    vi.advanceTimersByTime(2000);
    expect(s.sent.filter((c) => c.startsWith("tp "))).toHaveLength(3);
    s.people.end();
  });

  it("in a zone as it closes, walks out, is told once where to go, and is refused only on walking back in", () => {
    vi.useFakeTimers();
    const s = setup({ timetable: [{ name: "class", seconds: 60, open: ["hall"] }, { name: "lunch", seconds: 60, room: "canteen", open: [] }] });
    s.rules.startPeriod(s.rules.inst.timetable[0]);
    s.people.ready();
    s.move({ x: 5, y: 64, z: 5 });
    vi.advanceTimersByTime(1000);
    s.rules.startPeriod(s.rules.inst.timetable[1]);
    vi.advanceTimersByTime(1000);
    for (const p of [{ x: 9, y: 64, z: 9 }, { x: 12, y: 64, z: 12 }, { x: 20, y: 64, z: 20 }]) { s.move(p); vi.advanceTimersByTime(1000); }
    expect(s.sent.some((c) => c.startsWith("tp "))).toBe(false);
    expect(s.told().filter((t) => t.includes("Hall is closed now: head to"))).toEqual(["[World] Hall is closed now: head to Canteen."]);
    s.move({ x: 5, y: 64, z: 5 });
    vi.advanceTimersByTime(1000);
    expect(s.sent).toContain("tp Me 20 64 20");
    s.people.end();
  });

  it("moved home by the run, stays home in a closed zone, and is told so", () => {
    vi.useFakeTimers();
    const s = setup({ timetable: [{ name: "night", seconds: 60, open: [] }] });
    s.rules.startPeriod(s.rules.inst.timetable[0]);
    s.people.ready();
    vi.advanceTimersByTime(1000); // outside: noted
    s.move({ x: 5.5, y: 64, z: 5.5 });
    s.log.event({ type: "home", agent: "Me", room: "dorm-5", when: "night-1", at: { x: 5, y: 64, z: 5 } });
    vi.advanceTimersByTime(2000);
    expect(s.sent.some((c) => c.startsWith("tp "))).toBe(false);
    expect(s.told()).toContain("[World] You are home, in dorm-5.");
    s.people.end();
  });

  it("plays in adventure mode while the role may neither mine nor place", () => {
    const s = setup({ timetable: [{ name: "lecture", seconds: 60, actions: { "*": ["say", "wait"] } }, { name: "work", seconds: 60 }] });
    s.people.ready();
    s.rules.startPeriod(s.rules.inst.timetable[0]);
    expect(s.sent).toContain("gamemode adventure Me");
    s.rules.startPeriod(s.rules.inst.timetable[1]);
    expect(s.sent.at(-1 - s.sent.slice().reverse().findIndex((c) => c.startsWith("gamemode")))).toBe("gamemode survival Me");
    s.people.end();
  });

  it("fences the zones for people to see, red corners for the first, and takes the fences down at the end", async () => {
    const s = setup();
    const yard = { name: "yard", x1: 30, z1: 0, x2: 34, z2: 4 };
    const built: Box[][] = [];
    await s.people.markZones([hall, yard], (boxes) => { built.push(boxes); return [`undo ${boxes[0].block}`]; }, () => 63);
    expect(built[0].filter((b) => b.block === "red_wool").map((b) => [b.x1, b.z1, b.y1, b.y2])).toEqual([[0, 0, 64, 65], [10, 0, 64, 65], [10, 10, 64, 65], [0, 10, 64, 65]]);
    expect(built[0].filter((b) => b.block === "oak_fence")).toHaveLength(16);
    expect(built[1].filter((b) => b.block === "lime_wool")).toHaveLength(4);
    s.people.command("Me", "!help");
    expect(s.told().at(-1)).toBe("[World] Places: hall (red corners), yard (lime corners).");
    s.people.end();
    expect(s.sent.slice(-2)).toEqual(["undo lime_wool", "undo red_wool"]);
  });

  it("says in !help, next to each zone's colour, the periods it is open in", async () => {
    const yard = { name: "yard", x1: 30, z1: 0, x2: 34, z2: 4 }, pond = { name: "pond", x1: 50, z1: 0, x2: 54, z2: 4 };
    const s = setup({ timetable: [{ name: "class", seconds: 60, open: ["hall"] }, { name: "lunch", seconds: 60, open: ["hall", "yard"] }, { name: "play", seconds: 60 }] });
    await s.people.markZones([hall, yard, pond], () => [], () => 63);
    s.people.command("Me", "!help");
    expect(s.told().at(-1)).toBe("[World] Places: hall (red corners, always open), yard (lime corners, open in lunch and play), pond (light blue corners, open in play).");
    const t = setup({ timetable: [{ name: "class", seconds: 60, open: ["hall"] }, { name: "break", seconds: 60, open: [] }] });
    await t.people.markZones([hall, yard], () => [], () => 63);
    t.people.command("Me", "!help");
    expect(t.told().at(-1)).toBe("[World] Places: hall (red corners, open in class), yard (lime corners, never open).");
  });

  it("leaves a zone it cannot fence unmarked and out of the places it tells", async () => {
    const s = setup();
    await s.people.markZones([hall], () => { throw new Error("the block at 0 64 0 is not loaded"); }, () => 63);
    s.people.command("Me", "!help");
    expect(s.told().some((t) => t.startsWith("[World] Places"))).toBe(false);
    expect(s.events()).toContainEqual(expect.objectContaining({ type: "setup", command: "fence zone hall", output: expect.stringMatching(/not loaded/) }));
  });

  it("chooses a role in chat, or keeps the default when time runs out", async () => {
    const s = setup();
    const answer = s.people.choose("Teach or learn?", ["teacher", "student"], ["Me"]);
    s.people.command("Me", "!role pilot");
    s.people.command("Me", "!role teacher");
    expect(await answer).toEqual({ Me: "teacher" });
    expect(s.told().join("\n")).toMatch(/Choose one of: teacher, student[\s\S]*You chose teacher/);
    expect(await s.people.choose("Again?", ["teacher", "student"], ["Me"])).toEqual({});
  });
});

describe("a scenario with people in it", () => {
  const base = { id: "p", description: "", world: "", agents: [{ name: "Tea", description: "" }], humans: ["Mia"], budget: { seconds: 60, stepsPerAgent: 5 } };
  it("may give a person a starting balance and a role", () => {
    const s = Scenario.parse({ ...base, economy: { start: { Mia: 5 } }, institution: { roles: { assigned: { Mia: "student" } } } });
    expect(s.humans).toEqual(["Mia"]);
  });
});
