import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Bank, Economy } from "../src/sim/economy.js";
import { Institution, InstitutionRules, Period } from "../src/sim/institution.js";
import { labelSpot, parseEaten, parsePoll, periodTitle, roomLabels, setupCommands, whereWords } from "../src/sim/kit.js";
import { RunLog, type RunEvent } from "../src/sim/log.js";
import { PeopleRules } from "../src/sim/people.js";
import type { ActionResult } from "../src/sim/run.js";
import type { PlacedRoom, PlacedSchematic } from "../src/world/buildings.js";
import { outfitCommands } from "../src/world/minecraft/outfit.js";

/** A 5 by 4 room at x 10..14, z 0..3, its door in the north wall at z -1. */
const room = (name: string | null, doorCells = [{ x: 12, y: 64, z: -1 }]): PlacedRoom => ({
  id: "1-1", name, kind: "classroom", storey: 1, y: 64, width: 5, length: 4, ceiling: 3, doorways: doorCells.length ? 1 : 0,
  boxes: [[10, 64, 0, 14, 66, 3]], entry: { x: 12, y: 64, z: 1 }, doorCells,
});

afterEach(() => vi.useRealTimers());

describe("the kit's protocol", () => {
  it("reads clicked lines from a poll, and nothing else", () => {
    expect(parsePoll("Me !pay Tea 3\nMe !buy hint\n")).toEqual([{ name: "Me", line: "!pay Tea 3" }, { name: "Me", line: "!buy hint" }]);
    expect(parsePoll("")).toEqual([]);
    // What people ate comes on the same channel, and is never taken for a typed line.
    expect(parsePoll("Me ate apple 14\nMe !money\n")).toEqual([{ name: "Me", line: "!money" }]);
    expect(parseEaten("Me ate apple 14\nMe !money\nYou ate cooked_beef 20\n")).toEqual([{ name: "Me", item: "apple", level: 14 }, { name: "You", item: "cooked_beef", level: 20 }]);
    expect(parsePoll("ok\nMe hello\nUnknown or incomplete command")).toEqual([]);
  });

  it("floats a door's label above its opening, out on the corridor side", () => {
    expect(labelSpot(room("classroom-1"), { x: 12, y: 64, z: -1 })).toEqual({ x: 12.5, y: 66.15, z: -1 + 0.5 - 0.7 });
    expect(roomLabels([room("classroom-1"), room(null)])).toEqual([{ at: expect.objectContaining({ x: 12.5 }), text: "Classroom 1" }]);
    expect(roomLabels([room("hall", [{ x: 12, y: 64, z: -1 }, { x: 13, y: 64, z: -1 }])])).toHaveLength(1);
    expect(roomLabels([room("library", [])])).toEqual([{ at: { x: 12.5, y: 66.2, z: 1.5 }, text: "Library" }]);
  });

  it("keeps one label for a room's doorways close together, and raises a neighbour's label over one it would overlap", () => {
    expect(roomLabels([room("hall", [{ x: 12, y: 64, z: -1 }, { x: 14, y: 64, z: -1 }, { x: 30, y: 64, z: -1 }])]).map((l) => l.at.x)).toEqual([12.5, 30.5]);
    const [a, b] = roomLabels([room("classroom-1"), room("classroom-2", [{ x: 13, y: 64, z: -1 }])]);
    expect(b.at.y - a.at.y).toBe(0.5);
    expect(roomLabels([room("classroom-1"), room("classroom-2", [{ x: 20, y: 64, z: -1 }])]).map((l) => l.at.y)).toEqual([66.15, 66.15]);
  });

  it("titles a period with its room, else the first words of its brief", () => {
    expect(periodTitle(Period.parse({ name: "lunch", seconds: 45, room: "canteen" }))).toEqual({ title: "Lunch", subtitle: "Go to the canteen" });
    expect(periodTitle(Period.parse({ name: "class", seconds: 75, room: "classroom-1" })).subtitle).toBe("Go to classroom 1");
    expect(periodTitle(Period.parse({ name: "free", seconds: 60, brief: { "*": "Free time: go where you like." } }))).toEqual({ title: "Free", subtitle: "Free time" });
  });

  it("names the room a person stands in, or outdoors", () => {
    const b = { kind: "schematic", rooms: [room("library")] } as unknown as PlacedSchematic;
    expect(whereWords([b], { x: 11.5, y: 64, z: 1.5 })).toBe("Library");
    expect(whereWords([b], { x: 30, y: 64, z: 30 })).toBe("outdoors");
  });

  it("sets up from a clean slate and names the people last, once rooms and labels are there", () => {
    const cmds = setupCommands({ people: ["Me"], currency: "coins", radius: 6, shop: [{ item: "notes", price: 4 }],
      timetable: [Period.parse({ name: "class", seconds: 75, room: "classroom-1" }), Period.parse({ name: "free", seconds: 60 })],
      places: { rooms: new Map([["classroom-1", room("classroom-1")]]), buildings: [], homes: {} } });
    expect(cmds).toEqual([
      "simkit clear", "simkit currency coins", "simkit radius 6", "simkit shop notes 4",
      "simkit timetable class 75 classroom-1", "simkit timetable free 60 -",
      "simkit room classroom-1 12 64 1 1", "simkit label 12.5 66.15 -1.2 Classroom 1", "simkit person Me",
    ]);
  });
});

/** A person beside an agent; the server answers as our plugin does, its queue filled by the test. */
function withPlugin(o: { inst?: object; plugin?: boolean } = {}) {
  const log = new RunLog(mkdtempSync(join(tmpdir(), "sim-kit-")), 0, () => 0);
  const sent: string[] = [];
  const clicks: string[] = [];
  const records: { name: string; action: Record<string, unknown>; result: ActionResult }[] = [];
  const rcon = (cmd: string) => {
    sent.push(cmd);
    if (cmd === "data get entity Me Pos") return "Me has the following entity data: [11.5d, 64.0d, 1.5d]";
    if (cmd === "simkit status") return o.plugin === false ? "Unknown or incomplete command, see below for error" : "people=Me rooms=1 labels=1 shop=1 timetable=2 period=-";
    if (cmd === "simkit poll") return clicks.splice(0).join("\n");
    return cmd.startsWith("simkit ") ? "ok" : "";
  };
  const people = new PeopleRules({
    names: ["Me"], log, rcon, agentsAt: () => [{ name: "Tea", x: 13, y: 64, z: 1 }],
    record: (name, action, result) => records.push({ name, action, result }),
  });
  const bank = new Bank(Economy.parse({ start: 10, pay: { radius: 6 }, shop: [{ item: "notes", price: 4, text: "lay red first" }] }), ["Tea", "Me"], log);
  const inst = new InstitutionRules(Institution.parse({
    roles: { assigned: { Tea: "teacher" }, default: "student" },
    timetable: [{ name: "class", seconds: 75, room: "classroom-1" }, { name: "free", seconds: 60 }],
    ...o.inst,
  }), [], (e) => log.event(e as never));
  inst.presetRoles([{ name: "Tea" }, { name: "Me" }]);
  people.attach(bank, inst);
  people.setPlaces({ rooms: new Map([["classroom-1", room("classroom-1")], ["dorm-5", room("dorm-5")]]),
    buildings: [{ kind: "schematic", rooms: [room("classroom-1")] } as unknown as PlacedSchematic], homes: { Me: "dorm-5" } });
  const events = (): RunEvent[] => readFileSync(log.eventsPath, "utf8").trim().split("\n").map((l) => JSON.parse(l));
  return { people, bank, inst, sent, clicks, records, events, log };
}

describe("the teacher, to people's eyes", () => {
  it("names the lead to the kit before the people, and dresses a role in its outfit, taken off at the end", () => {
    expect(setupCommands({ people: ["Me"], lead: { role: "teacher", names: ["Tomas"] } }).slice(-2)).toEqual(["simkit lead teacher Tomas", "simkit person Me"]);
    expect(setupCommands({ people: ["Me"], lead: { role: "teacher", names: [] } })).not.toContainEqual(expect.stringMatching(/lead/));
    expect(outfitCommands("Tomas", { chest: 5978665, feet: 1973019 })).toEqual([
      "item replace entity Tomas armor.chest with minecraft:leather_chestplate[dyed_color={rgb:5978665,show_in_tooltip:false}]",
      "item replace entity Tomas armor.feet with minecraft:leather_boots[dyed_color={rgb:1973019,show_in_tooltip:false}]",
    ]);
    expect(outfitCommands("Tomas")).toEqual(["head", "chest", "legs", "feet"].map((s) => `item replace entity Tomas armor.${s} with minecraft:air`));
  });

  it("says in a few words who each role may talk to now", () => {
    const inst = new InstitutionRules(Institution.parse({ roles: { assigned: { Tea: "teacher" }, default: "student" },
      timetable: [{ name: "a", seconds: 60, speech: "hierarchical" }, { name: "b", seconds: 60, speech: { whitelist: { student: ["teacher"], teacher: ["all"] } } }, { name: "c", seconds: 60, speech: { whitelist: {} } }] }), [], () => {});
    inst.presetRoles([{ name: "Tea" }]);
    expect(inst.talkWords("Me")).toBe("free");
    inst.startPeriod(inst.inst.timetable[0]);
    expect([inst.talkWords("Tea"), inst.talkWords("Me")]).toEqual(["everyone", "whisper to teacher only"]);
    inst.startPeriod(inst.inst.timetable[1]);
    expect([inst.talkWords("Tea"), inst.talkWords("Me")]).toEqual(["everyone", "whisper to teacher only"]);
    inst.startPeriod(inst.inst.timetable[2]);
    expect(inst.talkWords("Me")).toBe("silence");
  });
});

describe("a person with the kit", () => {
  it("pays and buys by clicking, through the same bank, records and replies as typing", () => {
    vi.useFakeTimers();
    const s = withPlugin();
    s.people.ready();
    s.clicks.push("Me !pay Tea 3", "Me !buy notes", "Tea !pay Me 9");
    vi.advanceTimersByTime(300);
    expect(s.bank.all()).toEqual({ Tea: 13, Me: 3 });
    expect(s.records.map((r) => r.action)).toEqual([{ action: "pay", player: "Tea", amount: 3 }, { action: "buy", item: "notes" }]);
    // A short reply on the action bar, a purchase's text (and anything longer than a line) in chat.
    expect(s.sent).toContain('title Me actionbar {"text":"You paid Tea 3 coins; you have 7 left.","color":"yellow"}');
    expect(s.sent.filter((c) => c.startsWith("tellraw Me")).at(-1)).toMatch(/You bought notes for 4 coins: lay red first/);
    s.people.end();
  });

  it("is given the kit at ready, with the period's title and compass, home at night, and it is taken back at the end", () => {
    vi.useFakeTimers();
    const s = withPlugin();
    s.people.ready();
    expect(s.sent).toContain("simkit person Me");
    expect(s.events()).toContainEqual(expect.objectContaining({ type: "setup", command: "student kit" }));
    s.inst.startPeriod(s.inst.inst.timetable[0]);
    expect(s.sent).toContain('simkit period {"name":"class","seconds":75,"title":"Class","subtitle":"Go to classroom 1"}');
    expect(s.sent.at(-1)).toBe('simkit state Me {"coins":10,"role":"student","talk":"free","say":true,"period":"class","room":"Classroom 1","target":"classroom-1"}');
    s.inst.startPeriod(s.inst.inst.timetable[1]);
    expect(s.sent.at(-1)).toMatch(/"period":"free".*"target":"dorm-5"/);
    s.log.event({ type: "home", agent: "Me", room: "dorm-5", when: "night-1", at: { x: 12, y: 64, z: 1 } });
    expect(s.sent).toContain('simkit period {"name":"night","seconds":0,"title":"Night","subtitle":"Everyone sleeps in their dorm"}');
    expect(s.sent.at(-1)).toMatch(/"period":"night".*"target":"dorm-5"/);
    s.people.end();
    expect(s.sent.at(-1)).toBe("simkit clear");
  });

  it("rings the bell with the next period, follows a tour, and moves at once only when the run travels so", () => {
    vi.useFakeTimers();
    const s = withPlugin();
    s.people.ready();
    s.inst.startPeriod(s.inst.inst.timetable[1]);
    s.inst.bell(s.inst.inst.timetable[0], 20);
    expect(s.sent).toContain('simkit bell {"next":"class","seconds":20,"title":"Next: Class","subtitle":"Classroom 1 in 0:20"}');
    expect(s.sent.at(-1)).toMatch(/"target":"classroom-1"/);
    s.log.event({ type: "phase", name: "tour-dorm-5" });
    s.log.event({ type: "tour", kind: "stop", room: "dorm-5", stop: 1, of: 2, seconds: 60 });
    expect(s.sent).toContain('simkit period {"name":"tour-dorm-5","seconds":60,"title":"Presentation day","subtitle":"Follow the tour to Dorm 5 (1 of 2)","day":0}');
    s.log.event({ type: "tour", kind: "here", room: "dorm-5", where: "floor 1", text: "This is dorm 5: floor 1." });
    expect(s.sent).toContain('simkit title {"title":"Dorm 5","subtitle":"floor 1"}');
    s.clicks.push("Me !goto dorm-5");
    vi.advanceTimersByTime(300);
    expect(s.sent).toContain('title Me actionbar {"text":"Dorm 5: 1 block away, floor 1. Hold your compass to see the way.","color":"yellow"}');
    expect(s.sent.at(-1)).toMatch(/"target":"dorm-5"/);
    s.inst.startPeriod(s.inst.inst.timetable[0]);
    expect(s.sent.at(-1)).toMatch(/"target":"classroom-1"/);
    s.people.end();
  });

  it("tells the panels' people only what is not on screen: a campus day's World lines in chat, with the kit and without", () => {
    vi.useFakeTimers();
    const names = ["class", "project", "lunch", "assembly", "study"];
    /** One campus day as the run drives it (src/sim/run.ts): each period announced and started, the bell, the night. */
    const day = (s: ReturnType<typeof withPlugin>) => {
      let announced = 0;
      const announce = (text: string) => { if (!s.people.announceSchedule(text)) { announced++; s.sent.push(`tellraw @a ${text}`); } };
      s.people.ready();
      s.inst.inst.timetable.forEach((p, i) => {
        announce(s.inst.announcement(p));
        s.inst.startPeriod(p);
        const next = s.inst.inst.timetable[i + 1];
        if (next) announce(s.inst.bell(next, 25));
      });
      announce("Night falls: day 1 of 3 is over. Everyone goes home to sleep.");
      s.log.event({ type: "home", agent: "Me", room: "dorm-5", when: "night-1", at: { x: 12, y: 64, z: 1 } });
      s.people.end();
      return { chat: s.sent.filter((c) => c.startsWith("tellraw Me")).length + announced, unpacked: s.sent.filter((c) => c.startsWith("simkit unpacked ")) };
    };
    const timetable = names.map((name) => ({ name, seconds: 60 }));
    const before = day(withPlugin({ inst: { timetable }, plugin: false }));
    const after = day(withPlugin({ inst: { timetable } }));
    // Without the kit, as before: the welcome and the brief, each period's announcement and brief, 4 bells, the night, home.
    expect(before.chat).toBe(2 + 5 * 2 + 4 + 1 + 1);
    expect(before.unpacked).toEqual([]);
    // With it, only the welcome is sure to reach chat; the rest goes through the plugin, which drops it for a client with the pack.
    expect(after.chat).toBe(1);
    expect(after.unpacked.filter((c) => c.startsWith("simkit unpacked * "))).toHaveLength(5 + 4 + 1);
    expect(after.unpacked.filter((c) => c.startsWith("simkit unpacked Me "))).toHaveLength(1 + 5);
    expect(after.unpacked[0]).toMatch(/^simkit unpacked Me \["",\{"text":"\[World\] ","color":"gold"\},\{"text":"Your role: student\./);
  });

  it("holds back a public line the rules refuse, refused and logged as a typed one, and tells the panel who one may talk to", () => {
    vi.useFakeTimers();
    const s = withPlugin({ inst: { timetable: [{ name: "class", seconds: 75, speech: "hierarchical" }, { name: "free", seconds: 60 }] } });
    s.people.ready();
    s.inst.startPeriod(s.inst.inst.timetable[0]);
    expect(s.sent.at(-1)).toMatch(/"talk":"whisper to teacher only","say":false/);
    s.clicks.push("Me !say hello all");
    vi.advanceTimersByTime(300);
    expect(s.records.at(-1)).toMatchObject({ name: "Me", action: { action: "say", text: "hello all" }, result: { ok: false } });
    expect(s.events()).toContainEqual(expect.objectContaining({ type: "institution", kind: "refused", agent: "Me" }));
    expect(s.sent.filter((c) => c.startsWith("tellraw Me")).at(-1)).toMatch(/"text":"Not heard: only the teacher speaks to everyone now.*","color":"red"/);
    s.inst.startPeriod(s.inst.inst.timetable[1]);
    expect(s.sent.at(-1)).toMatch(/"talk":"free","say":true/);
    s.people.end();
  });

  it("plays by typing when the server has no plugin, and the log says so", () => {
    const s = withPlugin();
    const people = new PeopleRules({ names: ["Me"], log: s.log, rcon: (c) => (c === "simkit status" ? "Unknown or incomplete command, see below for error" : ""), agentsAt: () => [], record: () => {} });
    people.attach(s.bank, s.inst);
    people.ready();
    expect(s.events()).toContainEqual(expect.objectContaining({ type: "setup", command: "simkit status", output: expect.stringMatching(/^no student kit/) }));
    people.end();
  });
});
