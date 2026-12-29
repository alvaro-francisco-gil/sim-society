// pnpm test:e2e tests/wild-perils.e2e.test.ts: needs Docker and the accepted EULA; restores snapshot base and starts the server.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { here } from "../src/world/minecraft/which.js";
import { loadEnv } from "../src/env.js";
import { MinecraftBody } from "../src/world/minecraft/body.js";
import { groundY } from "../src/world/minecraft/grove.js";
import { rcon, restore } from "../src/world/minecraft/server.js";
import { baseSnapshot } from "./e2e-world.js";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** What killed people in the open world though anyone would have come through it, with no mind to help. */
describe("a body left to itself in the open world", () => {
  let body: MinecraftBody, x: number, y: number, z: number;
  const me = () => body.bot.entity.position;
  const run = (...commands: string[]) => { for (const c of commands) rcon(c); };
  /** Grass on solid stone, with nothing of an earlier test left in it. */
  const level = () => run(`fill ${x - 12} ${y} ${z - 12} ${x + 12} ${y + 5} ${z + 12} air`, `fill ${x - 12} ${y - 1} ${z - 12} ${x + 12} ${y - 1} ${z + 12} grass_block`, `fill ${x - 12} ${y - 7} ${z - 12} ${x + 12} ${y - 2} ${z + 12} stone`);

  beforeAll(async () => {
    loadEnv();
    await restore(await baseSnapshot());
    body = await MinecraftBody.connect({ username: "PerilAna", host: "127.0.0.1", port: here().port, version: "1.21.1", t0: Date.now(), wild: true });
    run("gamemode survival PerilAna", "clear PerilAna", "gamerule doDaylightCycle false", "gamerule doMobSpawning false", "time set 15000", "spreadplayers 0 0 2 8 false PerilAna");
    await wait(3000);
    ({ x, z } = me().floored());
    y = groundY(body.bot, x, z) + 1;
    level();
  });
  afterAll(() => {
    run("kill @e[type=zombie]", "difficulty peaceful", "gamerule doMobSpawning true", "gamerule doDaylightCycle true");
    body?.quit();
  });

  it("keeps its head over water that plants grow in", async () => {
    run(`fill ${x + 5} ${y - 4} ${z} ${x + 7} ${y - 2} ${z + 2} water`, `fill ${x + 5} ${y - 1} ${z} ${x + 7} ${y - 1} ${z + 2} air`, `fill ${x + 5} ${y - 5} ${z} ${x + 7} ${y - 5} ${z + 2} dirt`);
    run(`setblock ${x + 6} ${y - 4} ${z + 1} tall_seagrass[half=lower]`, `setblock ${x + 6} ${y - 3} ${z + 1} tall_seagrass[half=upper]`, `tp PerilAna ${x + 6 + 0.5} ${y - 4} ${z + 1 + 0.5}`);
    await wait(4000);
    expect(me().y + 1.62).toBeGreaterThan(y - 1.2);
  });

  it("climbs out of deep water onto its bank", async () => {
    run(`fill ${x - 3} ${y - 5} ${z + 9} ${x - 1} ${y - 1} ${z + 11} water`, `tp PerilAna ${x - 2 + 0.5} ${y - 1} ${z + 10 + 0.5}`);
    await wait(1500);
    expect(await body.execute({ action: "go_to", x, y, z }, 25_000)).toMatchObject({ ok: true, message: expect.stringContaining("you reached") });
  }, 40_000);

  it("climbs out of a flooded pocket under the ground", async () => {
    run(`fill ${x - 6} ${y - 6} ${z} ${x - 6} ${y - 4} ${z} air`, `fill ${x - 6} ${y - 6} ${z} ${x - 6} ${y - 5} ${z} water`, "give PerilAna stone_pickaxe", `tp PerilAna ${x - 6 + 0.5} ${y - 6} ${z + 0.5}`);
    await wait(2000);
    expect(await body.execute({ action: "go_to", x, y, z }, 60_000)).toMatchObject({ ok: true, message: expect.stringContaining("climbed out") });
  }, 70_000);

  it("says why it cannot stand in a gap one block high that it dug", async () => {
    run(`fill ${x + 9} ${y - 6} ${z + 9} ${x + 9} ${y - 5} ${z + 9} air`, "clear PerilAna", "give PerilAna stone_pickaxe", `tp PerilAna ${x + 9 + 0.5} ${y - 6} ${z + 9 + 0.5}`);
    await wait(1500);
    expect(await body.execute({ action: "dig", x: x + 8, y: y - 6, z: z + 9 }, 20_000)).toMatchObject({ ok: true });
    expect(await body.execute({ action: "go_to", x: x + 8, y: y - 6, z: z + 9 }, 20_000)).toMatchObject({ ok: false, message: expect.stringContaining(`stone fills ${x + 8} ${y - 5} ${z + 9}`) });
  }, 50_000);

  it("climbs out of a well whose only other way is under water", async () => {
    // A pond sunk in the ground, and beside it a well its water runs into through the rock.
    run(`fill ${x + 1} ${y - 4} ${z - 12} ${x + 11} ${y - 3} ${z - 8} water`, `fill ${x + 1} ${y - 2} ${z - 12} ${x + 11} ${y - 1} ${z - 8} air`, `fill ${x + 5} ${y - 4} ${z - 7} ${x + 5} ${y - 3} ${z - 5} water`, `fill ${x + 5} ${y - 2} ${z - 5} ${x + 5} ${y - 1} ${z - 5} air`);
    run("clear PerilAna", "give PerilAna stone_pickaxe", `tp PerilAna ${x + 5 + 0.5} ${y - 3} ${z - 5 + 0.5}`);
    await wait(2000);
    expect(await body.execute({ action: "go_to", x, y, z }, 60_000)).toMatchObject({ ok: true, message: expect.stringContaining("climbed out") });
    run(`fill ${x + 1} ${y - 4} ${z - 12} ${x + 11} ${y - 1} ${z - 4} dirt`);
  }, 70_000);

  it("climbs out of a wide pit it can walk about in", async () => {
    level();
    run(`fill ${x - 4} ${y - 5} ${z - 4} ${x + 4} ${y - 1} ${z + 4} air`, "clear PerilAna", "give PerilAna stone_pickaxe", `tp PerilAna ${x + 0.5} ${y - 5} ${z + 0.5}`);
    await wait(1500);
    expect(await body.execute({ action: "go_to", x: x + 11, y, z }, 60_000)).toMatchObject({ ok: true, message: expect.stringContaining("came out under the open sky") });
    expect(me().y).toBeGreaterThan(y - 1.5);
    level();
  }, 70_000);

  it("swims to where there is air when a flooded cave's roof keeps it under", async () => {
    // Two high and full of water, five long, with a shaft of air at the far end.
    run(`fill ${x - 10} ${y - 6} ${z + 6} ${x - 4} ${y - 5} ${z + 6} water`, `fill ${x - 4} ${y - 4} ${z + 6} ${x - 4} ${y - 3} ${z + 6} air`, `tp PerilAna ${x - 10 + 0.5} ${y - 6} ${z + 6 + 0.5}`);
    await wait(25_000);
    expect(body.health()).toBeGreaterThan(14);
    expect(me().x).toBeGreaterThan(x - 5);
    run("effect give PerilAna instant_health 1 5");
  }, 40_000);

  it("fells what is too high from a pile of earth, and takes the pile down", async () => {
    run("clear PerilAna", "give PerilAna dirt 6", `fill ${x + 3} ${y + 7} ${z - 6} ${x + 3} ${y + 8} ${z - 6} acacia_log`, `tp PerilAna ${x + 0.5} ${y} ${z - 4 + 0.5}`);
    await wait(1500);
    expect(await body.execute({ action: "collect", block: "acacia_log", count: 2 }, 60_000)).toMatchObject({ ok: true, message: expect.stringContaining("piled up under the tree, cut 2 acacia_log") });
    expect(body.held()).toMatchObject({ acacia_log: 2, dirt: 6 });
    expect(me().y).toBeLessThan(y + 0.5);
  }, 70_000);

  it("stops waiting when a monster comes, and runs once struck", async () => {
    run("difficulty hard", `tp PerilAna ${x + 0.5} ${y} ${z + 0.5}`);
    await wait(1500);
    run(`summon zombie ${x - 7} ${y} ${z} {IsBaby:0b}`);
    expect(await body.execute({ action: "wait", seconds: 20 }, 60_000)).toMatchObject({ ok: true, message: expect.stringContaining("until a zombie came") });
    for (let i = 0; i < 40 && body.health() === 20; i++) await wait(250);
    await wait(3000);
    expect(body.observe().feel).toContain("by a zombie, and you ran from it");
    expect(body.health()).toBeGreaterThan(8);
  }, 40_000);

  it("starves as slowly as it is told to", async () => {
    run("kill @e[type=zombie]", `tp PerilAna ${x + 0.5} ${y} ${z + 0.5}`, "difficulty hard", "effect give PerilAna instant_health 1 5 true");
    expect(rcon("simkit starving 60").trim()).toBe("ok");
    run("effect give PerilAna hunger 30 255 true");
    for (let i = 0; i < 40 && body.bot.food > 0; i++) await wait(500);
    expect(body.bot.food).toBe(0);
    await wait(14_000);
    expect(body.bot.health).toBe(20);
    run("simkit starving -");
    await wait(10_000);
    expect(body.bot.health).toBeLessThan(20);
    run("difficulty peaceful");
  }, 60_000);

  it("mends once fed, though not to the full", async () => {
    run(`tp PerilAna ${x + 0.5} ${y} ${z + 0.5}`, "difficulty hard", "effect clear PerilAna", "effect give PerilAna saturation 1 20 true");
    await wait(1500);
    run("effect give PerilAna hunger 30 255 true");
    for (let i = 0; i < 80 && body.bot.food > 14; i++) await wait(100);
    run("effect clear PerilAna");
    await wait(500);
    expect(body.bot.food).toBeGreaterThan(6);
    expect(body.bot.food).toBeLessThan(18);
    run("damage PerilAna 10");
    await wait(6000);
    const hurt = body.bot.health;
    expect(hurt).toBeLessThan(12);
    expect(rcon("simkit mending 3").trim()).toBe("ok");
    await wait(8000);
    expect(body.bot.health).toBeGreaterThan(hurt + 0.9);
    expect(body.bot.health).toBeLessThan(hurt + 4);
    run("simkit mending -", "difficulty peaceful");
  }, 40_000);

  it("hands a loaf to who is in the same hole, without climbing out first", async () => {
    const other = await MinecraftBody.connect({ username: "PerilBea", host: "127.0.0.1", port: here().port, version: "1.21.1", t0: Date.now(), wild: true });
    try {
      run(`fill ${x - 10} ${y - 6} ${z - 9} ${x - 6} ${y - 5} ${z - 9} air`, "gamemode survival PerilBea", "clear PerilAna", "give PerilAna bread 1", "give PerilAna stone_pickaxe",
        `tp PerilAna ${x - 10 + 0.5} ${y - 6} ${z - 9 + 0.5}`, `tp PerilBea ${x - 6 + 0.5} ${y - 6} ${z - 9 + 0.5}`);
      await wait(2000);
      const r = await body.execute({ action: "give", player: "PerilBea", item: "bread", count: 1 }, 30_000);
      expect(r).toMatchObject({ ok: true });
      expect(r.message).not.toContain("climbed");
      expect(me().y).toBeLessThan(y - 5);
    } finally { other.quit(); }
  }, 50_000);
});
