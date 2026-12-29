// pnpm test:e2e tests/wild.e2e.test.ts: needs Docker and the accepted EULA; restores snapshot base and starts the server.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { loadEnv } from "../src/env.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import type { RunEvent } from "../src/sim/log.js";
import { runInMinecraft } from "../src/sim/minecraft-run.js";
import { Scenario } from "../src/sim/scenario.js";
import { rcon } from "../src/world/minecraft/server.js";
import { baseSnapshot } from "./e2e-world.js";

type At = { x: number; y: number; z: number };
/** WildAna's life, one action per turn, given where she stood at first; WildBruno withers away beside her. */
const LIFE: ((p: At) => unknown)[] = [
  () => ({ action: "hunt", animal: "sheep" }),
  () => ({ action: "craft", item: "oak_planks", count: 4 }),
  (p) => ({ action: "build", block: "oak_planks", x: p.x + 2, y: p.y, z: p.z }),
  (p) => ({ action: "build", block: "oak_planks", x: p.x + 2, y: p.y + 1, z: p.z }),
  (p) => ({ action: "dig", x: p.x + 2, y: p.y + 1, z: p.z }),
  () => ({ action: "plant", item: "wheat_seeds" }),
  () => ({ action: "collect", block: "wheat_seeds", count: 2 }),
  () => ({ action: "place", block: "furnace" }),
  () => ({ action: "smelt", item: "cooked_beef", count: 1 }),
  () => ({ action: "collect", block: "cobblestone", count: 1 }),
  () => ({ action: "explore", direction: "east", blocks: 24 }),
  () => ({ action: "explore", direction: "west", blocks: 24 }),
  () => ({ action: "explore", direction: "east", blocks: 16 }), // to level ground, for the bed
  () => ({ action: "place", block: "white_bed" }),
  () => ({ action: "place", block: "skeleton_skull" }), // what remains of WildBruno
  () => ({ action: "sleep" }),
];

const scenario = Scenario.parse({
  id: "e2e-wild",
  description: "Everything a body does in the open world, once each; a death that is final; a night slept through; the days counted.",
  world: "Open land.",
  agents: [{ name: "WildAna", description: "" }, { name: "WildBruno", description: "" }],
  wild: { days: 1 },
  setup: ["time set 12600", "weather clear"],
  spread: { biome: "minecraft:plains", radius: 3 },
  afterPlacement: [
    // Level ground to act on, with a pit to climb out of and grass to look for seeds in.
    "execute at WildAna run fill ~-7 ~ ~-7 ~7 ~5 ~7 air", "execute at WildAna run fill ~-7 ~-1 ~-7 ~7 ~-1 ~7 grass_block", "execute at WildAna run fill ~-7 ~-6 ~-7 ~7 ~-2 ~7 dirt",
    "execute at WildAna run setblock ~-3 ~-1 ~ stone", "execute at WildAna run fill ~-5 ~ ~-5 ~-3 ~ ~-3 short_grass",
    "give WildAna oak_log 4", "give WildAna wooden_hoe", "give WildAna wheat_seeds 1", "give WildAna furnace", "give WildAna beef 1", "give WildAna white_bed",
    "execute at WildAna run summon sheep ~4 ~ ~2", "effect give WildBruno wither 60 4",
  ],
  actions: ["hunt", "craft", "build", "dig", "plant", "collect", "place", "smelt", "explore", "sleep", "wait"],
  budget: { seconds: 220, stepsPerAgent: 20 },
  actionTimeoutSeconds: 30,
});

describe("living in the open world", () => {
  let events: RunEvent[];
  let difficulty: string;
  const result = (n: number) => events.find((e) => e.type === "result" && e.agent === "WildAna" && e.step === n)!;
  const ok = (n: number, words: string) => expect(result(n), `turn ${n}`).toMatchObject({ ok: true, message: expect.stringContaining(words) });

  beforeAll(async () => {
    loadEnv();
    let turn = 0, home: At | undefined;
    const backend = new ScriptedBackend("wild", (req) => {
      if (!req.system.includes("You are WildAna,")) return '{"action":"wait","seconds":3}';
      const [, x, y, z] = /Position: (-?\d+) (-?\d+) (-?\d+)/.exec(req.messages.at(-1)!.content)!.map(Number);
      // Before the turn that fails at once, so the body knows where it is by the next.
      home ??= { x, y, z };
      if (turn === 9) for (const c of ["execute at WildAna run fill ~ ~-4 ~ ~ ~-1 ~ air", "execute at WildAna align xz run tp WildAna ~0.5 ~-4 ~0.5"]) rcon(c);
      // A closed cave, too wide to be a hole one stands in, with nothing to climb in its middle.
      if (turn === 11) for (const c of ["execute at WildAna run fill ~-7 ~-9 ~-7 ~7 ~-2 ~7 dirt", "execute at WildAna run fill ~-4 ~-6 ~-4 ~4 ~-4 ~4 air", "execute at WildAna align xz run tp WildAna ~0.5 ~-6 ~0.5"]) rcon(c);
      return JSON.stringify(LIFE[turn++]?.(home) ?? { action: "wait", seconds: 2 });
    });
    const run = await runInMinecraft({ scenario, scenarioSha256: "e2e", backend, label: "e2e", seed: 0, freshWorld: false, snapshot: await baseSnapshot() });
    events = readFileSync(join(run.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    difficulty = rcon("difficulty");
  }, 400_000);

  it("hunts, and picks up what falls", () => { ok(1, "mutton"); });
  it("builds against the ground and on what it built, and digs it out again", () => { ok(3, "you put oak_planks"); ok(4, "you put oak_planks"); ok(5, "1 oak_planks"); });
  it("tills soil and sows it", () => { ok(6, "you planted wheat_seeds"); });
  it("cooks on wood", () => { ok(8, "furnace"); ok(9, "1 cooked_beef"); });
  it("is told what a block takes, or that there is none", () => { expect(result(10)).toMatchObject({ ok: false, message: expect.stringMatching(/you need a wooden_pickaxe or better|no cobblestone within/) }); });
  it("climbs out of a pit four deep, and explores", () => {
    const y = (n: number) => (events.find((e) => e.type === "observation" && e.agent === "WildAna" && e.step === n)!.observation as { position: At }).position.y;
    expect(y(9) - Math.min(y(10), y(11))).toBeLessThan(6);
    expect(y(12)).toBeGreaterThan(y(9) - 3);
    ok(11, "heading east");
  });
  it("climbs out of a closed cave", () => { ok(12, "came out under the open sky"); });
  it("sleeps through the night, though someone died, and the run ends with its days", () => {
    ok(16, "you slept until morning");
    expect(events.some((e) => e.type === "world" && e.wild === "over")).toBe(true);
  });
  it("lets the dead go for good, with the cause", () => {
    expect(events.filter((e) => e.type === "world" && e.wild === "death")).toEqual([expect.objectContaining({ agent: "WildBruno", cause: expect.stringContaining("withered away") })]);
    const died = events.findIndex((e) => e.wild === "death");
    expect(events.slice(died).some((e) => e.type === "observation" && e.agent === "WildBruno")).toBe(false);
  });
  it("leaves what remains of the dead to whoever was near, who lays it down", () => {
    ok(15, "you placed skeleton_skull");
    expect(events.filter((e) => e.village === "taken_up" || e.village === "laid_down")).toMatchObject([{ agent: "WildAna", dead: "WildBruno" }, { agent: "WildAna", dead: "WildBruno" }]);
  });
  it("tells the body what it feels and sees", () => {
    const o = events.find((e) => e.type === "observation" && e.agent === "WildAna")!.observation as { feel: string; world: string[] };
    expect(o.feel).toBe("you feel well");
    expect(o.world.join("; ")).toMatch(/it is night.*plains land.*sheep/);
  });
  it("leaves the server peaceful", () => { expect(difficulty).toMatch(/peaceful/i); });
});
