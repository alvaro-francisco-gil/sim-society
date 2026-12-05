// pnpm test:e2e: needs Docker and the accepted EULA; restores snapshot base and starts the server.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { loadEnv } from "../src/env.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import { runInMinecraft } from "../src/sim/minecraft-run.js";
import { Scenario } from "../src/sim/scenario.js";
import { baseSnapshot } from "./e2e-world.js";

/**
 * Digital beacons in a real world: Ana and Bruno stand together in the hall and talk; Carla stands
 * far off; Dario stands as close as Bruno but behind a stone wall. The name tags must record the
 * first pair, not the other two, and the ground truth must say why. Noise is off, so it is exact.
 */
const scenario = Scenario.parse({
  id: "e2e-beacons",
  description: "Four name tags: near, far, and behind a wall.",
  world: "A meadow.",
  agents: ["BeaAna", "BeaBruno", "BeaCarla", "BeaDario"].map((name) => ({ name, description: "" })),
  setup: ["time set day", "weather clear", "gamerule doDaylightCycle false"],
  spread: { biome: "minecraft:plains", radius: 2 },
  afterPlacement: [
    "execute at BeaAna run tp BeaBruno ~2 ~ ~",
    "execute at BeaAna run tp BeaCarla ~30 ~ ~",
    "execute at BeaAna run fill ~-3 ~ ~2 ~3 ~3 ~2 stone",
    "execute at BeaAna run tp BeaDario ~ ~ ~3",
  ],
  zones: [{ name: "hall", x1: -12, z1: -12, x2: 12, z2: 12 }],
  beacons: { scanSeconds: 3, noiseDb: 0 },
  actions: ["say", "wait", "press"],
  budget: { seconds: 22, stepsPerAgent: 40 },
  actionTimeoutSeconds: 10,
});

const csv = (path: string) => {
  const [head, ...rows] = readFileSync(path, "utf8").trim().split("\n");
  const cols = head.split(",");
  return rows.map((r) => Object.fromEntries(r.split(",").map((v, i) => [cols[i], v])));
};

describe("digital beacons in Minecraft", () => {
  let contacts: Record<string, string>[], truth: Record<string, string>[], logText: string;

  beforeAll(async () => {
    loadEnv();
    const step = new Map<string, number>();
    const backend = new ScriptedBackend("beacons", (req) => {
      const me = /You are (\w+)/.exec(req.system)![1], n = (step.get(me) ?? 0) + 1;
      step.set(me, n);
      if (me === "BeaAna" && n === 1) return '{"action":"say","text":"Hello Bruno"}';
      if (me === "BeaAna" && n === 2) return '{"action":"press"}';
      return '{"action":"wait","seconds":4}';
    });
    const run = await runInMinecraft({ scenario, scenarioSha256: "e2e", backend, label: "e2e", seed: 0, freshWorld: false, snapshot: await baseSnapshot() });
    contacts = csv(join(run.dir, "beacons.csv"));
    truth = csv(join(run.dir, "beacons-truth.csv"));
    logText = readFileSync(join(run.dir, "beacons.log"), "utf8");
    console.log("beacons", run.dir, contacts.length, "contacts");
  });

  const heard = (a: string, b: string) => contacts.filter((c) => c.observer === a && c.observed === b).length;

  it("records the two who stand together, both ways, at most scans", () => {
    expect(heard("BeaAna", "BeaBruno")).toBeGreaterThanOrEqual(4);
    expect(heard("BeaBruno", "BeaAna")).toBeGreaterThanOrEqual(4);
  });

  it("records nothing for someone far away or behind a wall", () => {
    expect(heard("BeaAna", "BeaCarla")).toBe(0);
    expect(heard("BeaAna", "BeaDario")).toBe(0);
    const wall = truth.filter((r) => r.a === "BeaAna" && r.b === "BeaDario");
    expect(wall.every((r) => Number(r.blocks_between) >= 1 && Number(r.distance) < 4)).toBe(true);
  });

  it("hears the room tag inside the hall, and writes the truth: rooms and talk", () => {
    expect(heard("BeaAna", "room:hall")).toBeGreaterThan(0);
    const ab = truth.filter((r) => r.a === "BeaAna" && r.b === "BeaBruno");
    expect(ab.some((r) => r.same_zone === "true" && r.talked === "true")).toBe(true);
    expect(truth.filter((r) => r.a === "BeaAna" && r.b === "BeaCarla").every((r) => r.same_zone === "false")).toBe(true);
  });

  it("writes the logger's text format, with the button press", () => {
    expect(logText).toMatch(/,ID: 1,Self-report time: \d+/);
    expect(logText).toMatch(/,ID: 1,ID2: 2, Timer: \d+, RSSI: -\d+/);
  });
});
