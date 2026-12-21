import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Action } from "../src/agent/actions.js";
import type { RunLog } from "../src/sim/log.js";
import { smokeCheck } from "../src/sim/smoke.js";
import { placeGrounds } from "../src/world/grounds.js";

const CAMPUS = JSON.parse(readFileSync(join(import.meta.dirname, "../scenarios/campus-life.json"), "utf8"));
const patches = placeGrounds(CAMPUS.grounds, { x: 0, z: 0 }, () => 0, [{ x1: -48, z1: -49, x2: 48, z2: 49, floorY: 63 }]);

/** A body that walks and collects as told, holding what the commands hand it. */
function fakeBody(o: { unreachable?: string; refuses?: string } = {}) {
  const held: Record<string, number> = {}, acts: Action[] = [];
  const body = {
    name: "Hugo",
    where: () => ({ x: 1, y: 65, z: -30 }),
    count: (item: string) => held[item] ?? 0,
    async execute(a: Action) {
      acts.push(a);
      if (a.action === "go_to") return a.z === -50 && a.x === -11 && o.unreachable === "the wood" ? { ok: false, message: "you could not reach -11 64 -50; you stopped 15 blocks away (out of time)" } : { ok: true, message: "you reached" };
      if (a.action === "collect") return a.block === o.refuses ? { ok: false, message: `no ${a.block} within 32 blocks` } : { ok: true, message: `you collected 1 ${a.block}` };
      return { ok: false, message: "?" };
    },
  };
  const rcon = (cmd: string) => {
    const m = /^(?:minecraft:)?give \S+ (?:minecraft:)?(\S+) (\d+)$/.exec(cmd);
    if (m) held[m[1]] = (held[m[1]] ?? 0) + Number(m[2]);
    if (/^clear \S+$/.test(cmd)) for (const k of Object.keys(held)) delete held[k];
    return "";
  };
  return { body, acts, rcon, held };
}
const log = { event: () => {} } as unknown as RunLog;
const now = async () => {};

describe("the smoke check before a run", () => {
  it("passes when the meal and a piece are handed and every patch is walked to and gathered from, and leaves the body empty-handed", async () => {
    const f = fakeBody();
    const failed = await smokeCheck({
      body: f.body, patches, rcon: f.rcon, log, timeoutMs: 20_000, sleep: now,
      meal: { give: (n, items) => { for (const [i, k] of Object.entries(items)) f.rcon(`give ${n} minecraft:${i} ${k}`); }, dish: { cooked_beef: 2 } },
      piece: { hand: (n, give) => { for (const [i, k] of Object.entries(give)) f.rcon(`give ${n} ${i} ${k}`); }, items: { cobblestone: 3 } },
    });
    expect(failed).toEqual([]);
    expect(f.acts).toEqual([
      { action: "go_to", x: -11, y: 64, z: -50 }, { action: "collect", block: "oak_log", count: 1 },
      { action: "go_to", x: 6, y: 64, z: -52 }, { action: "collect", block: "cobblestone", count: 1 },
      { action: "go_to", x: -30, y: 64, z: -52 }, { action: "collect", block: "sugar_cane", count: 1 },
    ]);
    expect(f.held).toEqual({});
  });

  it("names each thing that failed: a meal the server never handed, a patch out of reach, a collect refused", async () => {
    const f = fakeBody({ unreachable: "the wood", refuses: "sugar_cane" });
    const failed = await smokeCheck({
      body: f.body, patches, rcon: f.rcon, log, timeoutMs: 20_000, sleep: now,
      // The kit's /give answered instead of Minecraft's (#88 until #93): nothing arrives.
      meal: { give: () => {}, dish: { cooked_beef: 2 } },
    });
    expect(failed).toEqual([
      "the meal: Hugo was not handed 2 cooked_beef (holds 0)",
      "the wood: you could not reach -11 64 -50; you stopped 15 blocks away (out of time)",
      "the pond: collecting sugar_cane: no sugar_cane within 32 blocks",
    ]);
  });
});
