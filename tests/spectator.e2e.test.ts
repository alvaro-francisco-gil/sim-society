// pnpm test:e2e: needs Docker and the accepted EULA; restores snapshot base and starts the server.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import mineflayer, { type Bot } from "mineflayer";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { here } from "../src/world/minecraft/which.js";
import { loadEnv } from "../src/env.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import type { RunEvent } from "../src/sim/log.js";
import { runInMinecraft } from "../src/sim/minecraft-run.js";
import { Scenario } from "../src/sim/scenario.js";
import { rcon, restore } from "../src/world/minecraft/server.js";
import { baseSnapshot } from "./e2e-world.js";

/** A person watching a run as a spectator: placement leaves them where they are, and agents do not see them. */
const scenario = Scenario.parse({
  id: "e2e-spectator",
  description: "Two agents wait while a spectator watches from among them.",
  world: "A field.",
  agents: [{ name: "SpecAna", description: "" }, { name: "SpecBruno", description: "" }],
  setup: ["time set day", "weather clear"],
  // After placement the spectator joins the agents, so being near them is what is tested.
  afterPlacement: ["tp Watcher SpecAna"],
  spread: { biome: "minecraft:plains", radius: 3 },
  budget: { seconds: 20, stepsPerAgent: 4 },
  actionTimeoutSeconds: 10,
});

describe("a spectator during a run", () => {
  let watcher: Bot;
  let events: RunEvent[];

  beforeAll(async () => {
    loadEnv();
    await restore(await baseSnapshot());
    watcher = mineflayer.createBot({ username: "Watcher", host: "127.0.0.1", port: here().port, version: "1.21.1", auth: "offline" });
    await new Promise<void>((r) => watcher.once("spawn", () => r()));
    rcon("gamemode spectator Watcher");
    rcon("tp Watcher 500 120 500");
    await new Promise((r) => setTimeout(r, 1500));
    const backend = new ScriptedBackend("spectator", () => '{"action":"wait","seconds":2}');
    const run = await runInMinecraft({ scenario, scenarioSha256: "e2e", backend, label: "e2e", seed: 0, freshWorld: false });
    events = readFileSync(join(run.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  });
  afterAll(() => watcher?.quit());

  it("is not moved by placement", () => {
    const spread = events.find((e) => e.type === "setup" && String(e.command).startsWith("spreadplayers"));
    expect(String(spread?.output)).toMatch(/^Spread 2 player\(s\)/); // the agents, not the spectator
  });

  it("stays a spectator", () => {
    expect(rcon("data get entity Watcher playerGameType")).toMatch(/3$/);
  });

  it("is not among the players agents see, though it stands among them", () => {
    const seen = events.filter((e) => e.type === "observation")
      .flatMap((e) => (e.observation as { nearbyPlayers: { name: string }[] }).nearbyPlayers.map((p) => p.name));
    expect(seen).toContain(scenario.agents[1].name);
    expect(seen).not.toContain("Watcher");
  });
});
