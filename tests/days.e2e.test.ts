// pnpm test:e2e: needs Docker and the accepted EULA; restores snapshot base and starts the server.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { loadEnv } from "../src/env.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import type { RunEvent } from "../src/sim/log.js";
import { runInMinecraft } from "../src/sim/minecraft-run.js";
import { Scenario } from "../src/sim/scenario.js";
import { baseSnapshot } from "./e2e-world.js";

/** Two days in Minecraft: the night is announced in chat, notebooks are rewritten, probes asked. */
const scenario = Scenario.parse({
  id: "e2e-days",
  description: "Two villagers, two short days, a night between.",
  world: "A field.",
  agents: [{ name: "DayAna", description: "" }, { name: "DayBruno", description: "" }],
  setup: ["time set day", "weather clear"],
  spread: { biome: "minecraft:plains", radius: 3 },
  actions: ["note", "wait"],
  days: { count: 2, dayMinutes: 0.25 },
  probes: [{ id: "belong", question: "How much do you feel you belong here?", answer: "scale", afterPhases: ["night-1"] }],
  budget: { seconds: 40, stepsPerAgent: 40 },
  actionTimeoutSeconds: 10,
});

describe("days in Minecraft", () => {
  let events: RunEvent[];
  let systems: string[];

  beforeAll(async () => {
    loadEnv();
    systems = [];
    const wrote = new Set<string>();
    const backend = new ScriptedBackend("days", (req) => {
      const me = /You are (\w+)/.exec(req.system)![1];
      const q = String(req.messages.at(-1)?.content ?? "");
      systems.push(req.system);
      if (q.startsWith("Night falls")) return `{"notebook":["${me} rewrote this at night"]}`;
      if (q.startsWith("A short question")) return '{"answer":3,"why":"it is early days"}';
      if (!wrote.has(me)) { wrote.add(me); return `{"action":"note","text":"${me} wrote this on day 1"}`; }
      return '{"action":"wait","seconds":3}';
    });
    const run = await runInMinecraft({ scenario, scenarioSha256: "e2e", backend, label: "e2e", seed: 0, freshWorld: false, snapshot: await baseSnapshot() });
    events = readFileSync(join(run.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  });

  it("runs day 1, a night, day 2", () => {
    expect(events.filter((e) => e.type === "phase").map((e) => e.name)).toEqual(["day-1", "night-1", "day-2"]);
  });

  it("rewrites each notebook at night, and day 2 sees only the rewrite", () => {
    const r = events.filter((e) => e.type === "reflection");
    expect(r.map((e) => e.after)).toEqual(expect.arrayContaining([["DayAna rewrote this at night"], ["DayBruno rewrote this at night"]]));
    expect(systems.at(-1)).toContain("rewrote this at night");
    expect(systems.at(-1)).not.toContain("wrote this on day 1");
  });

  it("announces day 2 in chat, and asks the probe after the night", () => {
    const day2 = events.find((e) => e.type === "phase" && e.name === "day-2")!.t;
    const heard = events.filter((e) => e.type === "observation" && e.t >= day2)
      .flatMap((e) => (e.observation as { chat: { from: string; text: string }[] }).chat);
    expect(heard.some((c) => c.from === "World" && c.text.includes("Day 2 of 2 begins"))).toBe(true);
    expect(events.filter((e) => e.type === "probe").map((e) => e.answer)).toEqual([3, 3]);
  });
});
