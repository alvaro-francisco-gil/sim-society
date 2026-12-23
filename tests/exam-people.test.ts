import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { analyzeExam, examLines } from "../src/analysis/exam.js";
import { Exam, type ExamRoom, ExamRules } from "../src/sim/exam.js";
import { Institution, InstitutionRules } from "../src/sim/institution.js";
import { RunLog, type RunEvent } from "../src/sim/log.js";
import { PeopleRules } from "../src/sim/people.js";
import { type ActionResult, type Body, runScenario } from "../src/sim/run.js";
import { VirtualClock } from "../src/sim/clock.js";
import { Scenario } from "../src/sim/scenario.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import { EXAM_Y, MinecraftExamRoom } from "../src/world/minecraft/exam-room.js";

const exam = Exam.parse({ seed: 3, seconds: 30 });

/** A room for one person, Me, with the kit plugin's answers (Exams.java) given: what is asked of it, in order. */
function roomFor(answers: { seat?: string; back?: string } = {}) {
  const sent: string[] = [], logged: Record<string, unknown>[] = [];
  const rcon = (cmd: string): string => {
    sent.push(cmd);
    if (cmd.startsWith("simkit exam seat")) return answers.seat ?? "ok";
    if (cmd.startsWith("simkit exam back")) return answers.back ?? "ok";
    if (cmd.startsWith("execute if block")) return cmd.endsWith(" red_wool") ? "Test passed" : "Test failed";
    return "ok";
  };
  const room = new MinecraftExamRoom(exam, { x: 0, z: 0 }, [], rcon, ["Me"], (e) => logged.push(e));
  return { room, sent, logged, boxes: room.boxes(), kit: () => sent.filter((c) => c.startsWith("simkit")) };
}

describe("a person at an exam's pad", () => {
  it("is seated before the pad with its wool, read, and sent back, with everyone silent in between", async () => {
    const s = roomFor();
    await s.room.seat(["Me"]);
    expect(s.kit()).toEqual(["simkit exam on", `simkit exam seat Me 0.5 ${EXAM_Y + 1} 2.5 9 red_wool blue_wool yellow_wool green_wool`]);
    expect(s.room.read("Me")).toEqual(Array(9).fill("red_wool"));
    await s.room.leave(["Me"]);
    expect(s.kit().slice(2)).toEqual(["simkit exam back Me", "simkit exam off"]);
    expect(s.logged).toEqual([]);
  });

  it("is walled off from the other pads up to the top of the air, as no agent is", () => {
    const walls = roomFor().boxes.filter((b) => b.block === "smooth_quartz");
    const closed = (x: number, y: number, z: number) => walls.some((b) => x >= b.x1 && x <= b.x2 && y >= b.y1 && y <= b.y2 && z >= b.z1 && z <= b.z2);
    const [x1, x2] = [Math.min(...walls.map((b) => b.x1)), Math.max(...walls.map((b) => b.x2))], [z1, z2] = [Math.min(...walls.map((b) => b.z1)), Math.max(...walls.map((b) => b.z2))];
    for (let y = EXAM_Y + 1; y <= EXAM_Y + 8; y++) {
      for (let x = x1; x <= x2; x++) expect(closed(x, y, z1) && closed(x, y, z2)).toBe(true);
      for (let z = z1; z <= z2; z++) expect(closed(x1, y, z) && closed(x2, y, z)).toBe(true);
    }
    expect(new MinecraftExamRoom(exam, { x: 0, z: 0 }, [{ name: "Ana" } as never], () => "").boxes().some((b) => b.block === "smooth_quartz")).toBe(false);
  });

  it("not there as the exam begins, is left out and the run goes on; a plugin that refuses stops it", async () => {
    const s = roomFor({ seat: "absent" });
    expect(await s.room.seat(["Me"])).toEqual(["Me"]);
    expect(s.room.read("Me")).toBeUndefined();
    await s.room.leave(["Me"]);
    expect(s.kit()).not.toContain("simkit exam back Me");
    await expect(roomFor({ seat: "simkit exam: broken" }).room.seat(["Me"])).rejects.toThrow(/broken/);
  });

  it("offline as the exam ends, is logged as owed their things", async () => {
    const s = roomFor({ back: "later" });
    await s.room.seat(["Me"]);
    await s.room.leave(["Me"]);
    expect(s.logged).toMatchObject([{ exam: "owed", agent: "Me" }]);
  });

  it("is sent back, once, when the run stops in the middle of an exam", async () => {
    const s = roomFor();
    await s.room.seat(["Me"]);
    s.room.close();
    s.room.close();
    expect(s.kit().filter((c) => c === "simkit exam back Me")).toHaveLength(1);
    expect(s.kit().at(-1)).toBe("simkit exam off"); // which sends back whoever an unanswered "back" left at a pad (Exams.java)
  });
});

describe("a person while an exam is on", () => {
  const setup = (role = "student", online = { is: true }, leftOut: string[] = []) => {
    const log = new RunLog(mkdtempSync(join(tmpdir(), "sim-exam-people-")), 0, () => 0), sent: string[] = [];
    const records: { action: Record<string, unknown>; result: ActionResult }[] = [];
    const people = new PeopleRules({
      names: ["Me"], log, rcon: (c) => { if (!online.is) return "No player was found"; sent.push(c); return c === "data get entity Me Pos" ? "Me has the following entity data: [0.5d, 64.0d, 0.5d]" : ""; },
      agentsAt: () => [], record: (_, action, result) => records.push({ action, result }),
    });
    const inst = new InstitutionRules(Institution.parse({
      roles: { assigned: { Tomas: "teacher", Me: role }, default: "student" }, timetable: [{ name: "class", seconds: 60, actions: { student: ["say", "wait"] } }, { name: "free", seconds: 60 }],
    }), [], (e) => log.event(e as never));
    inst.presetRoles([{ name: "Tomas" }, { name: "Ana" }, { name: "Me" }]);
    const room: ExamRoom = { seat: () => leftOut, read: () => undefined, leave() {} };
    const rules = new ExamRules(exam, room, (e) => log.event(e as never));
    people.attach(undefined, inst, undefined, undefined, rules);
    rules.begin(["Tomas", "Ana", "Me"], (n) => inst.roleOf(n));
    const told = () => sent.filter((c) => c.startsWith("tellraw Me")).map((c) => JSON.parse(c.slice(11)).map((p: { text?: string }) => p.text ?? "").join(""));
    const events = (): RunEvent[] => readFileSync(log.eventsPath, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    const [first] = rules.phases([]);
    return { people, inst, rules, log, sent, told, records, events, before: first };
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

  it("joining after it began, is told an exam is on and gets no leave to build where they are", async () => {
    const online = { is: false }, s = setup("student", online, ["Me"]);
    s.inst.period = s.inst.inst.timetable[0];
    await s.before.before!();
    online.is = true;
    for (let i = 0; i < 2; i++) (s.people as unknown as { bar(): void }).bar();
    expect(s.told()).toEqual([expect.stringMatching(/students are being tested/)]);
    expect(s.sent.filter((c) => c.startsWith("gamemode"))).toEqual(["gamemode adventure Me"]);
  });

  it("a teacher is not tested, is told the rule to teach, and is told why nobody hears them", async () => {
    const s = setup("teacher");
    expect(s.before.agents).toEqual(["Ana"]);
    await s.before.before!();
    expect(s.told().at(-1)).toMatch(/students are being tested/);
    expect(s.rules.personBrief("Me", { name: "class", seconds: 60 })).toMatch(/Teach it to Ana/);
  });

  it("offline as a period starts, is told the rule to teach, and gets their mode, once back", () => {
    const online = { is: false }, s = setup("teacher", online);
    const enter = (i: number) => { s.inst.period = s.inst.inst.timetable[i]; s.log.event({ type: "institution", kind: "period", name: s.inst.period.name }); };
    enter(0);
    expect(s.told()).toEqual([]);
    online.is = true;
    enter(0);
    expect(s.told().join("\n")).toMatch(/Teach it to Ana/);
    expect(s.sent.some((c) => c.startsWith("gamemode"))).toBe(true);
    const n = s.told().filter((t) => /Teach it/.test(t)).length;
    enter(0);
    expect(s.told().filter((t) => /Teach it/.test(t))).toHaveLength(n);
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

it("lasts its whole time for a person who is the only one tested", async () => {
  const scenario = Scenario.parse({
    id: "t", description: "", world: "w", agents: [{ name: "Tomas", description: "" }], humans: ["Guest"], actions: ["wait"],
    institution: { roles: { assigned: { Tomas: "teacher" }, default: "student" }, timetable: [{ name: "class", seconds: 10 }] },
    exam: { seed: 3, seconds: 30 }, budget: { seconds: 80, stepsPerAgent: 50 },
  });
  const t0 = 1_000_000, clock = new VirtualClock(t0, 0), dir = mkdtempSync(join(tmpdir(), "sim-exam-alone-")), log = new RunLog(dir, t0, () => clock.now());
  const body: Body = { name: "Tomas", quit() {}, execute: async (a) => { await clock.sleep(a.action === "wait" ? a.seconds * 1000 : 0); return { ok: true, message: "" }; }, observe: () => ({ t: 0, position: { x: 0, y: 64, z: 0 }, health: 20, food: 20, timeOfDay: 0, inventory: {}, nearbyBlocks: {}, nearbyPlayers: [], chat: [] }) };
  await runScenario({
    scenario, scenarioSha256: "x", backend: new ScriptedBackend("w", () => '{"action":"wait","seconds":5}'), bodies: [body], log, runId: "r", seed: 1, t0, world: {}, clock,
    people: { names: ["Guest"], attach() {}, choose: async () => ({}), ready() {} }, examRoom: { seat: () => [], read: () => ["empty"], leave() {} },
  });
  const events: RunEvent[] = readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  const at = (which: string, exam: string) => events.find((e) => e.which === which && e.exam === exam)!.t;
  expect(at("before", "ends") - at("before", "begins")).toBeGreaterThanOrEqual(30_000);
  expect(at("after", "ends") - at("after", "begins")).toBeGreaterThanOrEqual(30_000);
});
