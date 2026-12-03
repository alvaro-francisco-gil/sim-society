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

/** Each agent's fixed script, one action per step. */
const SCRIPTS: Record<string, string[]> = {
  ActAna: [
    '{"action":"whisper","player":"ActBruno","text":"psst, planks in the chest"}',
    '{"action":"place","block":"oak_planks"}',
    '{"action":"store","item":"oak_planks","count":2}',
    '{"action":"look_in_chest"}',
    '{"action":"wait","seconds":2}',
  ],
  ActBruno: [
    '{"action":"wait","seconds":4}',
    '{"action":"wait","seconds":4}',
    '{"action":"take","item":"oak_planks","count":1}',
    '{"action":"eat","item":"bread"}',
    "GO_TO_SKY", // a go_to four blocks away with a y high in the air, as models invent
  ],
};

const scenario = Scenario.parse({
  id: "e2e-actions",
  description: "Every action beyond moving and gathering: whisper, place, chest, eat.",
  world: "A meadow.",
  agents: [{ name: "ActAna", description: "" }, { name: "ActBruno", description: "" }],
  setup: ["time set day", "weather clear"],
  spread: { biome: "minecraft:plains", radius: 3 },
  afterPlacement: ["give ActAna oak_planks 4", "give ActBruno bread 2", "execute at ActAna run setblock ~2 ~ ~ chest"],
  budget: { seconds: 90, stepsPerAgent: 5 },
  actionTimeoutSeconds: 20,
});

describe("every action in Minecraft", () => {
  let events: RunEvent[];
  const result = (agent: string, step: number) => events.find((e) => e.type === "result" && e.agent === agent && e.step === step)!;

  beforeAll(async () => {
    loadEnv();
    const steps = new Map<string, number>();
    const backend = new ScriptedBackend("actions", (req) => {
      const name = Object.keys(SCRIPTS).find((n) => req.system.includes(`You are ${n},`))!;
      const n = steps.get(name) ?? 0;
      steps.set(name, n + 1);
      const line = SCRIPTS[name][n];
      if (line !== "GO_TO_SKY") return line;
      const last = req.messages[req.messages.length - 1].content;
      const [, x, , z] = /Position: (-?\d+) (-?\d+) (-?\d+)/.exec(last)!.map(Number);
      return JSON.stringify({ action: "go_to", x: x + 4, y: 250, z });
    });
    const run = await runInMinecraft({ scenario, scenarioSha256: "e2e", backend, label: "e2e", seed: 0, freshWorld: false, snapshot: await baseSnapshot() });
    events = readFileSync(join(run.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  });

  it("whispers reach only the one spoken to", () => {
    expect(result("ActAna", 1).ok).toBe(true);
    const heard = events.filter((e) => e.type === "observation" && e.agent === "ActBruno")
      .flatMap((e) => (e.observation as { chat: { text: string; private?: boolean }[] }).chat);
    expect(heard).toContainEqual(expect.objectContaining({ text: "psst, planks in the chest", private: true }));
  });

  it("a placed block appears, and the other agent sees it", () => {
    expect(result("ActAna", 2)).toMatchObject({ ok: true, message: expect.stringContaining("you placed oak_planks") });
    const seen = events.filter((e) => e.type === "observation" && e.agent === "ActBruno")
      .flatMap((e) => (e.observation as { seen?: string[] }).seen ?? []);
    expect(seen.some((s) => s.includes("oak_planks was placed"))).toBe(true);
  });

  it("items go into a chest and come out of it", () => {
    expect(result("ActAna", 3)).toMatchObject({ ok: true, message: expect.stringContaining("the chest holds oak_planks x2") });
    expect(result("ActAna", 4)).toMatchObject({ ok: true, message: expect.stringContaining("oak_planks") });
    expect(result("ActBruno", 3)).toMatchObject({ ok: true, message: expect.stringContaining("you took 1 oak_planks") });
  });

  it("eating fails honestly when the agent is not hungry", () => {
    // Peaceful mode keeps hunger full, so the honest answer is a refusal.
    expect(result("ActBruno", 4)).toMatchObject({ ok: false, message: "you are not hungry" });
  });

  it("go_to with a made-up height walks to the ground there, and says so", () => {
    expect(result("ActBruno", 5)).toMatchObject({ ok: true, message: expect.stringMatching(/^you reached .*\(the ground there is at y \d+, not 250\)$/) });
  });
});
