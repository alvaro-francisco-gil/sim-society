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
  /** Grass on solid stone, with nothing of an earlier test left in it, and nobody closed into the ground by it. */
  const level = () => run(`tp PerilAna ${x + 0.5} ${y} ${z + 0.5}`, `fill ${x - 12} ${y} ${z - 12} ${x + 12} ${y + 5} ${z + 12} air`, `fill ${x - 12} ${y - 1} ${z - 12} ${x + 12} ${y - 1} ${z + 12} grass_block`, `fill ${x - 12} ${y - 7} ${z - 12} ${x + 12} ${y - 2} ${z + 12} stone`);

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

  it("names the block at the bottom of a shaft from its rim, and the one it stands on", async () => {
    level();
    run(`fill ${x + 3} ${y - 5} ${z} ${x + 3} ${y - 1} ${z} air`, `setblock ${x + 3} ${y - 6} ${z} coal_ore`, `tp PerilAna ${x + 2 + 0.5} ${y} ${z + 0.5}`);
    await wait(1500);
    expect(await body.execute({ action: "look", x: x + 3, y: y - 6, z })).toMatchObject({ ok: true, message: `at ${x + 3} ${y - 6} ${z} there is coal_ore` });
    expect(await body.execute({ action: "look", x: x + 3, y: y - 2, z })).toMatchObject({ ok: true, message: expect.stringContaining("there is coal_ore") });
    expect(await body.execute({ action: "look", x: x + 6, y: y - 4, z })).toMatchObject({ ok: false, message: expect.stringContaining("cannot see") });
    expect((await body.observe()).world).toContain("you stand on grass_block");
  });

  it("makes out a far animal over open land, not behind a wall, and gets to it", async () => {
    level();
    // A road of grass long enough to see down, walled in, so no other animal is in sight on it.
    run(`fill ${x} ${y} ${z - 1} ${x + 56} ${y + 4} ${z + 1} air`, `fill ${x} ${y - 1} ${z - 1} ${x + 56} ${y - 1} ${z + 1} grass_block`, "kill @e[type=!player]", "gamemode survival PerilAna", "clear PerilAna", `tp PerilAna ${x + 0.5} ${y} ${z + 0.5}`, `summon pig ${x + 50.5} ${y} ${z + 0.5} {NoAI:1b}`);
    await wait(2500);
    const sight = () => body.observe().world?.find((l) => l.startsWith("animals in sight"));
    expect(sight()).toContain("pig");
    run(`fill ${x + 20} ${y} ${z - 12} ${x + 20} ${y + 5} ${z + 12} stone`);
    await wait(1500);
    expect(sight()).toBe("animals in sight: none");
    run(`fill ${x + 20} ${y} ${z - 12} ${x + 20} ${y + 5} ${z + 12} air`);
    await wait(1500);
    expect(await body.execute({ action: "hunt", animal: "pig" }, 60_000)).toMatchObject({ ok: true, message: expect.stringContaining("you killed a pig") });
  }, 90_000);

  it("finds a herd that has young by itself, until its land is full", async () => {
    level();
    run("kill @e[type=!player]", `tp PerilAna ${x + 0.5} ${y} ${z + 0.5}`, `summon cow ${x + 4} ${y} ${z} {NoAI:1b}`, `summon cow ${x + 6} ${y} ${z} {NoAI:1b}`, `summon sheep ${x - 4} ${y} ${z} {NoAI:1b}`);
    expect(rcon("simkit herds 200").trim()).toBe("ok");
    await wait(25_000);
    run("simkit herds -");
    // Of this land only: other herds live beyond it.
    const count = (kind: string) => Number(/(\d+)/.exec(rcon(`execute positioned ${x} ${y} ${z} if entity @e[type=${kind},distance=..24]`))?.[1] ?? 0);
    const cows = count("cow"), sheep = count("sheep");
    run("kill @e[type=!player]");
    expect(cows).toBeGreaterThan(2);
    expect(cows).toBeLessThanOrEqual(10);
    expect(sheep).toBe(1);
  }, 60_000);

  it("sows several at once", async () => {
    level();
    run("clear PerilAna", "give PerilAna wheat_seeds 5", "give PerilAna wooden_hoe", `tp PerilAna ${x + 0.5} ${y} ${z + 0.5}`);
    await wait(1500);
    expect(await body.execute({ action: "plant", item: "wheat_seeds", count: 4 }, 60_000)).toMatchObject({ ok: true, message: expect.stringContaining("you planted 4 wheat_seeds") });
  }, 70_000);

  it("milks a cow once a day, and the milk feeds", async () => {
    level();
    run("simkit starving 60", "gamemode survival PerilAna", "clear PerilAna", "give PerilAna bucket 1", `tp PerilAna ${x + 0.5} ${y} ${z + 0.5}`, `summon cow ${x + 4} ${y} ${z}`, "difficulty easy", "effect give PerilAna hunger 20 255 true");
    for (let i = 0; i < 40 && body.food() > 8; i++) await wait(500);
    run("effect clear PerilAna");
    await wait(500);
    expect(await body.execute({ action: "milk" }, 20_000)).toMatchObject({ ok: true });
    const before = body.food();
    expect(await body.execute({ action: "eat", item: "milk_bucket" }, 20_000)).toMatchObject({ ok: true, message: expect.stringContaining("you drank") });
    expect(body.food()).toBe(Math.min(20, before + 6));
    expect(await body.execute({ action: "milk" }, 20_000)).toMatchObject({ ok: false, message: expect.stringContaining("once a day") });
    run("simkit starving -", "kill @e[type=cow]");
  }, 90_000);

  it("goes up first after a walk that got nowhere under the ground", async () => {
    level();
    run(`fill ${x - 4} ${y - 6} ${z - 4} ${x + 4} ${y - 4} ${z + 4} air`, "clear PerilAna", "give PerilAna stone_pickaxe", `tp PerilAna ${x + 0.5} ${y - 6} ${z + 0.5}`);
    await wait(1500);
    expect(await body.execute({ action: "go_to", x: x + 60, y, z }, 4000)).toMatchObject({ ok: false });
    const r = await body.execute({ action: "go_to", x: x + 60, y, z }, 60_000);
    // Past the levelled ground the land may lie lower, or be water: what counts is that no ground is overhead (it ended afloat on a lake, 2026-12-30).
    const over = Array.from({ length: 30 }, (_, i) => body.bot.blockAt(me().offset(0, i + 1, 0))!).filter((b) => b.boundingBox === "block" && !/leaves|log/.test(b.name));
    expect(over.map((b) => b.name), r.message).toEqual([]);
  }, 90_000);

  it("cuts its way up from a place too wide for a hole and too open for a pit", async () => {
    level();
    run(`fill ${x - 4} ${y - 3} ${z - 4} ${x + 4} ${y - 1} ${z + 4} air`, "clear PerilAna", "give PerilAna stone_pickaxe", `tp PerilAna ${x + 0.5} ${y - 3} ${z + 0.5}`);
    await wait(1500);
    expect(await body.execute({ action: "go_to", x: x + 40, y, z }, 50_000)).toMatchObject({ ok: true, message: expect.stringContaining("can go on from here") });
    expect(me().y).toBeGreaterThan(y - 1.5);
  }, 70_000);

  it("gets off a ledge with a lip at head height on every side", async () => {
    level();
    run(`fill ${x - 1} ${y - 3} ${z - 1} ${x + 1} ${y - 3} ${z + 1} air`, `fill ${x} ${y - 3} ${z} ${x} ${y - 1} ${z} air`, "clear PerilAna", "give PerilAna stone_pickaxe", `tp PerilAna ${x + 0.5} ${y - 3} ${z + 0.5}`);
    await wait(1500);
    expect(await body.execute({ action: "go_to", x: x + 10, y, z }, 50_000)).toMatchObject({ ok: true });
    expect(me().y).toBeGreaterThan(y - 0.5);
  }, 70_000);

  it("lies down at dusk and waits for the night", async () => {
    level();
    run("clear PerilAna", "time set 11500", `tp PerilAna ${x + 0.5} ${y} ${z + 0.5}`, `setblock ${x + 2} ${y} ${z} white_bed[part=foot,facing=east]`, `setblock ${x + 3} ${y} ${z} white_bed[part=head,facing=east]`);
    await wait(1500);
    setTimeout(() => run("time set 12600"), 4000);
    const slept = body.execute({ action: "sleep" }, 25_000);
    await wait(2000);
    expect(body.bot.isSleeping).toBe(false);
    for (let i = 0; i < 40 && !body.bot.isSleeping; i++) await wait(250);
    expect(body.bot.isSleeping).toBe(true);
    await slept;
    run("time set 15000");
  }, 40_000);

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

  it("drops a loaf down a shaft to who is at its foot", async () => {
    level();
    const other = await MinecraftBody.connect({ username: "PerilBea", host: "127.0.0.1", port: here().port, version: "1.21.1", t0: Date.now(), wild: true });
    try {
      run(`fill ${x + 3} ${y - 6} ${z} ${x + 3} ${y - 1} ${z} air`, "gamemode survival PerilBea", "clear PerilAna", "clear PerilBea", "give PerilAna bread 2", `tp PerilAna ${x - 3 + 0.5} ${y} ${z + 0.5}`, `tp PerilBea ${x + 3 + 0.5} ${y - 6} ${z + 0.5}`);
      await wait(2000);
      expect(await body.execute({ action: "give", player: "PerilBea", item: "bread", count: 2 }, 30_000)).toMatchObject({ ok: true, message: expect.stringMatching(/down to PerilBea from \d blocks above$/) });
      await wait(3000);
      expect(other.held()).toMatchObject({ bread: 2 });
      expect(me().y).toBeGreaterThan(y - 1);
    } finally { other.quit(); }
  }, 50_000);

  it("piles up out of a shaft with bare hands and some earth, by itself or block by block", async () => {
    level();
    const down = () => run(`fill ${x + 3} ${y - 6} ${z} ${x + 3} ${y - 1} ${z} air`, "clear PerilAna", "give PerilAna dirt 8", `tp PerilAna ${x + 3 + 0.5} ${y - 6} ${z + 0.5}`);
    down();
    await wait(1500);
    expect(await body.execute({ action: "place", block: "dirt" }, 20_000)).toMatchObject({ ok: true, message: expect.stringContaining("under your feet") });
    expect(Math.round(me().y)).toBe(y - 5);
    down();
    await wait(1500);
    expect(await body.execute({ action: "go_to", x: x - 4, y, z }, 40_000)).toMatchObject({ ok: true, message: expect.stringContaining("climbed out") });
  }, 80_000);

  it("digs for what lies too deep no further down than it can walk back up", async () => {
    level();
    run(`fill ${x - 1} ${y - 6} ${z - 1} ${x + 1} ${y - 6} ${z + 1} gravel`, "clear PerilAna", `tp PerilAna ${x + 0.5} ${y} ${z + 0.5}`);
    await wait(1500);
    await body.execute({ action: "collect", block: "gravel", count: 4 }, 60_000);
    const back = await body.execute({ action: "go_to", x, y, z }, 30_000);
    expect(back).toMatchObject({ ok: true });
    expect(back.message).not.toContain("climbed");
  }, 100_000);

  it("breaks out of a tree that grew round it", async () => {
    level();
    // As Nuria stood: head in the leaves, the only way on a step up.
    run("clear PerilAna", `tp PerilAna ${x + 0.5} ${y} ${z + 0.7}`);
    await wait(1500);
    run(`fill ${x - 1} ${y} ${z - 1} ${x + 1} ${y} ${z + 1} cobblestone`, `setblock ${x} ${y} ${z} air`, `setblock ${x} ${y + 1} ${z} oak_leaves[persistent=true]`);
    await wait(1000);
    expect(await body.execute({ action: "go_to", x: x - 6, y, z }, 30_000)).toMatchObject({ ok: true, message: expect.stringMatching(/^you broke away the oak_leaves that had closed round you; .*you reached/) });
    level();
  }, 60_000);

  it("breaks out of a trunk that grew round it while it stood there", async () => {
    level();
    // As Pau stood: talking and waiting beside a sapling, with nothing to do that goes anywhere.
    run("clear PerilAna", "effect give PerilAna instant_health 1 5", `tp PerilAna ${x + 0.5} ${y} ${z + 0.5}`);
    await wait(1500);
    run(`fill ${x} ${y} ${z} ${x} ${y + 3} ${z} oak_log`);
    await body.execute({ action: "wait", seconds: 15 }, 30_000);
    await wait(8000);
    expect(body.bot.health).toBeGreaterThan(8);
    expect(body.bot.blockAt(me().offset(0, 1.62, 0))!.name).toBe("air");
    level();
  }, 60_000);

  it("walks round the mouth of a cave that lies straight on its way", async () => {
    level();
    // A hill with a dead-end cave in it, forty blocks deep, open toward where one comes from.
    run("kill @e[type=item]", "clear PerilAna", `fill ${x + 6} ${y} ${z - 6} ${x + 50} ${y + 6} ${z + 6} stone`, `fill ${x + 6} ${y} ${z} ${x + 46} ${y + 1} ${z} air`);
    run(`fill ${x - 2} ${y} ${z - 12} ${x + 5} ${y + 6} ${z + 12} air`, `fill ${x} ${y - 1} ${z - 12} ${x + 60} ${y - 1} ${z + 12} grass_block`, `fill ${x + 6} ${y} ${z - 12} ${x + 60} ${y + 6} ${z - 7} air`, `fill ${x + 6} ${y} ${z + 7} ${x + 60} ${y + 6} ${z + 12} air`, `tp PerilAna ${x + 0.5} ${y} ${z + 0.5}`);
    await wait(2000);
    await body.execute({ action: "explore", direction: "east", blocks: 58 }, 60_000);
    expect(me().x).toBeGreaterThan(x + 40);
    expect(body.bot.blockAt(me().offset(0, 3, 0))!.boundingBox).toBe("empty");
    run(`fill ${x + 6} ${y} ${z - 6} ${x + 50} ${y + 6} ${z + 6} air`);
  }, 90_000);

  it("has eaten when it says so", async () => {
    level();
    run("clear PerilAna", "give PerilAna bread 3", `tp PerilAna ${x + 0.5} ${y} ${z + 0.5}`, "difficulty easy", "effect give PerilAna hunger 30 255");
    for (let i = 0; i < 60 && body.food() > 8; i++) await wait(250);
    run("effect clear PerilAna");
    await wait(500);
    for (const left of [2, 1]) {
      const food = body.food();
      expect(await body.execute({ action: "eat", item: "bread" }, 20_000)).toMatchObject({ ok: true, message: expect.stringContaining(`food is now ${food + 5}/20`) });
      expect(body.held()).toMatchObject({ bread: left });
    }
    run("difficulty peaceful");
  }, 60_000);

  it("digs through to who is shut in close by, with bare hands, and hands over a loaf", async () => {
    level();
    const other = await MinecraftBody.connect({ username: "PerilBea", host: "127.0.0.1", port: here().port, version: "1.21.1", t0: Date.now(), wild: true });
    try {
      // Two pockets in the rock with two blocks of stone between them, as Rosa and Joan stood.
      run(`fill ${x} ${y - 6} ${z} ${x} ${y - 1} ${z} air`, `fill ${x + 3} ${y - 6} ${z} ${x + 3} ${y - 5} ${z} air`, "gamemode survival PerilBea", "clear PerilAna", "clear PerilBea", "give PerilAna bread 1", `tp PerilAna ${x + 0.5} ${y - 6} ${z + 0.5}`, `tp PerilBea ${x + 3 + 0.5} ${y - 6} ${z + 0.5}`);
      await wait(2000);
      const seen = body.observe();
      expect(seen.nearbyPlayers).toMatchObject([{ name: "PerilBea", walled: true }]);
      expect(seen.world!.join("; ")).toContain("cuts steps up out of it, slowly with bare hands");
      expect(await body.execute({ action: "give", player: "PerilBea", item: "bread", count: 1 }, 60_000)).toMatchObject({ ok: true });
      await wait(3000);
      expect(other.held()).toMatchObject({ bread: 1 });
    } finally { other.quit(); }
  }, 90_000);
});
