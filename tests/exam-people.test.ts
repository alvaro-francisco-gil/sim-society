import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { analyzeExam, examLines } from "../src/analysis/exam.js";
import { Exam, type ExamRoom, ExamRules } from "../src/sim/exam.js";
import { Institution, InstitutionRules } from "../src/sim/institution.js";
import { RunLog, type RunEvent } from "../src/sim/log.js";
import { PeopleRules } from "../src/sim/people.js";
import type { ActionResult } from "../src/sim/run.js";
import { EXAM_Y, MinecraftExamRoom } from "../src/world/minecraft/exam-room.js";

const exam = Exam.parse({ seed: 3, seconds: 30 });

/** A server with one person, Me: where they stand, what they hold, the barrels, and whether they are online. */
function server() {
  const me = { online: true, at: [1.5, 64, -2.5], turn: [12, -5], things: new Map([["container.0", "written_book"], ["container.4", "oak_log"], ["armor.head", "leather_helmet"]]) };
  const number = (slot: string) => (slot === "armor.head" ? 103 : Number(slot.split(".")[1]));
  const barrels = new Map<string, string>(), sent: string[] = [];
  const rcon = (cmd: string): string => {
    sent.push(cmd);
    if (/ Me( |$)/.test(cmd) && !me.online) return "No entity was found";
    let m: RegExpExecArray | null;
    if (cmd === "data get entity Me Pos") return `Me has the following entity data: [${me.at.map((n) => `${n}d`).join(", ")}]`;
    if (cmd === "data get entity Me Rotation") return `Me has the following entity data: [${me.turn.map((n) => `${n}f`).join(", ")}]`;
    if ((m = /^data get entity Me Inventory\[(\d+)\]\.(\w+)$/.exec(cmd))) {
      const [slot, id] = [...me.things][Number(m[1])] ?? [];
      return !slot ? "Found no elements matching" : `Me has the following entity data: ${m[2] === "Slot" ? `${number(slot)}b` : m[2] === "id" ? `"minecraft:${id}"` : 1}`;
    }
    if ((m = /^item replace block (\S+ \S+ \S+ \S+) from entity Me (\S+)$/.exec(cmd))) { barrels.set(m[1], me.things.get(m[2])!); return "Replaced a slot"; }
    if ((m = /^item replace entity Me (\S+) from block (\S+ \S+ \S+ \S+)$/.exec(cmd))) { me.things.set(m[1], barrels.get(m[2])!); return "Replaced a slot"; }
    if (cmd === "clear Me") { me.things.clear(); return "Removed"; }
    if ((m = /^give Me (\S+) (\d+)$/.exec(cmd))) { me.things.set(`container.${10 + me.things.size}`, m[1]); return "Gave"; }
    if ((m = /^tp Me (\S+) (\S+) (\S+)(?: (\S+) (\S+))?$/.exec(cmd))) { me.at = m.slice(1, 4).map(Number); if (m[4]) me.turn = [Number(m[4]), Number(m[5])]; return "Teleported Me"; }
    if (cmd.startsWith("execute if block")) return cmd.endsWith(" red_wool") ? "Test passed" : "Test failed";
    return "ok";
  };
  const logged: Record<string, unknown>[] = [];
  const room = new MinecraftExamRoom(exam, { x: 0, z: 0 }, [], rcon, ["Me"], (e) => logged.push(e), 1000);
  room.boxes(); // sets the pads' height, as raising them does
  return { me, rcon, sent, room, logged, things: () => Object.fromEntries(me.things) };
}

afterEach(() => vi.useRealTimers());

describe("a person at an exam's pad", () => {
  const THINGS = { "container.0": "written_book", "container.4": "oak_log", "armor.head": "leather_helmet" };

  it("is moved to a pad with the wool alone, and back with everything they held and wore", async () => {
    const s = server();
    await s.room.seat(["Me"]);
    expect(s.me.at[1]).toBe(EXAM_Y + 1);
    expect(s.me.turn[0]).toBe(180); // north: slot 1, the west end, on their left
    expect(new Set(Object.values(s.things()))).toEqual(new Set(["red_wool", "blue_wool", "yellow_wool", "green_wool"]));
    expect(s.sent.indexOf("simkit close Me")).toBeLessThan(s.sent.findIndex((c) => c.includes("Inventory[0]")));
    expect(s.room.read("Me")).toEqual(Array(9).fill("red_wool"));
    await s.room.leave(["Me"]);
    expect(s.things()).toEqual(THINGS);
    expect([s.me.at, s.me.turn]).toEqual([[1.5, 64, -2.5], [12, -5]]);
  });

  it("walls a person's pad off from the others up to the top of its air, and nobody else's", () => {
    const s = server(), walls = s.room.boxes().filter((b) => b.block === "smooth_quartz");
    const closed = (x: number, y: number, z: number) => walls.some((b) => x >= b.x1 && x <= b.x2 && y >= b.y1 && y <= b.y2 && z >= b.z1 && z <= b.z2);
    const [x1, x2] = [Math.min(...walls.map((b) => b.x1)), Math.max(...walls.map((b) => b.x2))], [z1, z2] = [Math.min(...walls.map((b) => b.z1)), Math.max(...walls.map((b) => b.z2))];
    for (let y = EXAM_Y + 1; y <= EXAM_Y + 8; y++) {
      for (let x = x1; x <= x2; x++) expect(closed(x, y, z1) && closed(x, y, z2)).toBe(true);
      for (let z = z1; z <= z2; z++) expect(closed(x1, y, z) && closed(x2, y, z)).toBe(true);
    }
    const body = { name: "Ana" } as never;
    expect(new MinecraftExamRoom(exam, { x: 0, z: 0 }, [body], () => "").boxes().some((b) => b.block === "smooth_quartz")).toBe(false);
  });

  it("offline as the exam begins, is left out, and their things are not touched", async () => {
    const s = server();
    s.me.online = false;
    await s.room.seat(["Me"]);
    expect(s.room.read("Me")).toBeUndefined();
    s.me.online = true;
    await s.room.leave(["Me"]);
    expect(s.things()).toEqual(THINGS);
    expect(s.me.at).toEqual([1.5, 64, -2.5]);
  });

  it("offline as the exam ends, gets their place and things on coming back", async () => {
    vi.useFakeTimers();
    const s = server();
    await s.room.seat(["Me"]);
    s.me.online = false;
    await s.room.leave(["Me"]);
    expect(s.logged).toMatchObject([{ exam: "owed", agent: "Me" }]);
    vi.advanceTimersByTime(5000);
    s.me.online = true;
    vi.advanceTimersByTime(1000);
    expect(s.things()).toEqual(THINGS);
    expect(s.me.at[1]).toBe(64);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("is sent back when the run stops in the middle of an exam", async () => {
    const s = server();
    await s.room.seat(["Me"]);
    s.room.close();
    expect(s.things()).toEqual(THINGS);
    expect(s.me.at[1]).toBe(64);
  });
});

describe("a person while an exam is on", () => {
  const setup = (role = "student") => {
    const log = new RunLog(mkdtempSync(join(tmpdir(), "sim-exam-people-")), 0, () => 0), sent: string[] = [];
    const records: { action: Record<string, unknown>; result: ActionResult }[] = [];
    const people = new PeopleRules({
      names: ["Me"], log, rcon: (c) => { sent.push(c); return c === "data get entity Me Pos" ? "Me has the following entity data: [0.5d, 64.0d, 0.5d]" : ""; },
      agentsAt: () => [], record: (_, action, result) => records.push({ action, result }),
    });
    const inst = new InstitutionRules(Institution.parse({
      roles: { assigned: { Tomas: "teacher", Me: role }, default: "student" }, timetable: [{ name: "class", seconds: 60, actions: { student: ["say", "wait"] } }, { name: "free", seconds: 60 }],
    }), [], (e) => log.event(e as never));
    inst.presetRoles([{ name: "Tomas" }, { name: "Ana" }, { name: "Me" }]);
    const room: ExamRoom = { seat() {}, read: () => undefined, leave() {} };
    const rules = new ExamRules(exam, room, (e) => log.event(e as never));
    people.attach(undefined, inst, undefined, undefined, rules);
    rules.begin(["Tomas", "Ana", "Me"], (n) => inst.roleOf(n));
    const told = () => sent.filter((c) => c.startsWith("tellraw Me")).map((c) => JSON.parse(c.slice(11)).map((p: { text?: string }) => p.text ?? "").join(""));
    const events = (): RunEvent[] => readFileSync(log.eventsPath, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    const [first] = rules.phases([]);
    return { people, inst, rules, sent, told, records, events, before: first };
  };

  it("is among those tested, told what to do, and may lay blocks", async () => {
    const s = setup();
    expect(s.before.agents).toEqual(["Ana", "Me"]);
    s.inst.period = s.inst.inst.timetable[0]; // a class where students may lay nothing
    await s.before.before!();
    expect(s.told().at(-1)).toMatch(/Exam, alone: .*9 slots.*Slot 1 is the one on your left.*Nobody has taught you.*about 30 seconds/);
    expect(s.told().join()).not.toMatch(/over and over|always gets/); // never the rule
    expect(s.sent).toContain("gamemode survival Me");
    await s.before.after!();
    expect(s.sent.filter((c) => c.startsWith("gamemode")).at(-1)).toBe("gamemode adventure Me");
    expect(s.events().filter((e) => e.exam === "absent").map((e) => e.agent)).toEqual(["Ana", "Me"]);
  });

  it("is heard by nobody and can trade, give or go nowhere until it ends", async () => {
    const s = setup();
    expect(s.people.hears("Me", "blue first")).toBe(true);
    await s.before.before!();
    expect(s.people.hears("Me", "blue first")).toBe(false);
    expect(s.people.hears("Me", "blue first", "Ana")).toBe(false);
    expect(s.people.spoke("Me", { action: "whisper", player: "Ana", text: "blue first" })).toEqual({ ok: false, message: "an exam is on, and nobody may talk" });
    for (const c of ["!goto library", "!give Ana oak_log 1", "!pay Ana 1", "!eat", "!study"]) s.people.command("Me", c);
    expect(s.records).toEqual([]);
    expect(s.told().at(-1)).toContain("Not now: an exam is on.");
    await s.before.after!();
    expect(s.people.hears("Me", "blue first")).toBe(true);
    expect(s.people.spoke("Me", { action: "say", text: "hi" }).ok).toBe(true);
  });

  it("a teacher is not tested, is told the rule to teach, and is told why nobody hears them", async () => {
    const s = setup("teacher");
    expect(s.before.agents).toEqual(["Ana"]);
    await s.before.before!();
    expect(s.told().at(-1)).toMatch(/students are being tested/);
    expect(s.rules.personBrief("Me", { name: "class", seconds: 60 })).toMatch(/Teach it to Ana/);
  });

  it("is told of the exam to come without a notebook they do not have", () => {
    const s = setup(), brief = s.rules.personBrief("Me", { name: "class", seconds: 60 })!;
    expect(brief).toMatch(/Tomas knows the campus's rule.*you are tested alone.*without help\.$/);
    expect(s.rules.brief("Ana", { name: "class", seconds: 60 })).toContain("only your notebook stays with you");
  });
});

it("shows a person's score and keeps it out of the agents' means", () => {
  const pattern = ["red_wool", "blue_wool"], pad = (agent: string, p: string[]) => ({ t: 5, type: "world", exam: "pad", which: "after", agent, pad: p });
  const events = [
    { t: 0, type: "join", agent: "Ana" }, { t: 0, type: "join", agent: "Me", human: true },
    { t: 1, type: "world", exam: "setup", level: 2, seed: 3, kinds: 4, blocks: ["red_wool", "blue_wool"], rule: "r", sequence: pattern, pattern, holders: [], students: ["Ana", "Me"] },
    pad("Ana", ["blue_wool", "red_wool"]), pad("Me", pattern),
  ] as unknown as RunEvent[];
  const x = analyzeExam(events)!;
  expect(x.students.Me).toMatchObject({ human: true, exams: { after: { score: 1 } } });
  expect(x.means.after).toMatchObject({ n: 1, score: 0 });
  expect(examLines(events).join("\n")).toMatch(/Me +a person, after 1.00 exact/);
});
