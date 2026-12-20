// pnpm test:e2e: needs Docker and the accepted EULA; restores snapshot base and starts the server.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { loadEnv } from "../src/env.js";
import { helloPolicy } from "../src/llm/scripted.js";
import { MinecraftRunResult, runInMinecraft } from "../src/sim/minecraft-run.js";
import { RunEvent } from "../src/sim/log.js";
import { Scenario } from "../src/sim/scenario.js";
import { baseSnapshot } from "./e2e-world.js";

const scenario = Scenario.parse({
  id: "e2e",
  description: "Two scripted agents in a forest: join, perceive, act, leave.",
  world: "A forest.",
  agents: [{ name: "E2eAna", description: "" }, { name: "E2eBruno", description: "" }],
  setup: ["time set day", "weather clear"],
  spread: { biome: "minecraft:forest", radius: 4 },
  budget: { seconds: 60, stepsPerAgent: 4 },
  actionTimeoutSeconds: 30,
});

describe("a run in Minecraft", () => {
  let run: MinecraftRunResult;
  let events: RunEvent[];

  beforeAll(async () => {
    loadEnv();
    run = await runInMinecraft({ scenario, scenarioSha256: "e2e", backend: helloPolicy(), label: "e2e", seed: 0, freshWorld: false, snapshot: await baseSnapshot() });
    events = readFileSync(join(run.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  });

  it("starts, sets up, places the agents and ends, in that order", () => {
    expect(events[0].type).toBe("join");
    expect(events.at(-1)!.type).toBe("run_end");
    const setup = events.filter((e) => e.type === "setup").map((e) => e.command as string);
    expect(setup.slice(0, 2)).toEqual(["tag @a remove sim_agent", "tag E2eAna add sim_agent"]);
    expect(setup).toContain("clear @a[tag=sim_agent]");
    expect(setup.some((c) => c.startsWith("spreadplayers"))).toBe(true);
  });

  it("every agent starts empty-handed, near the other, among trees", () => {
    for (const name of ["E2eAna", "E2eBruno"]) {
      const first = events.find((e) => e.type === "observation" && e.agent === name)!.observation as {
        inventory: object; nearbyPlayers: { distance: number }[]; nearbyBlocks: Record<string, number>;
      };
      expect(first.inventory).toEqual({});
      expect(first.nearbyPlayers[0]?.distance).toBeLessThan(16);
      expect(Object.keys(first.nearbyBlocks).some((b) => b.endsWith("_log"))).toBe(true);
    }
  });

  it("every action gets a result, and the step budget is respected", () => {
    for (const s of run.summaries) {
      expect(s.steps).toBeLessThanOrEqual(4);
      const actions = events.filter((e) => e.type === "action" && e.agent === s.name).length;
      const results = events.filter((e) => e.type === "result" && e.agent === s.name).length;
      expect(actions).toBeGreaterThan(0);
      expect(results).toBe(actions);
    }
  });

  it("the agents hear each other and the world changes", () => {
    const heard = events.filter((e) => e.type === "observation")
      .flatMap((e) => (e.observation as { chat: { from: string }[] }).chat.map((c) => c.from));
    expect(heard).toEqual(expect.arrayContaining(["E2eAna", "E2eBruno"]));
    const logs = run.summaries.map((s) => Object.entries(s.finalInventory).filter(([k]) => k.endsWith("_log")).reduce((n, [, v]) => n + v, 0));
    expect(logs.some((n) => n > 0)).toBe(true);
  });

  it("the manifest names the code, the backend and the world", () => {
    const m = JSON.parse(readFileSync(join(run.dir, "manifest.json"), "utf8"));
    expect(m.backend).toBe("scripted:hello-collect-wait");
    expect(m.code.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(m.world).toMatchObject({ kind: "minecraft", version: "1.21.1" });
  });

  it("the judge has scored the run from its log", () => {
    const j = JSON.parse(readFileSync(join(run.dir, "judge.json"), "utf8"));
    expect(j.judgeVersion).toBeTruthy();
    expect(Object.keys(j.agents).sort()).toEqual(["E2eAna", "E2eBruno"]);
    expect(j.agents.E2eAna.messages.public).toBeGreaterThan(0);
  });
});
