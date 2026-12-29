// pnpm test:e2e tests/hunger.e2e.test.ts: needs Docker, the accepted EULA and SIM_HOME/schematics/campus.schem; skipped without it.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import mineflayer, { type Bot } from "mineflayer";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { here } from "../src/world/minecraft/which.js";
import { loadEnv, simHome } from "../src/env.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import type { RunEvent } from "../src/sim/log.js";
import { runInMinecraft } from "../src/sim/minecraft-run.js";
import { Scenario } from "../src/sim/scenario.js";
import { restore } from "../src/world/minecraft/server.js";
import { baseSnapshot } from "./e2e-world.js";

loadEnv();
const present = existsSync(join(simHome(), "schematics", "campus.schem"));

/**
 * Eating as Minecraft eats, on the peaceful research server: a plain Mineflayer bot (Tester) stands in for a person.
 * It buys a snack and eats it the vanilla way, waits to see that peaceful does not refill the bar, sees the next
 * period's drain, then walks (teleports) into the canteen at lunch and is handed the tray with nothing typed.
 */
const scenario = () => Scenario.parse({
  id: "e2e-hunger",
  description: "A person buys a snack, eats it as Minecraft eats, and is handed the lunch tray on walking into the canteen.",
  world: "A campus.",
  agents: [{ name: "Tomas", description: "" }],
  humans: ["Tester"],
  humanJoinSeconds: 30,
  setup: ["time set day", "gamerule doDaylightCycle false", "gamerule doWeatherCycle false", "weather clear"],
  spread: { biome: "minecraft:plains", radius: 2 },
  actions: ["say", "go_to", "wait"],
  travel: "teleport",
  zones: [{ name: "campus", x1: -48, z1: -49, x2: 48, z2: 49 }],
  buildings: { list: [{ zone: "campus", schematic: "campus.schem", names: "rooms/campus.names.json" }] },
  economy: { start: 5, shop: [{ item: "snack", price: 1, limit: 3, food: "apple", text: "An apple." }] },
  institution: {
    roles: { assigned: { Tomas: "teacher" }, default: "student" },
    timetable: [
      { name: "class", seconds: 40, room: "classroom-1", brief: { "*": "Go to classroom-1." } },
      { name: "lunch", seconds: 40, room: "canteen", brief: { "*": "Go to the canteen." } },
    ],
  },
  hunger: { drain: 3, start: 10 },
  budget: { seconds: 80, stepsPerAgent: 40 },
  actionTimeoutSeconds: 20,
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!present)("eating as Minecraft eats", () => {
  let tester: Bot;
  let events: RunEvent[];
  let hunger: { meals: Record<string, number>; eaten: Record<string, Record<string, number>>; snacks: Record<string, number> };
  const seen: Record<string, unknown> = {};
  const count = (item: string) => tester.inventory.items().filter((i) => i.name === item).reduce((n, i) => n + i.count, 0);
  const until = async (ok: () => boolean, ms: number) => { for (let t = 0; t < ms && !ok(); t += 100) await sleep(100); };

  beforeAll(async () => {
    await restore(await baseSnapshot());
    tester = mineflayer.createBot({ username: "Tester", host: "127.0.0.1", port: here().port, version: "1.21.1", auth: "offline" });
    await new Promise<void>((r) => tester.once("spawn", () => r()));

    void (async () => {
      // The run begins once the campus is built: class drains the bar from 10 to 7.
      await until(() => tester.food === 7, 300_000);
      seen.atClass = tester.food;
      tester.chat("!buy snack");
      await until(() => count("apple") > 0, 5000);
      seen.apples = count("apple");
      await tester.equip(tester.inventory.items().find((i) => i.name === "apple")!, "hand");
      await tester.consume();
      await until(() => tester.food !== 7, 2000);
      seen.afterApple = tester.food;
      await sleep(8000);
      seen.afterWait = tester.food;
      // Lunch drains 3, then the walk into the canteen hands the tray.
      await until(() => tester.food === Number(seen.afterApple) - 3, 60_000);
      seen.atLunch = tester.food;
      tester.chat("!goto canteen");
      await until(() => count("cooked_beef") > 0, 10_000);
      seen.steaks = count("cooked_beef");
      await tester.equip(tester.inventory.items().find((i) => i.name === "cooked_beef")!, "hand");
      await tester.consume();
      await until(() => tester.food !== Number(seen.atLunch), 2000);
      seen.afterSteak = tester.food;
    })();

    const run = await runInMinecraft({ scenario: scenario(), scenarioSha256: "e2e", backend: new ScriptedBackend("tomas", () => '{"action":"wait","seconds":10}'), label: "e2e", seed: 0, freshWorld: false });
    events = readFileSync(join(run.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    hunger = JSON.parse(readFileSync(join(run.dir, "hunger.json"), "utf8"));
  }, 900_000);
  afterAll(() => { tester?.quit(); });

  it("puts the bought snack in the inventory, and eating it raises the bar by the vanilla value", () => {
    expect(seen.atClass).toBe(7);
    expect(seen.apples).toBe(1);
    expect(seen.afterApple).toBe(11);
    expect(events.some((e) => e.type === "world" && e.hunger === "ate" && e.agent === "Tester" && e.item === "apple" && e.level === 11)).toBe(true);
  });

  it("is not refilled by the peaceful server, and a period's drain lowers it", () => {
    expect(seen.afterWait).toBe(11);
    expect(seen.atLunch).toBe(8);
  });

  it("hands the lunch tray on walking into the canteen, eaten as Minecraft eats", () => {
    expect(seen.steaks).toBe(2);
    expect(seen.afterSteak).toBe(16);
    expect(hunger.meals.Tester).toBe(1);
    expect(hunger.eaten.Tester).toEqual({ apple: 1, cooked_beef: 1 });
    expect(hunger.snacks.Tester).toBe(1);
  });
});
