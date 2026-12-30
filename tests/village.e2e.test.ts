// pnpm test:e2e tests/village.e2e.test.ts: needs Docker and the accepted EULA; restores snapshot base and starts the server.
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadEnv, simHome } from "../src/env.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import type { RunEvent } from "../src/sim/log.js";
import type { MinecraftRunResult } from "../src/sim/minecraft-run.js";
import { Scenario } from "../src/sim/scenario.js";
import { liveOn, makeCopy, readVillage } from "../src/sim/village-run.js";
import type { Village } from "../src/sim/village.js";
import { drawSecrets } from "../src/world/secrets.js";
import { dropSnapshot, listSnapshots, rcon } from "../src/world/minecraft/server.js";
import { baseSnapshot } from "./e2e-world.js";

// Each research server its own: the end of one run of this file on a second server swept away the world of the other (2026-12-29).
const ID = `e2e-village-${process.env.SIM_SERVER ?? 1}`, COPY = `${ID}-copy`;
const [secret] = drawSecrets(5, 1);

/** What each does in the evening of the first day; then everyone sleeps, and wakes to the next chapter. */
const EVENING: Record<string, unknown[]> = {
  // A child needs a bed to spare, and the shelter has one each.
  EvAna: [{ action: "place", block: "white_bed" }, { action: "take", item: "bread", count: 6 }, { action: "raise_child", player: "EvBea", name: "Nil" }, { action: "combine", items: secret.needs }],
  EvBea: [{ action: "wait", seconds: 12 }, { action: "raise_child", player: "EvAna" }, { action: "hit", player: "EvAna" }],
};

const base = Scenario.parse({
  id: "e2e-village", description: "Two settle, choose a child, sleep; the next chapter goes on from there.", world: "Open land.",
  agents: [{ name: "EvAna", age: 30, description: "" }, { name: "EvBea", age: 31, description: "" }],
  wild: { days: 1, villages: [{ name: "first", people: ["EvAna", "EvBea"] }], secrets: { count: 1, seed: 5 } },
  setup: ["time set 11600", "weather clear"], spread: { biome: "minecraft:plains", radius: 4 },
  afterPlacement: [...["white_bed", ...secret.needs].map((n) => `give EvAna ${n} 1`), "effect give EvAna hunger 6 100 true"],
  actions: ["take", "raise_child", "combine", "hit", "sleep", "wait", "place"], hearing: { sayRadius: 16 },
  mind: { memorySteps: 2, stream: {} }, budget: { seconds: 300, stepsPerAgent: 200 }, actionTimeoutSeconds: 30,
});

const HELD = `${ID}-held`;
function clean(): void {
  for (const n of listSnapshots()) if (n.startsWith(`${ID}-`)) dropSnapshot(n);
  for (const id of [ID, COPY, HELD]) for (const p of [join(simHome(), "villages", `${id}.json`), join(simHome(), "lives", id)]) if (existsSync(p)) rmSync(p, { recursive: true });
}

describe("a village lived in chapters", () => {
  let village: Village, runs: MinecraftRunResult[];
  const log = (i: number) => readFileSync(join(runs[i].dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as RunEvent);
  const first = (i: number, agent: string) => log(i).find((e) => e.type === "observation" && e.agent === agent)!.observation as { position: { x: number; y: number; z: number }; inventory: Record<string, number>; food: number; world: string[]; nearbyBlocks: Record<string, number> };

  beforeAll(async () => {
    loadEnv();
    clean();
    const turns = new Map<string, number>();
    const backend = new ScriptedBackend("village", (req) => {
      const name = /You are (\w+),/.exec(req.system)![1], n = turns.get(name) ?? 0;
      turns.set(name, n + 1);
      const next = EVENING[name]?.[n];
      if (next) return JSON.stringify(next);
      return /it is night/.test(req.messages.at(-1)!.content) || turns.get(name)! > EVENING[name].length + 40 ? '{"action":"sleep"}' : '{"action":"wait","seconds":3}';
    });
    ({ village, runs } = await liveOn({ base, id: ID, days: 1, chapterDays: 1, seed: 0, world: await baseSnapshot(), backend, label: "e2e" }));
    // The second day is a whole one: only its first moments matter here, so the clock is moved to its end.
    let asked = 0;
    const waking = new ScriptedBackend("village", () => { if (++asked === 6) rcon("time add 22500"); return '{"action":"wait","seconds":2}'; });
    const again = await liveOn({ base, id: ID, days: 1, chapterDays: 1, seed: 0, world: "base", backend: waking, label: "e2e" });
    village = again.village;
    runs.push(...again.runs);
  }, 900_000);
  afterAll(clean);

  it("finds a shelter with a bed for each, and food", () => {
    expect(log(0).find((e) => e.type === "result" && e.agent === "EvAna" && e.step === 2)).toMatchObject({ ok: true, message: expect.stringContaining("you took 6 bread") });
  });
  it("shows what one takes to who stands by", () => {
    expect(log(0).filter((e) => e.type === "observation" && e.agent === "EvBea").flatMap((e) => (e.observation as { seen?: string[] }).seen ?? []).join()).toContain("EvAna took 6 bread, out of the chest at");
  });
  it("lets two choose a child, which is born at sunrise", () => {
    expect(log(0).some((e) => e.type === "world" && e.village === "expecting")).toBe(true);
    expect(log(1).find((e) => e.type === "world" && e.village === "birth")).toMatchObject({ child: "Nil", day: 2 });
    expect(village.people.at(-1)).toMatchObject({ name: "Nil", born: 2, parents: ["EvAna", "EvBea"] });
    expect(first(1, "EvBea").world.join()).toContain("your child Nil");
  });
  it("answers what is put together, and sees a blow", () => {
    expect(log(0).find((e) => e.type === "world" && e.village === "combine")).toMatchObject({ secret: "secret-1" });
    expect(log(0).find((e) => e.type === "hit")).toMatchObject({ agent: "EvBea", victim: "EvAna" });
  });
  it("goes on where it stopped: the same land, place and belongings, on day 2", () => {
    const last = log(0).filter((e) => e.type === "observation" && e.agent === "EvAna").at(-1)!.observation as { inventory: Record<string, number>; food: number };
    const now = first(1, "EvAna");
    expect(now.inventory).toEqual(last.inventory);
    expect(last.food).toBeLessThan(18);
    expect(now.food).toBeLessThanOrEqual(last.food); // a night's sleep feeds nobody
    expect(now.world.join()).toMatch(/white_bed \([123] blocks/); // where it lay down: its last look at day 1 may be from before it walked to bed
    expect(now.world.join()).toContain("it is day 2");
  });
  it("leaves one knowing where one last slept, after a day of not sleeping", () => {
    const slept = village.chapters[0].people!.find((p) => p.name === "EvAna")!.rest!;
    expect(slept.home).toMatchObject({ slept: true });
    expect(village.people.find((p) => p.name === "EvAna")!.rest).toMatchObject({ home: slept.home, woke: slept.woke });
  });
  it("is copied as it stood that sunrise", () => {
    expect(village.chapters).toHaveLength(2);
    const c = makeCopy(readVillage(ID)!, COPY, 2);
    expect(c.people.map((p) => p.name)).toEqual(["EvAna", "EvBea"]);
    expect(c.expecting).toHaveLength(1);
  });
  it("stops by itself, unsaved, when the world holds someone fast", async () => {
    let caged = false;
    const backend = new ScriptedBackend("village", (req) => {
      if (/You are EvBea,/.test(req.system)) return '{"action":"wait","seconds":5}';
      if (!caged) { caged = true; rcon("execute at EvAna run fill ~-1 ~-1 ~-1 ~1 ~2 ~1 bedrock hollow"); }
      return '{"action":"go_to","x":300,"y":70,"z":300}';
    });
    const scenario = { ...base, actions: ["go_to", "wait"] as Scenario["actions"], setup: ["time set 1000"], budget: { seconds: 900, stepsPerAgent: 2000 } };
    await expect(liveOn({ base: scenario, id: HELD, days: 1, chapterDays: 1, seed: 0, world: "base", backend, label: "e2e" })).rejects.toThrow(/EvAna cannot get away from/);
    expect(readVillage(HELD)?.chapters ?? []).toEqual([]);
    expect(listSnapshots()).toContain(`${HELD}-stuck`);
  }, 900_000);
});
