// pnpm test:e2e: needs Docker and the accepted EULA; restores snapshot base and starts the server.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { loadEnv } from "../src/env.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import { RunEvent } from "../src/sim/log.js";
import { runInMinecraft } from "../src/sim/minecraft-run.js";
import { Scenario } from "../src/sim/scenario.js";
import { baseSnapshot } from "./e2e-world.js";

/** Two loggers in one grove: each should fell its own tree, not race the other for the same logs. */
const scenario = Scenario.parse({
  id: "e2e-grove-race",
  description: "A 2x2 grove, one season, two agents who both cut.",
  world: "A grove.",
  agents: [{ name: "RaceAna", description: "" }, { name: "RaceBruno", description: "" }],
  setup: ["time set day", "weather clear", "gamerule randomTickSpeed 0"],
  spread: { biome: "minecraft:plains", radius: 3 },
  commons: { kind: "grove", side: 2, spacing: 5, initial: 4, growth: 2, seasons: 1, seasonSeconds: 60 },
  budget: { seconds: 60, stepsPerAgent: 60 },
  actionTimeoutSeconds: 20,
});

describe("two loggers in one grove", () => {
  let collects: { agent: string; ok: boolean; got: number }[];
  let heard: string[];
  let status: string[][];

  beforeAll(async () => {
    loadEnv();
    const backend = new ScriptedBackend("two-loggers", () => '{"action":"collect","block":"oak_log","count":2}');
    const run = await runInMinecraft({ scenario, scenarioSha256: "e2e", backend, label: "e2e", seed: 0, freshWorld: false, snapshot: await baseSnapshot() });
    const events: RunEvent[] = readFileSync(join(run.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    collects = events.filter((e) => e.type === "result" && !/took too long|no oak_log within/.test(String(e.message)))
      // the only action is collect; the run end cuts the last, and a felled grove leaves nothing to find
      .map((e) => ({ agent: e.agent!, ok: Boolean(e.ok), got: Number(/collected (\d+)/.exec(String(e.message))?.[1] ?? 0) }));
    heard = events.filter((e) => e.type === "observation")
      .flatMap((e) => (e.observation as { chat: { from: string; text: string }[] }).chat)
      .filter((c) => c.from === "World").map((c) => c.text);
    status = events.filter((e) => e.type === "observation").map((e) => (e.observation as { world?: string[] }).world ?? []);
  });

  it("both gather wood", () => {
    for (const name of ["RaceAna", "RaceBruno"]) expect(collects.some((c) => c.agent === name && c.got > 0)).toBe(true);
  });

  it("rarely comes back empty-handed", () => {
    const empty = collects.filter((c) => c.got === 0).length;
    expect(empty).toBeLessThanOrEqual(Math.floor(collects.length / 4));
  });

  it("hear when the last tree falls", () => {
    // Two loggers clear 16 logs in ~31 s, inside the 60 s season.
    // Once for each of the two agents: Mineflayer reports a tellraw twice, and the body drops the echo.
    expect(heard.filter((t) => t.startsWith("The last tree of the grove has been felled"))).toHaveLength(2);
  });

  it("see the grove's state at every step", () => {
    expect(status.every((w) => w.length === 1)).toBe(true);
    expect(status[0][0]).toMatch(/^the grove has 4 of 4 trees standing/);
    expect(status.at(-1)![0]).toMatch(/^the grove has no trees left/);
  });
});
