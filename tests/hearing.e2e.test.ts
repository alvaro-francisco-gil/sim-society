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

const TEXT = "can anyone hear me";

/** HearAna speaks once. HearBob stands 4 blocks away in the open, HearCyd 15 away, HearDan 4 away behind a stone wall. */
const scenario = Scenario.parse({
  id: "e2e-hearing",
  description: "One speaker, three listeners: near, far, and behind a wall.",
  world: "A field.",
  agents: ["HearAna", "HearBob", "HearCyd", "HearDan"].map((name) => ({ name, description: "" })),
  setup: ["time set day", "weather clear"],
  spread: { biome: "minecraft:plains", radius: 3 },
  afterPlacement: [
    "execute at HearAna run fill ~-4 ~ ~-4 ~17 ~4 ~7 air",
    "execute at HearAna run fill ~-4 ~-1 ~-4 ~17 ~-1 ~7 grass_block",
    "execute at HearAna run tp HearBob ~4 ~ ~",
    "execute at HearAna run tp HearCyd ~15 ~ ~",
    "execute at HearAna run tp HearDan ~ ~ ~4",
    "execute at HearAna run fill ~-2 ~ ~2 ~2 ~3 ~2 stone",
  ],
  hearing: { sayRadius: 8, wallsBlock: true },
  budget: { seconds: 15, stepsPerAgent: 6 },
  actionTimeoutSeconds: 10,
});

describe("hearing by distance, in Minecraft", () => {
  let events: RunEvent[];
  const heardBy = (n: string) => events.some((e) => e.type === "observation" && e.agent === n
    && (e.observation as { chat: { from: string; text: string }[] }).chat.some((c) => c.from === "HearAna" && c.text === TEXT));

  beforeAll(async () => {
    loadEnv();
    let said = false;
    const backend = new ScriptedBackend("hearing", (req) => {
      if (/You are HearAna,/.test(req.system) && !said) { said = true; return JSON.stringify({ action: "say", text: TEXT }); }
      return '{"action":"wait","seconds":2}';
    });
    const run = await runInMinecraft({ scenario, scenarioSha256: "e2e", backend, label: "e2e", seed: 0, freshWorld: false, snapshot: await baseSnapshot() });
    events = readFileSync(join(run.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  });

  it("logs who the say reached, and tells the speaker", () => {
    const r = events.find((e) => e.type === "result" && e.agent === "HearAna" && String(e.message).startsWith("you said"));
    expect(r).toMatchObject({ ok: true, heard: ["HearBob"], message: `you said "${TEXT}"; heard by HearBob` });
  });

  it("is heard nearby in the open, not far away, and not through a wall", () => {
    expect(heardBy("HearBob")).toBe(true);
    expect(heardBy("HearCyd")).toBe(false);
    expect(heardBy("HearDan")).toBe(false);
  });
});
