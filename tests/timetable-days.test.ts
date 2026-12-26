import { readFileSync, mkdtempSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pathfinderPkg from "mineflayer-pathfinder";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ScriptedBackend } from "../src/llm/scripted.js";
import { Days } from "../src/sim/days.js";
import { Institution, InstitutionRules, timetablePhases } from "../src/sim/institution.js";
import type { RunEvent } from "../src/sim/log.js";
import { Scenario } from "../src/sim/scenario.js";
import { runInText } from "../src/sim/text-run.js";
import { doorways, placeSchematic, planBoxes } from "../src/world/buildings.js";
import { walkingOnly } from "../src/world/minecraft/body.js";
import { forWalking } from "../src/world/schematic.js";
import { restoreSimHome, TWO_ZONE, writeTwoStorey } from "./schem-fixture.js";

const tt = [{ name: "class", seconds: 20, open: ["campus", "teaching"] }, { name: "free", seconds: 10 }];

describe("a timetable within days", () => {
  it("runs the timetable once a day, the day announced with its first period, a night between days", () => {
    const inst = Institution.parse({ timetable: [{ name: "class", seconds: 20 }, { name: "free", seconds: 10 }] });
    const rules = new InstitutionRules(inst, [], () => {});
    const days = Days.parse({ count: 3, dayMinutes: 0.5 });
    const phases = timetablePhases(rules, ["Ana"], 90, undefined, days)!;
    expect(phases.map((p) => p.name)).toEqual(["class-1", "free-1", "night-1", "class-2", "free-2", "night-2", "class-3", "free-3"]);
    expect(phases[0].opening).toBe("Day 1 of 3 begins. Now: class, for 20 seconds. Anyone may speak to anyone.");
    expect(phases[1].opening).toBe("Now: free, for 10 seconds. Anyone may speak to anyone.");
    expect(phases[2].night).toEqual({ day: 1, of: 3 });
    // The night forgets the recent steps (unless days.keepMemory); within a day they are kept.
    expect(phases.filter((p) => !p.night).map((p) => p.keepMemory)).toEqual([true, true, false, true, false, true]);
  });

  it("checks that the timetable fills the day, does not repeat, and that homes name people and rooms", () => {
    const base = { id: "d", description: "", world: "", agents: [{ name: "Ana", description: "" }], budget: { seconds: 300, stepsPerAgent: 5 } };
    const institution = { timetable: [{ name: "a", seconds: 30 }, { name: "b", seconds: 60 }] };
    expect(() => Scenario.parse({ ...base, days: { count: 2, dayMinutes: 1.5 }, institution })).not.toThrow();
    expect(() => Scenario.parse({ ...base, days: { count: 2, dayMinutes: 2 }, institution })).toThrow(/its periods last 90 s, so dayMinutes is 1.5, not 2/);
    expect(() => Scenario.parse({ ...base, days: { count: 2, dayMinutes: 1.5 }, institution: { ...institution, repeat: true } })).toThrow(/does not repeat/);
    expect(() => Scenario.parse({ ...base, days: { count: 4, dayMinutes: 1.5 }, institution })).toThrow(/4 days of 1.5 minutes need a budget of 360 s/);
    expect(() => Scenario.parse({ ...base, days: { count: 2, dayMinutes: 1.5, homes: { Zed: "dorm-1" } }, institution }))
      .toThrow(/home given to Zed, who is neither[\s\S]*Zed's home dorm-1 is not a named room/);
  });
});

describe("homes", () => {
  const prev = process.env.SIM_HOME;
  let names: string;
  beforeAll(() => { ({ names } = writeTwoStorey()); });
  afterAll(() => restoreSimHome(prev));

  it("in the text twin: everyone starts at home, walks out by day and is moved home as night falls", async () => {
    const scenario = Scenario.parse({
      id: "homes", description: "", world: "A house.", agents: [{ name: "Ana", description: "" }, { name: "Bob", description: "" }],
      actions: ["go_to", "wait"],
      zones: [TWO_ZONE, { name: "teaching", rooms: ["classroom-*"] }, { name: "upstairs", rooms: ["hall"] }],
      buildings: { list: [{ zone: "campus", schematic: "two.schem", names }] },
      days: { count: 2, dayMinutes: 0.5, reflection: false, homes: { Ana: "dorm-1", Bob: "hall" } },
      institution: { timetable: tt },
      budget: { seconds: 60, stepsPerAgent: 40 },
    });
    // Ana tries the hall in class (closed), goes to the classroom, then waits out the day.
    const plan = ['{"action":"go_to_room","room":"hall"}', '{"action":"go_to_room","room":"classroom-1"}'];
    const prompts: string[] = [];
    const ana = new ScriptedBackend("ana", (req, n) => { prompts.push(req.messages.at(-1)!.content); return plan[n] ?? '{"action":"wait","seconds":8}'; });
    const r = await runInText({ scenario, scenarioSha256: "test", backend: new ScriptedBackend("w", () => '{"action":"wait","seconds":8}'), agentBackends: { Ana: ana }, label: "test", seed: 0, runsDir: mkdtempSync(join(tmpdir(), "sim-homes-")) });
    const events: RunEvent[] = readFileSync(join(r.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(events.filter((e) => e.type === "home").map((e) => [e.agent, e.room, e.when])).toEqual([["Ana", "dorm-1", "start"], ["Bob", "hall", "start"], ["Ana", "dorm-1", "night-1"], ["Bob", "hall", "night-1"]]);
    expect(events.filter((e) => e.type === "phase").map((e) => e.name)).toEqual(["class-1", "free-1", "night-1", "class-2", "free-2"]);
    const anaSaw = events.filter((e) => e.type === "observation" && e.agent === "Ana").map((e) => ({ t: e.t as number, ...(e.observation as { place: string; chat: { text: string }[] }) }));
    expect(anaSaw[0].place).toMatch(/^You are in dorm 1, on floor 1/);
    const results = events.filter((e) => e.type === "result" && e.agent === "Ana").map((e) => e.message);
    expect(results.slice(0, 2)).toEqual(["upstairs is closed now (class); you cannot go in", "you are in classroom 1"]);
    // The first look after the night: back in the dorm.
    const night = events.find((e) => e.type === "phase" && e.name === "night-1")!.t as number;
    const morning = anaSaw.find((o) => o.t >= night)!;
    expect(morning.place).toMatch(/^You are in dorm 1, on floor 1/);
    // ... and told why: the night's announcement outlasts the new day's clearing of what was heard.
    expect(morning.chat.map((c) => c.text)).toEqual(["Night falls: day 1 of 2 is over. Everyone goes home to sleep.", expect.stringMatching(/^Day 2 of 2 begins/)]);
    expect(prompts[0]).toContain("Rooms: classroom-1, dorm-1, hall; your home: dorm-1");
  });

  it("a convened role starts each period in its room, the others where they were, and a role nobody has is refused", async () => {
    const make = (convene: string[], timetable: object[] = [{ name: "class", seconds: 20, room: "classroom-1" }, { name: "free", seconds: 10 }]) => Scenario.parse({
      id: "convene", description: "", world: "", agents: [{ name: "Ana", description: "" }, { name: "Bob", description: "" }], actions: ["go_to", "wait"],
      zones: [TWO_ZONE], buildings: { list: [{ zone: "campus", schematic: "two.schem", names }] },
      days: { count: 2, dayMinutes: 0.5, reflection: false, homes: { Ana: "dorm-1", Bob: "hall" } },
      institution: { roles: { assigned: { Ana: "teacher" }, default: "student" }, timetable, convene }, budget: { seconds: 60, stepsPerAgent: 40 },
    });
    const opened = async (convene: string[]) => {
      const r = await runInText({ scenario: make(convene), scenarioSha256: "test", backend: new ScriptedBackend("w", () => '{"action":"wait","seconds":8}'), label: "test", seed: 0, runsDir: mkdtempSync(join(tmpdir(), "sim-convene-")) });
      const events: RunEvent[] = readFileSync(join(r.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
      const place = (who: string, phase: string) => {
        const from = events.findIndex((e) => e.type === "phase" && e.name === phase);
        return (events.slice(from).find((e) => e.type === "observation" && e.agent === who)!.observation as { place: string }).place.split(",")[0];
      };
      return ["Ana", "Bob"].map((who) => ["class-1", "class-2"].map((p) => place(who, p)));
    };
    const [dorm, hall, room] = ["You are in dorm 1", "You are in the hall", "You are in classroom 1"];
    expect(await opened([])).toEqual([[dorm, dorm], [hall, hall]]);
    expect(await opened(["teacher"])).toEqual([[room, room], [hall, hall]]);
    expect(await opened(["*"])).toEqual([[room, room], [room, room]]);
    expect(() => make(["head"])).toThrow(/convene names the role head, which nobody has/);
    expect(() => make(["*"], [{ name: "class", seconds: 30 }])).toThrow(/needs a period with a room/);
  });

  it("a home the run cannot find stops it before anyone acts", async () => {
    const scenario = Scenario.parse({
      id: "homeless", description: "", world: "", agents: [{ name: "Ana", description: "" }],
      zones: [TWO_ZONE], buildings: { describe: false, list: [{ zone: "campus", schematic: "two.schem", names }] },
      days: { count: 1, dayMinutes: 0.5, homes: { Ana: "dorm-1" } }, budget: { seconds: 30, stepsPerAgent: 2 },
    });
    await expect(runInText({ scenario, scenarioSha256: "test", backend: new ScriptedBackend("w", () => '{"action":"wait","seconds":5}'), label: "test", seed: 0, runsDir: mkdtempSync(join(tmpdir(), "sim-homeless-")) }))
      .rejects.toThrow(/Ana's home dorm-1 is not a room of this world/);
  });

  it("schematic doors and gates are left out, so a doorway is an opening", () => {
    expect(forWalking("oak_door[facing=east,half=lower,hinge=left,open=false,powered=false]")).toBe("air");
    expect(forWalking("oak_fence_gate[facing=north,in_wall=false,open=false,powered=false]")).toBe("air");
    expect(forWalking("oak_trapdoor[facing=north,half=bottom,open=false,powered=false,waterlogged=false]")).toContain("oak_trapdoor");
    const b = placeSchematic({ zone: "campus", schematic: "two.schem", names }, TWO_ZONE, 64);
    expect(planBoxes(b).filter((x) => x.block.includes("_door"))).toEqual([]);
    // The rooms are still split where the doors stand in the file.
    expect(b.rooms.find((r) => r.name === "dorm-1")!.doorways).toBe(2);
    expect(doorways([{ x: 0, y: 1, z: 0 }, { x: 1, y: 1, z: 0 }, { x: 5, y: 1, z: 0 }, { x: 5, y: 1, z: 1 }, { x: 9, y: 1, z: 9 }])).toBe(3);
  });
});

describe("walking changes nothing", () => {
  // A fake world for the pathfinder: stone floor at y 0, a glass pane at (1, 1, 0), air elsewhere.
  const req = createRequire(createRequire(import.meta.url).resolve("mineflayer-pathfinder"));
  const registry = req("prismarine-registry")("1.21.1");
  const Block = req("prismarine-block")(registry);
  const blockAt = (p: { x: number; y: number; z: number }) => {
    const b = Block.fromProperties(registry.blocksByName[p.y <= 0 ? "stone" : p.x === 1 && p.z === 0 && p.y === 1 ? "glass_pane" : "air"].id, {}, 0);
    b.position = p;
    return b;
  };
  const at = (x: number, y: number, z: number) => new Vec3(x, y, z);
  const m = walkingOnly(new pathfinderPkg.Movements({ registry, blockAt, inventory: { items: () => [] }, game: { minY: -64, height: 384 } } as unknown as Bot));

  it("neither digs nor builds, and a glass pane is a wall, not a floor", () => {
    expect([m.canDig, m.allow1by1towers, m.scafoldingBlocks, m.allowParkour]).toEqual([false, false, [], false]);
    expect(m.getBlock(at(1, 1, 0), 0, 0, 0)).toMatchObject({ safe: false, physical: false });
    expect(m.getBlock(at(2, 1, 0), 0, 0, 0)).toMatchObject({ safe: true });
    // From (0, 1, 0) eastward: no way through the pane, nor onto it, nor past its corner; around it, yes.
    const next = m.getNeighbors({ x: 0, y: 1, z: 0, remainingBlocks: 0 } as never) as { x: number; y: number; z: number }[];
    expect(next.filter((n) => n.x === 1 && (n.z === 0 || n.z === 1))).toEqual([]);
    expect(next.some((n) => n.x === 0 && n.z === 1)).toBe(true);
  });
});
