// pnpm test:e2e: needs Docker and the accepted EULA; restores snapshot base and starts the server.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { loadEnv } from "../src/env.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import type { RunEvent } from "../src/sim/log.js";
import { runInMinecraft } from "../src/sim/minecraft-run.js";
import { Scenario } from "../src/sim/scenario.js";
import { restore } from "../src/world/minecraft/server.js";
import { baseSnapshot } from "./e2e-world.js";

/** Money in Minecraft: engine-side, so a pay within reach goes through and one from afar does not. */
const scenario = Scenario.parse({
  id: "e2e-economy",
  description: "One agent pays another who stands near, then one who is far.",
  world: "A field.",
  agents: [{ name: "PayAna", description: "" }, { name: "PayBruno", description: "" }, { name: "PayCarla", description: "" }],
  setup: ["time set day", "weather clear"],
  spread: { biome: "minecraft:plains", radius: 3 },
  afterPlacement: ["tp PayBruno PayAna", "execute at PayAna run tp PayCarla ~40 ~ ~"],
  actions: ["wait"],
  economy: { start: { PayAna: 10 }, pay: { radius: 6 } },
  budget: { seconds: 20, stepsPerAgent: 3 },
  actionTimeoutSeconds: 10,
});

describe("paying in Minecraft", () => {
  let events: RunEvent[];
  let economy: { balances: Record<string, number> };

  beforeAll(async () => {
    loadEnv();
    await restore(await baseSnapshot());
    const backend = new ScriptedBackend("pay", (req) => {
      const me = /You are (\w+)/.exec(req.system)![1];
      if (me !== "PayAna") return '{"action":"wait","seconds":3}';
      return req.messages.length <= 1 ? '{"action":"pay","player":"PayBruno","amount":4}' : '{"action":"pay","player":"PayCarla","amount":4}';
    });
    const run = await runInMinecraft({ scenario, scenarioSha256: "e2e", backend, label: "e2e", seed: 0, freshWorld: false });
    events = readFileSync(join(run.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    economy = JSON.parse(readFileSync(join(run.dir, "economy.json"), "utf8"));
  });

  it("pays the agent within reach, and refuses the one 40 blocks away", () => {
    const results = events.filter((e) => e.type === "result" && e.agent === "PayAna").map((e) => String(e.message));
    expect(results[0]).toBe("you paid PayBruno 4 coins; you have 6 left");
    expect(results.slice(1).every((m) => /PayCarla is not close enough/.test(m))).toBe(true);
    expect(economy.balances).toEqual({ PayAna: 6, PayBruno: 4, PayCarla: 0 });
  });

  it("tells the one paid, in their next observation", () => {
    const seen = events.filter((e) => e.type === "observation" && e.agent === "PayBruno").map((e) => String((e.observation as { purse?: string }).purse));
    expect(seen.some((p) => p.includes("PayAna paid you 4 coins."))).toBe(true);
  });
});
