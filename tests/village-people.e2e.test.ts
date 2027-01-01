// pnpm test:e2e tests/village-people.e2e.test.ts: needs Docker and the accepted EULA; restores snapshot base and starts the server.
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import mineflayer, { type Bot } from "mineflayer";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { env, loadEnv, simHome } from "../src/env.js";
import { CallCapReached } from "../src/llm/call-cap.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import type { RunEvent } from "../src/sim/log.js";
import type { MinecraftRunResult } from "../src/sim/minecraft-run.js";
import { Scenario } from "../src/sim/scenario.js";
import { liveOn, readVillage } from "../src/sim/village-run.js";
import type { Village } from "../src/sim/village.js";
import { dropSnapshot, health, listSnapshots, rcon } from "../src/world/minecraft/server.js";
import { here } from "../src/world/minecraft/which.js";
import { baseSnapshot } from "./e2e-world.js";

const ID = `e2e-guests-${process.env.SIM_SERVER ?? 1}`;
const base = Scenario.parse({
  id: "e2e-guests", description: "A person plays in a village: a villager dies and is back at sunrise, and the calls run out.", world: "Open land.",
  agents: [{ name: "GvAna", age: 30, description: "" }, { name: "GvBea", age: 31, description: "" }], humans: ["Guest"], humanJoinSeconds: 120,
  wild: { days: 1, villages: [{ name: "first", people: ["GvAna", "GvBea"] }] },
  setup: ["time set 11600", "weather clear"], spread: { biome: "minecraft:plains", radius: 4 },
  actions: ["say", "sleep", "wait"], hearing: { sayRadius: 16 }, mind: { memorySteps: 2, stream: {} }, budget: { seconds: 300, stepsPerAgent: 400 }, actionTimeoutSeconds: 30,
});
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
function clean(): void {
  for (const n of listSnapshots()) if (n.startsWith(`${ID}-`)) dropSnapshot(n);
  for (const p of [join(simHome(), "villages", `${ID}.json`), join(simHome(), "lives", ID)]) if (existsSync(p)) rmSync(p, { recursive: true });
}

describe("a village people play in", () => {
  let village: Village, runs: MinecraftRunResult[], log: RunEvent[], guest: Bot, atSunrise: Village | undefined, back: { x: number; y: number; z: number }, stayed = false, mode = "";
  const prompts: string[] = [];
  beforeAll(async () => {
    loadEnv();
    clean();
    let spent = false, started = () => {};
    const begun = new Promise<void>((ok) => { started = ok; });
    const backend = new ScriptedBackend("guests", (req) => {
      if (spent) throw new CallCapReached("the cap is spent");
      started();
      const seen = req.messages.at(-1)!.content;
      prompts.push(seen);
      return /it is night/.test(seen) ? '{"action":"sleep"}' : '{"action":"wait","seconds":2}';
    });
    const lived = liveOn({ base, id: ID, days: 5, chapterDays: 1, seed: 0, world: await baseSnapshot(), backend, label: "e2e" });
    const until = async (f: () => boolean) => { for (let i = 0; i < 240; i++) { try { if (f()) return; } catch { /* not yet */ } await sleep(1000); } throw new Error(`waited in vain: ${f}`); };
    const play = (async () => {
      await until(() => health() === "healthy" && /GvBea/.test(rcon("list")));
      guest = mineflayer.createBot({ username: "Guest", host: "127.0.0.1", port: here().port, version: env("MINECRAFT_VERSION", "1.21.1"), auth: "offline" });
      guest.on("error", () => {});
      await begun;
      await sleep(5000);
      guest.chat("hello, where is the wheat?");
      await sleep(3000);
      rcon("kill GvAna");
      await sleep(3000);
      mode = rcon("data get entity GvAna playerGameType");
      await until(() => !!readVillage(ID)?.chapters.length);
      atSunrise = readVillage(ID);
      stayed = /Guest/.test(rcon("list"));
      const p = /\[(-?[\d.]+)d, (-?[\d.]+)d, (-?[\d.]+)d\]/.exec(rcon("data get entity GvAna Pos"))!;
      back = { x: Number(p[1]), y: Number(p[2]), z: Number(p[3]) };
      await sleep(6000);
      spent = true;
      await sleep(6000);
      rcon("time set 47990");
    })();
    [{ village, runs }] = await Promise.all([lived, play]);
    log = readFileSync(join(runs[0].dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as RunEvent);
  });
  afterAll(() => { guest?.quit(); clean(); });
  const world = (kind: string) => log.filter((e) => e.type === "world" && e.wild === kind);

  it("tells one villager that a guest came, and one that it waits for an answer", () => {
    expect(prompts.some((p) => /Guest has just come/.test(p))).toBe(true);
    expect(prompts.some((p) => /Guest has said to you: "hello, where is the wheat\?"/.test(p))).toBe(true);
  });
  it("brings one who died back to the door at sunrise, hungry, and it remembers", () => {
    expect(mode).toMatch(/: 3/);
    expect(world("death")).toEqual([]);
    expect([world("fell").map((e) => e.agent), world("returned").map((e) => e.agent)]).toEqual([["GvAna"], ["GvAna"]]);
    expect(Math.hypot(back.x - village.door!.x, back.z - village.door!.z)).toBeLessThan(6);
    expect(Math.abs(back.y - village.door!.y)).toBeLessThan(3);
    expect(prompts.some((p) => /you died yesterday: GvAna/.test(p))).toBe(true);
    const food = log.filter((e) => e.type === "observation" && e.agent === "GvAna").at(-1)!.observation as { food: number };
    expect(food.food).toBeLessThan(16);
  });
  it("is saved at the sunrise, with nobody sent off", () => {
    expect(stayed).toBe(true);
    expect(atSunrise!.chapters).toMatchObject([{ from: 1, to: 1, snapshot: `${ID}-day-2` }]);
    expect(world("saved").map((e) => e.day)).toEqual([2]);
  });
  it("closes at the next sunrise once the calls are spent, as one chapter", () => {
    expect(world("spent")).toHaveLength(1);
    expect(runs).toHaveLength(1);
    expect(village.chapters).toMatchObject([{ from: 1, to: 2, snapshot: `${ID}-day-3` }]);
    expect(listSnapshots().filter((n) => n.startsWith(`${ID}-`))).toEqual([`${ID}-day-3`]);
    expect(village.people.every((p) => !p.died)).toBe(true);
  });
});
