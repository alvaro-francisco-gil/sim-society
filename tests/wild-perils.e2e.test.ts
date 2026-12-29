// pnpm test:e2e tests/wild-perils.e2e.test.ts: needs Docker and the accepted EULA; restores snapshot base and starts the server.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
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

  beforeAll(async () => {
    loadEnv();
    await restore(await baseSnapshot());
    body = await MinecraftBody.connect({ username: "PerilAna", host: "127.0.0.1", port: 25565, version: "1.21.1", t0: Date.now(), wild: true });
    run("gamemode survival PerilAna", "clear PerilAna", "gamerule doDaylightCycle false", "gamerule doMobSpawning false", "time set 15000", "spreadplayers 0 0 2 8 false PerilAna");
    await wait(3000);
    ({ x, z } = me().floored());
    y = groundY(body.bot, x, z) + 1;
    run(`fill ${x - 12} ${y} ${z - 12} ${x + 12} ${y + 5} ${z + 12} air`, `fill ${x - 12} ${y - 1} ${z - 12} ${x + 12} ${y - 1} ${z + 12} grass_block`, `fill ${x - 12} ${y - 7} ${z - 12} ${x + 12} ${y - 2} ${z + 12} stone`);
  });
  afterAll(() => {
    run("kill @e[type=zombie]", "difficulty peaceful", "gamerule doMobSpawning true", "gamerule doDaylightCycle true");
    body?.quit();
  });

  it("keeps its head over water that plants grow in", async () => {
    run(`fill ${x + 5} ${y - 4} ${z} ${x + 7} ${y - 2} ${z + 2} water`, `fill ${x + 5} ${y - 1} ${z} ${x + 7} ${y - 1} ${z + 2} air`, `fill ${x + 5} ${y - 5} ${z} ${x + 7} ${y - 5} ${z + 2} dirt`);
    run(`setblock ${x + 6} ${y - 4} ${z + 1} tall_seagrass[half=lower]`, `setblock ${x + 6} ${y - 3} ${z + 1} tall_seagrass[half=upper]`, `tp PerilAna ${x + 6}.5 ${y - 4} ${z + 1}.5`);
    await wait(4000);
    expect(me().y + 1.62).toBeGreaterThan(y - 1.2);
  });

  it("climbs out of a flooded pocket under the ground", async () => {
    run(`fill ${x - 6} ${y - 6} ${z} ${x - 6} ${y - 4} ${z} air`, `fill ${x - 6} ${y - 6} ${z} ${x - 6} ${y - 5} ${z} water`, "give PerilAna stone_pickaxe", `tp PerilAna ${x - 6}.5 ${y - 6} ${z}.5`);
    await wait(2000);
    expect(await body.execute({ action: "go_to", x, y, z }, 60_000)).toMatchObject({ ok: true, message: expect.stringContaining("climbed out") });
  }, 70_000);

  it("stops waiting when a monster comes, and runs once struck", async () => {
    run("difficulty hard", `tp PerilAna ${x}.5 ${y} ${z}.5`);
    await wait(1500);
    run(`summon zombie ${x - 7} ${y} ${z} {IsBaby:0b}`);
    expect(await body.execute({ action: "wait", seconds: 20 }, 60_000)).toMatchObject({ ok: true, message: expect.stringContaining("until a zombie came") });
    for (let i = 0; i < 40 && body.health() === 20; i++) await wait(250);
    await wait(3000);
    expect(body.observe().feel).toContain("by a zombie, and you ran from it");
    expect(body.health()).toBeGreaterThan(8);
  }, 40_000);
});
