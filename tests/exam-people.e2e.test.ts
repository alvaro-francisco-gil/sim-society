// pnpm test:e2e tests/exam-people.e2e.test.ts: needs Docker and the accepted EULA; restores snapshot base and starts the server.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import mineflayer, { type Bot } from "mineflayer";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { here } from "../src/world/minecraft/which.js";
import { Vec3 } from "vec3";
import type { ExamAnalysis } from "../src/analysis/exam.js";
import { loadEnv } from "../src/env.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import { Exam, examSkill } from "../src/sim/exam.js";
import type { RunEvent } from "../src/sim/log.js";
import { runInMinecraft } from "../src/sim/minecraft-run.js";
import { Scenario } from "../src/sim/scenario.js";
import { EXAM_Y } from "../src/world/minecraft/exam-room.js";
import { rcon, restore } from "../src/world/minecraft/server.js";
import { baseSnapshot } from "./e2e-world.js";

/**
 * A person at two exams, with no grounds in the run: a plain Mineflayer bot stands in for a real client. In the first it
 * lays the whole pattern, talks, and digs at the floor and the wall; in the second it leaves, and comes back after it.
 */
const scenario = Scenario.parse({
  id: "e2e-exam-people", description: "A person takes the exam.", world: "A field.",
  agents: ["ExTomas", "ExAna"].map((name) => ({ name, description: "" })),
  humans: ["Guest"], humanJoinSeconds: 20,
  setup: ["time set day", "gamerule doDaylightCycle false", "weather clear"],
  afterPlacement: ["clear Guest", "give Guest oak_log 5", "give Guest wooden_pickaxe[damage=7] 1", "item replace entity Guest armor.chest with leather_chestplate[dyed_color=5978665]"],
  spread: { biome: "minecraft:plains", radius: 2 },
  actions: ["say", "wait"],
  institution: { roles: { assigned: { ExTomas: "teacher" }, default: "student" }, timetable: [{ name: "class", seconds: 10 }, { name: "after", seconds: 10 }] },
  days: { count: 2, dayMinutes: 20 / 60 },
  exam: { seed: 3, seconds: 25, eachDay: true, after: false },
  budget: { seconds: 150, stepsPerAgent: 60 }, actionTimeoutSeconds: 15,
});

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const join1 = async (username = "Guest") => {
  const bot = mineflayer.createBot({ username, host: "127.0.0.1", port: here().port, version: "1.21.1", auth: "offline" });
  await new Promise<void>((r) => bot.once("spawn", () => r()));
  return bot;
};
const y = () => Number(/\[(-?[\d.]+)d, (-?[\d.]+)d/.exec(rcon("data get entity Guest Pos"))?.[2] ?? NaN);
/** Until the person is high over the field, or down on it. */
const until = async (up: boolean) => { for (let i = 0; i < 1200; i++) { const h = y(); if (up ? h > EXAM_Y : h < EXAM_Y - 100) return; await wait(100); } throw new Error(`never ${up ? "up" : "down"}`); };
/** Stack by stack: the whole inventory in one reply is cut short. The kit's book and compass aside. */
const things = () => Array.from({ length: 8 }, (_, i) => rcon(`data get entity Guest Inventory[${i}]`)).filter((s) => s.includes("id:") && !/book|compass/.test(s)).map((s) => s.replace(/^.*entity data: /, "")).sort();

describe("a person takes the exam", () => {
  let guest: Bot, events: RunEvent[], exam: ExamAnalysis, dir: string;
  const seen: Record<string, unknown> = {};

  const play = async () => {
    const { pattern } = examSkill(Exam.parse(scenario.exam));
    await until(true);
    await wait(2500);
    seen.mode = guest.game.gameMode;
    seen.held = [...new Set(guest.inventory.items().map((i) => i.name))].filter((n) => n.endsWith("_wool")).sort();
    const me = guest.entity.position.floored(), yaw = guest.entity.yaw;
    seen.facesPad = Math.abs(Math.cos(yaw) - 1) < 0.1; // mineflayer's 0: north
    const onlooker = await join1("Onlooker"), read: string[] = [];
    onlooker.on("messagestr", (m) => { read.push(m); });
    guest.chat("blue comes first");
    guest.chat("!blue then green");
    const strip = guest.findBlocks({ matching: guest.registry.blocksByName.smooth_stone.id, maxDistance: 12, count: 20 }).sort((a, b) => a.x - b.x);
    seen.strip = strip.length;
    for (const [i, at] of strip.entries()) {
      await guest.equip(guest.inventory.items().find((it) => it.name === pattern[i])!, "hand");
      await guest.placeBlock(guest.blockAt(at)!, new Vec3(0, 1, 0));
    }
    const floor = me.offset(0, -1, 0), wall = guest.findBlock({ matching: guest.registry.blocksByName.smooth_quartz.id, maxDistance: 5 })!;
    for (const b of [guest.blockAt(floor)!, wall]) await Promise.race([guest.dig(b, true).catch(() => {}), wait(4000)]);
    await wait(500);
    seen.wall = wall.position;
    seen.whole = [floor, wall.position].map((p) => rcon(`execute if block ${p.x} ${p.y} ${p.z} air`));
    seen.read = read.filter((m) => m.includes("blue"));
    onlooker.quit();
    await until(false);
    await wait(1500);
    seen.after = things();
    seen.y = y();
    // The exam of day 1: gone in the middle of it.
    await until(true);
    await wait(3000);
    guest.quit();
    for (let i = 0; i < 600 && !/No entity/.test(rcon("data get entity Guest Pos")); i++) await wait(100);
    await wait(28_000);
    guest = await join1();
    await until(false);
    await wait(1500);
    seen.back = things();
    // The last exam: gone again, and back only when the run is over.
    await until(true);
    await wait(3000);
    guest.quit();
  };

  beforeAll(async () => {
    loadEnv();
    await restore(await baseSnapshot());
    guest = await join1();
    const playing = play().catch((e) => { seen.error = (e as Error).stack; });
    const run = await runInMinecraft({
      scenario, scenarioSha256: "e2e", label: "e2e", seed: 0, freshWorld: false,
      backend: new ScriptedBackend("people", () => '{"action":"wait","seconds":2}'),
    });
    await playing;
    guest = await join1();
    await wait(1500);
    seen.late = things();
    seen.lateY = y();
    dir = run.dir;
    events = readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    exam = (JSON.parse(readFileSync(join(dir, "analysis.json"), "utf8")) as { exam: ExamAnalysis }).exam;
  }, 600_000);
  afterAll(() => guest?.quit());

  it("on a pad of their own, facing it, with the wool alone and allowed to build", () => {
    expect(seen.error).toBeUndefined();
    expect(seen).toMatchObject({ mode: "survival", held: ["blue_wool", "green_wool", "red_wool", "yellow_wool"], facesPad: true, strip: 9 });
  });

  it("lays the pattern by hand and is scored on it, beside the agents' means", () => {
    expect(exam.students.Guest).toMatchObject({ human: true, exams: { before: { score: 1, exact: true } } });
    expect(exam.means.before).toMatchObject({ n: 1, score: 0 });
  });

  it("cannot dig out, and is not heard", () => {
    expect(seen.whole).toEqual(["Test failed", "Test failed"].map((s) => expect.stringContaining(s)));
    const said = events.findIndex((e) => e.type === "action" && e.human && (e.action as { text?: string }).text === "blue comes first");
    expect(said).toBeGreaterThan(0);
    expect(events[said + 1]).toMatchObject({ ok: false, message: "an exam is on, and nobody may talk" });
    expect(JSON.stringify(events.filter((e) => e.type === "observation" && !e.human))).not.toContain("blue comes first");
    expect(seen.read).toEqual([]);
  });

  it("is back on the ground with their things, wear and dye included, also after leaving in the middle of one", () => {
    expect(seen.y).toBeLessThan(EXAM_Y - 100);
    const all = (seen.after as string[]).join("\n");
    for (const what of ["oak_log", "count: 5", "damage\": 7", "5978665"]) expect(all).toContain(what);
    expect(all).not.toContain("wool");
    expect(seen.back).toEqual(seen.after);
    expect(events.filter((e) => e.exam === "owed").map((e) => e.agent)).toEqual(["Guest", "Guest"]);
  });

  it("back only after the run, still gets their place and things", () => {
    // The kit is gone with the run; its book and compass were theirs as the exam began.
    expect(seen.late).toEqual(seen.after);
    expect(seen.lateY).toBeLessThan(EXAM_Y - 100);
  });

  it("left at a pad by a run that was killed, is sent back as the next run clears the kit", async () => {
    const [x, , z] = /\[(.*)\]/.exec(rcon("data get entity Guest Pos"))![1].split(", ").map(parseFloat);
    rcon("simkit exam on");
    expect(rcon(`simkit exam seat Guest ${x} ${EXAM_Y} ${z} 9 red_wool`)).toMatch(/^ok/);
    expect(things().join()).toContain("red_wool");
    rcon("simkit clear");
    await wait(500);
    expect(things()).toEqual(seen.after);
    expect(y()).toBeLessThan(EXAM_Y - 100);
  });

  it("leaves nothing in the sky", () => {
    expect(events.some((e) => e.exam === "pads removed")).toBe(true);
    const { x, y: h, z } = seen.wall as Vec3;
    rcon(`forceload add ${x} ${z}`);
    try { expect(rcon(`execute if block ${x} ${h} ${z} air`)).toMatch(/passed/); } finally { rcon(`forceload remove ${x} ${z}`); }
  });
});
