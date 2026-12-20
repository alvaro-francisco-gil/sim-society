// pnpm test:e2e tests/disconnect.e2e.test.ts: needs Docker and the accepted EULA.
import { describe, expect, it } from "vitest";
import { loadEnv } from "../src/env.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import { runInMinecraft } from "../src/sim/minecraft-run.js";
import { Scenario } from "../src/sim/scenario.js";
import { rcon } from "../src/world/minecraft/server.js";
import { baseSnapshot } from "./e2e-world.js";

/** A body the server drops stops the run with an error, instead of the run going on beside it. */
const scenario = Scenario.parse({
  id: "e2e-disconnect",
  description: "One of two agents is kicked mid-run.",
  world: "A field.",
  agents: [{ name: "DropAna", description: "" }, { name: "DropBruno", description: "" }],
  setup: ["time set day", "weather clear"],
  spread: { biome: "minecraft:plains", radius: 3 },
  actions: ["wait"],
  budget: { seconds: 60, stepsPerAgent: 30 },
});

describe("a body dropped by the server", () => {
  it("stops the run with an error naming it", async () => {
    loadEnv();
    let t0 = 0;
    const backend = new ScriptedBackend("waits", () => {
      if (!t0) { t0 = Date.now(); setTimeout(() => rcon("kick DropBruno"), 3000); }
      return '{"action":"wait","seconds":2}';
    });
    await expect(runInMinecraft({ scenario, scenarioSha256: "e2e", backend, label: "e2e", seed: 0, freshWorld: false, snapshot: await baseSnapshot() }))
      .rejects.toThrow(/DropBruno lost its connection to the server/);
    expect(Date.now() - t0).toBeLessThan(20_000); // well before the 60 s budget
  }, 180_000);
});
