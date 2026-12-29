// pnpm test:e2e tests/wild-people.e2e.test.ts: needs Docker and the accepted EULA; restores snapshot base and starts the server.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import mineflayer, { type Bot } from "mineflayer";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { here } from "../src/world/minecraft/which.js";
import { env, loadEnv } from "../src/env.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import type { RunEvent } from "../src/sim/log.js";
import { runInMinecraft } from "../src/sim/minecraft-run.js";
import { Scenario } from "../src/sim/scenario.js";
import { health, rcon } from "../src/world/minecraft/server.js";
import { baseSnapshot } from "./e2e-world.js";

const scenario = Scenario.parse({
  id: "e2e-wild-people", description: "Two people play in the open world; one comes late, and dies.", world: "Open land.",
  agents: [{ name: "WpAna", description: "" }], humans: ["Guest", "Later"], humanJoinSeconds: 120,
  wild: { days: 1, appetite: 12, villages: [{ name: "first", people: ["WpAna"] }] },
  setup: ["time set 1000", "weather clear"], spread: { biome: "minecraft:plains", radius: 4 },
  actions: ["say", "wait"], hearing: { sayRadius: 16 }, budget: { seconds: 60, stepsPerAgent: 200 },
});
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("people playing in the open world", () => {
  let log: RunEvent[], bed = "", back: { x: number; z: number } | undefined;
  const bots: Bot[] = [], prompts: string[] = [];
  const join_ = async (username: string): Promise<Bot> => {
    const bot = mineflayer.createBot({ username, host: "127.0.0.1", port: here().port, version: env("MINECRAFT_VERSION", "1.21.1"), auth: "offline" });
    bot.on("error", () => {});
    bots.push(bot);
    await new Promise<void>((ok) => bot.once("spawn", () => ok()));
    return bot;
  };
  beforeAll(async () => {
    loadEnv();
    const snapshot = await baseSnapshot();
    let started = () => {};
    const begun = new Promise<void>((ok) => { started = ok; });
    const backend = new ScriptedBackend("wild-people", (req) => { started(); prompts.push(req.messages.at(-1)!.content); return '{"action":"wait","seconds":2}'; });
    const run = runInMinecraft({ scenario, scenarioSha256: "e2e", backend, label: "e2e", seed: 0, freshWorld: false, snapshot });
    const play = (async () => {
      // The agent is in: the world is restored and the server is up.
      for (;;) { try { if (health() === "healthy" && /WpAna/.test(rcon("list"))) break; } catch { /* starting */ } await sleep(1000); }
      const guest = await join_("Guest");
      await begun;
      await sleep(6000);
      guest.chat("good morning neighbour, I am Guest");
      const later = await join_("Later");
      await sleep(5000);
      bed = rcon("gamerule playersSleepingPercentage");
      rcon("kill Later");
      await sleep(4000);
      back = { ...later.entity.position };
    })();
    const [{ dir }] = await Promise.all([run, play]);
    log = readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as RunEvent);
  }, 600_000);
  afterAll(() => { for (const b of bots) b.quit(); });

  const door = () => { const m = /tp Later (-?\d+) (-?\d+) (-?\d+)/.exec(String(log.find((e) => e.type === "setup" && /^tp Later /.test(String(e.command)))!.command))!; return { x: Number(m[1]), z: Number(m[3]) }; };
  it("starts with the first, and takes the second in later", () => {
    expect(log.filter((e) => e.type === "world" && e.wild === "arrives").map((e) => e.agent)).toEqual(["Guest", "Later"]);
  });
  it("lets an agent near hear and see them", () => {
    expect(prompts.some((p) => p.includes("good morning neighbour"))).toBe(true);
    expect(log.find((e) => e.type === "action" && e.agent === "Guest")).toMatchObject({ human: true, action: { action: "say" } });
    expect(log.find((e) => e.type === "result" && e.agent === "Guest")).toMatchObject({ heard: expect.arrayContaining(["WpAna"]) });
  });
  it("asks only the agents to sleep", () => { expect(bed).toMatch(/33/); });
  it("brings one who died back to the door, and the world goes on", () => {
    expect(Math.hypot(back!.x - door().x, back!.z - door().z)).toBeLessThan(12);
    expect(log.some((e) => e.type === "world" && e.wild === "death")).toBe(false);
  });
});
