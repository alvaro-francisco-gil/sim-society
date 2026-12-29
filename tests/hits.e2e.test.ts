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

/** A person (a plain Mineflayer bot) hits an agent with one agent watching, one turned away close by and one far off. */
const scenario = Scenario.parse({
  id: "e2e-hits",
  description: "A person hits HitAna: HitBruno watches, HitCarla is turned away beside them, HitDiego is far off.",
  world: "A field.",
  agents: ["HitAna", "HitBruno", "HitCarla", "HitDiego"].map((name) => ({ name, description: "" })),
  humans: ["Guest"],
  humanJoinSeconds: 20,
  setup: ["time set day", "weather clear"],
  spread: { biome: "minecraft:plains", radius: 3 },
  budget: { seconds: 30, stepsPerAgent: 12 },
  actionTimeoutSeconds: 10,
});

describe("a hit by a person", () => {
  let guest: Bot;
  let events: RunEvent[];

  beforeAll(async () => {
    loadEnv();
    await restore(await baseSnapshot());
    guest = mineflayer.createBot({ username: "Guest", host: "127.0.0.1", port: here().port, version: "1.21.1", auth: "offline" });
    await new Promise<void>((r) => guest.once("spawn", () => r()));
    guest.once("forcedMove", () => { setTimeout(() => {
      // Everyone where the test wants them, then one hit. A body keeps facing where its client says (a tp's facing is
      // undone at its next tick), and a body that has not turned faces south (+z): Bruno north of Ana faces her,
      // Carla south of her faces away.
      rcon("execute at HitAna run tp Guest ~1.5 ~ ~ facing entity HitAna feet");
      rcon("execute at HitAna run tp HitBruno ~ ~ ~-6");
      rcon("execute at HitAna run tp HitCarla ~ ~ ~5");
      rcon("execute at HitAna run tp HitDiego ~ ~ ~40");
      setTimeout(() => { const ana = guest.players.HitAna?.entity; if (ana) guest.attack(ana); }, 2000);
    }, 5000); });
    const backend = new ScriptedBackend("hits", () => '{"action":"wait","seconds":2}');
    const run = await runInMinecraft({ scenario, scenarioSha256: "e2e", backend, label: "e2e", seed: 0, freshWorld: false });
    events = readFileSync(join(run.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  });
  afterAll(() => guest?.quit());

  it("logs one hit, with who felt, saw and heard it, and nobody far off", () => {
    const hits = events.filter((e) => e.type === "hit");
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ agent: "Guest", victim: "HitAna" });
    const how = Object.fromEntries((hits[0].perceived as { name: string; how: string }[]).map((p) => [p.name, p.how]));
    expect(how).toEqual({ HitAna: "felt", HitBruno: "saw", HitCarla: "heard" });
  });

  it("heads each one's next observation with what it noticed, and judges nothing", () => {
    const hits = (a: string) => events.filter((e) => e.type === "observation" && e.agent === a).flatMap((e) => (e.observation as { hits?: unknown[] }).hits ?? []);
    expect(hits("HitAna")).toContainEqual({ how: "felt", by: "Guest", victim: "HitAna" });
    expect(hits("HitBruno")).toContainEqual({ how: "saw", by: "Guest", victim: "HitAna" });
    expect(hits("HitCarla")).toContainEqual({ how: "heard" });
    expect(hits("HitDiego")).toEqual([]);
    expect(events.some((e) => e.type === "institution" && e.kind === "refused")).toBe(false);
  });
});
