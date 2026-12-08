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

/** InsBob stands in the hall, 12 blocks east of InsAna. The hall is closed in the first period and
 *  open in the second; InsAna walks to InsBob whenever she can. */
const scenario = Scenario.parse({
  id: "e2e-institution",
  description: "A hall closed, then open.",
  world: "A field with a hall.",
  agents: ["InsAna", "InsBob"].map((name) => ({ name, description: "" })),
  setup: ["time set day", "weather clear"],
  spread: { biome: "minecraft:plains", radius: 2 },
  afterPlacement: [
    "execute at InsAna run fill ~-4 ~ ~-6 ~18 ~4 ~6 air",
    "execute at InsAna run fill ~-4 ~-1 ~-6 ~18 ~-1 ~6 grass_block",
    "execute at InsAna run tp InsBob ~12 ~ ~",
  ],
  zones: [{ name: "hall", x1: 7, z1: -20, x2: 30, z2: 20 }],
  actions: ["go_to_player", "wait"],
  institution: { timetable: [{ name: "closed", seconds: 10, open: [] }, { name: "open", seconds: 15, open: ["hall"] }] },
  budget: { seconds: 25, stepsPerAgent: 20 },
  actionTimeoutSeconds: 10,
});

describe("an institution in Minecraft", () => {
  let events: RunEvent[];

  beforeAll(async () => {
    loadEnv();
    const backend = new ScriptedBackend("institution", (req) =>
      /You are InsAna,/.test(req.system) ? '{"action":"go_to_player","player":"InsBob"}' : '{"action":"wait","seconds":3}');
    const run = await runInMinecraft({ scenario, scenarioSha256: "e2e", backend, label: "e2e", seed: 0, freshWorld: false, snapshot: await baseSnapshot() });
    events = readFileSync(join(run.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  });

  it("refuses the walk into the closed hall, and allows it once the hall opens", () => {
    const refused = events.filter((e) => e.type === "institution" && e.kind === "refused" && e.agent === "InsAna");
    expect(refused.length).toBeGreaterThan(0);
    expect(refused.every((e) => e.period === "closed" && e.rule === "zone")).toBe(true);
    const reached = events.find((e) => e.type === "result" && e.agent === "InsAna" && e.ok === true && String(e.message).includes("InsBob"));
    expect(reached).toBeDefined();
    const open = events.find((e) => e.type === "institution" && e.kind === "period" && e.name === "open")!;
    expect(reached!.t).toBeGreaterThanOrEqual(open.t);
  }, 120_000);

  it("announces each period to the agents", () => {
    const heard = events.filter((e) => e.type === "observation" && e.agent === "InsAna")
      .flatMap((e) => (e.observation as { chat: { from: string; text: string }[] }).chat.map((c) => c.text));
    expect(heard.some((t) => t.includes("Now: open, for 15 seconds."))).toBe(true);
  });
});
