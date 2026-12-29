// pnpm test:e2e: needs Docker and the accepted EULA; restores snapshot base and starts the server.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { here } from "../src/world/minecraft/which.js";
import { loadEnv } from "../src/env.js";
import { MinecraftBody } from "../src/world/minecraft/body.js";
import { groundY } from "../src/world/minecraft/grove.js";
import { Pad } from "../src/world/minecraft/pad.js";
import { rcon, restore } from "../src/world/minecraft/server.js";
import { baseSnapshot } from "./e2e-world.js";

/** place_at lays blocks on a pad's slots, replaces what is there, and the pad reads them back. */
describe("a pad", () => {
  let body: MinecraftBody, pad: Pad;

  beforeAll(async () => {
    loadEnv();
    await restore(await baseSnapshot());
    body = await MinecraftBody.connect({ username: "PadAna", host: "127.0.0.1", port: here().port, version: "1.21.1", t0: Date.now() });
    for (const c of ["clear @a", "kill @e[type=item]", "time set day", "spreadplayers 0 0 2 4 false @a"]) rcon(c);
    await new Promise((r) => setTimeout(r, 3000)); // chunks arrive
    const me = body.bot.entity.position.floored();
    pad = new Pad("test", { x: me.x - 2, z: me.z - 5 }, 4, rcon);
    pad.build(groundY(body.bot, me.x, me.z - 5));
    rcon("tp PadAna " + `${me.x} ${groundY(body.bot, me.x, me.z - 5) + 1} ${me.z - 3}`);
    for (const c of ["give PadAna red_wool 4", "give PadAna blue_wool 4"]) rcon(c);
    body.pads = [pad];
    await new Promise((r) => setTimeout(r, 1500));
  });
  afterAll(() => body?.quit());

  it("starts empty", () => {
    expect(pad.read(body.bot)).toEqual(["empty", "empty", "empty", "empty"]);
  });

  it("takes a block in a slot, and replaces it with another", async () => {
    expect((await body.execute({ action: "place_at", block: "red_wool", slot: 1 }, 20_000)).ok).toBe(true);
    expect((await body.execute({ action: "place_at", block: "blue_wool", slot: 3 }, 20_000)).ok).toBe(true);
    expect((await body.execute({ action: "place_at", block: "blue_wool", slot: 1 }, 20_000)).ok).toBe(true);
    await new Promise((r) => setTimeout(r, 500));
    expect(pad.read(body.bot)).toEqual(["blue_wool", "empty", "blue_wool", "empty"]);
    expect(pad.describe(body.bot)).toBe("slot 1 blue_wool, slot 2 empty, slot 3 blue_wool, slot 4 empty");
  });

  it("refuses a slot the pad does not have, and a block the agent does not hold", async () => {
    expect(await body.execute({ action: "place_at", block: "red_wool", slot: 9 }, 10_000)).toMatchObject({ ok: false, message: expect.stringMatching(/slots 1 to 4/) });
    expect(await body.execute({ action: "place_at", block: "green_wool", slot: 2 }, 10_000)).toMatchObject({ ok: false, message: "you have no green_wool" });
  });

  it("refuses a block a slot already holds, and says when the pad is full", async () => {
    expect(await body.execute({ action: "place_at", block: "blue_wool", slot: 1 }, 10_000)).toEqual({
      ok: false, message: "slot 1 already has blue_wool, so nothing changed; 2 of 4 slots filled, empty: 2, 4",
    });
    for (const slot of [2, 4]) expect((await body.execute({ action: "place_at", block: "red_wool", slot }, 20_000)).ok).toBe(true);
    await new Promise((r) => setTimeout(r, 500));
    expect(await body.execute({ action: "place_at", block: "red_wool", slot: 4 }, 10_000)).toMatchObject({
      ok: false, message: expect.stringMatching(/^slot 4 already has red_wool, so nothing changed; the pad is full \(4 of 4 slots filled\)/),
    });
  });

  it("is cleared by the world", async () => {
    pad.clear();
    await new Promise((r) => setTimeout(r, 500));
    expect(pad.read(body.bot)).toEqual(["empty", "empty", "empty", "empty"]);
  });
});
