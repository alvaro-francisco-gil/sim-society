// pnpm test:e2e: needs Docker and the accepted EULA; restores snapshot base and starts the server.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import mineflayer, { type Bot } from "mineflayer";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { here } from "../src/world/minecraft/which.js";
import { loadEnv } from "../src/env.js";
import { judgeRun } from "../src/judge/metrics.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import type { RunEvent } from "../src/sim/log.js";
import { runInMinecraft } from "../src/sim/minecraft-run.js";
import { Scenario } from "../src/sim/scenario.js";
import { rcon, restore } from "../src/world/minecraft/server.js";
import { baseSnapshot } from "./e2e-world.js";

/** A person in a run: a plain Mineflayer bot stands in for someone on a real client. */
const scenario = Scenario.parse({
  id: "e2e-humans",
  description: "Two agents wait while a person walks among them, talks, whispers and picks something up.",
  world: "A field.",
  agents: [{ name: "HumAna", description: "" }, { name: "HumBruno", description: "" }],
  humans: ["Guest"],
  humanJoinSeconds: 20,
  setup: ["time set day", "weather clear"],
  spread: { biome: "minecraft:plains", radius: 3 },
  budget: { seconds: 24, stepsPerAgent: 10 },
  actionTimeoutSeconds: 10,
});

describe("a person in a run", () => {
  let guest: Bot;
  let dir: string;
  let events: RunEvent[];

  beforeAll(async () => {
    loadEnv();
    await restore(await baseSnapshot());
    guest = mineflayer.createBot({ username: "Guest", host: "127.0.0.1", port: here().port, version: "1.21.1", auth: "offline" });
    await new Promise<void>((r) => guest.once("spawn", () => r()));
    rcon("tp Guest 500 120 500"); // far away: placement must bring the person to the agents
    await new Promise((r) => setTimeout(r, 1500)); // that move arrives before waiting for the next
    // Once placed with the agents, the person talks, whispers and picks up three apples.
    guest.once("forcedMove", () => { setTimeout(() => {
      guest.chat("hello everyone, I am new here");
      setTimeout(() => { guest.whisper("HumAna", "psst, only for you"); }, 1500);
      setTimeout(() => { rcon('execute at Guest run summon item ~ ~1 ~ {Item:{id:"minecraft:apple",count:3}}'); }, 3000);
    }, 5000); });
    const backend = new ScriptedBackend("humans", () => '{"action":"wait","seconds":2}');
    const run = await runInMinecraft({ scenario, scenarioSha256: "e2e", backend, label: "e2e", seed: 0, freshWorld: false });
    dir = run.dir;
    events = readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  });
  afterAll(() => guest?.quit());

  it("places the person with the agents", () => {
    const spread = events.find((e) => e.type === "setup" && String(e.command).startsWith("spreadplayers"));
    expect(String(spread?.output)).toMatch(/^Spread 3 player\(s\)/);
  });

  it("logs the person like an agent, marked human", () => {
    const mine = events.filter((e) => e.agent === "Guest");
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.every((e) => e.human === true)).toBe(true);
    expect(mine.filter((e) => e.type === "observation").length).toBeGreaterThan(3);
    const acts = mine.filter((e) => e.type === "action").map((e) => e.action as { action: string; player?: string; item?: string; count?: number });
    expect(acts).toContainEqual(expect.objectContaining({ action: "say", text: "hello everyone, I am new here" }));
    expect(acts).toContainEqual(expect.objectContaining({ action: "whisper", player: "HumAna" }));
    expect(acts).toContainEqual(expect.objectContaining({ action: "pick_up", item: "apple", count: 3 }));
  });

  it("is heard and seen by the agents", () => {
    const heard = events.filter((e) => e.type === "observation" && e.agent === "HumAna")
      .flatMap((e) => (e.observation as { chat: { from: string; private?: boolean }[] }).chat);
    expect(heard).toContainEqual(expect.objectContaining({ from: "Guest" }));
    expect(heard).toContainEqual(expect.objectContaining({ from: "Guest", private: true }));
  });

  it("is graded by the judge as the agents are", () => {
    const summary = JSON.parse(readFileSync(join(dir, "summary.json"), "utf8"));
    expect(summary.agents.find((a: { name: string }) => a.name === "Guest")).toMatchObject({ human: true, finalInventory: { apple: 3 } });
    const j = judgeRun(dir);
    expect(j.agents.Guest).toMatchObject({ messages: { public: 1, private: 1 }, finalItems: 3 });
    expect(j.agents.Guest.steps).toBeGreaterThan(3);
    expect(Object.keys(j.copresence).some((k) => k.includes("Guest"))).toBe(true);
    expect(j.conversation["Guest>HumAna"]).toBeGreaterThan(0);
  });
});
