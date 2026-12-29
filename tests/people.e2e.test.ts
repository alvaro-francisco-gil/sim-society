// pnpm test:e2e: needs Docker and the accepted EULA; restores snapshot base and starts the server.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import mineflayer, { type Bot } from "mineflayer";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { here } from "../src/world/minecraft/which.js";
import { loadEnv } from "../src/env.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import type { RunEvent } from "../src/sim/log.js";
import { runInMinecraft } from "../src/sim/minecraft-run.js";
import { Scenario } from "../src/sim/scenario.js";
import { rcon, restore } from "../src/world/minecraft/server.js";
import { baseSnapshot } from "./e2e-world.js";

/** A person under the run's bank and rules: a plain Mineflayer bot stands in for a real client. */
const scenario = Scenario.parse({
  id: "e2e-people",
  description: "A person sees the zones fenced, pays, buys, is refused speech, is put in adventure mode and is moved out of a closed zone.",
  world: "A field with a hall.",
  agents: [{ name: "PplTea", description: "" }, { name: "PplAna", description: "" }],
  humans: ["Guest"],
  humanJoinSeconds: 20,
  setup: ["time set day", "weather clear"],
  spread: { biome: "minecraft:plains", radius: 3 },
  zones: [{ name: "hall", x1: -5, z1: -5, x2: 5, z2: 5 }, { name: "yard", x1: 60, z1: -5, x2: 70, z2: 5 }],
  economy: { start: 10, pay: { radius: 30 }, shop: [{ item: "hint", price: 4, text: "lay red first" }], earn: [{ kind: "wage", phases: ["market"], amount: 2 }] },
  institution: {
    roles: { assigned: { PplTea: "teacher" }, default: "student" },
    timetable: [
      { name: "lecture", seconds: 14, open: ["hall"], speech: "hierarchical", actions: { student: ["whisper", "wait"], teacher: ["say", "wait"] } },
      { name: "market", seconds: 14, open: ["yard"], speech: "flat" },
    ],
  },
  budget: { seconds: 28, stepsPerAgent: 20 },
  actionTimeoutSeconds: 10,
});

describe("a person under the run's bank and rules", () => {
  let guest: Bot;
  let events: RunEvent[];
  let dir: string;
  const modes: string[] = [];
  /** Red wool (the hall's corners) and fence posts the person's client sees within 40 blocks. */
  const marks = () => ({
    wool: guest.findBlocks({ matching: guest.registry.blocksByName.red_wool.id, maxDistance: 40, count: 100 }).length,
    fence: guest.findBlocks({ matching: guest.registry.blocksByName.oak_fence.id, maxDistance: 40, count: 100 }).length,
  });
  let during = { wool: 0, fence: 0 };

  beforeAll(async () => {
    loadEnv();
    await restore(await baseSnapshot());
    guest = mineflayer.createBot({ username: "Guest", host: "127.0.0.1", port: here().port, version: "1.21.1", auth: "offline" });
    await new Promise<void>((r) => guest.once("spawn", () => r()));
    guest.on("game", () => { modes.push(guest.game.gameMode); });
    guest.once("forcedMove", () => {
      const at = (s: number, f: () => void) => setTimeout(f, s * 1000);
      at(4, () => guest.chat("hello all"));                    // refused: a student may only whisper in the lecture
      at(5, () => guest.chat("!pay PplTea 3"));
      at(6, () => guest.chat("!buy hint"));
      at(7, () => guest.whisper("PplTea", "a question"));      // allowed: to the lead
      at(10, () => { during = marks(); });
      at(19, () => rcon("execute at PplTea run tp Guest ~40 ~5 ~"));  // out of the hall, now closed
      at(22, () => rcon("execute at PplTea run tp Guest ~ ~2 ~"));    // back in: refused
    });
    const backend = new ScriptedBackend("people", () => '{"action":"wait","seconds":2}');
    const run = await runInMinecraft({ scenario, scenarioSha256: "e2e", backend, label: "e2e", seed: 0, freshWorld: false });
    dir = run.dir;
    events = readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    await new Promise((r) => setTimeout(r, 1000)); // the client receives the fences coming down
  }, 180_000);
  afterAll(() => guest?.quit());

  it("sees the hall fenced, red corners two high, and nothing of it left after the run", () => {
    expect(during.wool).toBe(8);
    expect(during.fence).toBe(16);
    expect(marks()).toEqual({ wool: 0, fence: 0 });
  });

  it("pays, buys and earns a wage through the run's bank", () => {
    const economy = JSON.parse(readFileSync(join(dir, "economy.json"), "utf8"));
    expect(economy.balances).toMatchObject({ Guest: 10 - 3 - 4 + 2, PplTea: 10 + 3 + 2 });
    const acts = events.filter((e) => e.agent === "Guest" && e.type === "action").map((e) => e.action);
    expect(acts).toContainEqual({ action: "pay", player: "PplTea", amount: 3 });
    expect(acts).toContainEqual({ action: "buy", item: "hint" });
  });

  it("is not heard when the speech rule refuses, and is when it allows", () => {
    const heard = (agent: string) => events.filter((e) => e.type === "observation" && e.agent === agent)
      .flatMap((e) => (e.observation as { chat: { from: string; text: string }[] }).chat).filter((c) => c.from === "Guest");
    expect([...heard("PplTea"), ...heard("PplAna")].map((c) => c.text)).toEqual(["a question"]);
    expect(events).toContainEqual(expect.objectContaining({ type: "institution", kind: "refused", agent: "Guest", rule: "actions", action: "say", human: true }));
  });

  it("plays the lecture in adventure mode and the market in survival", () => {
    expect(modes).toContain("adventure");
    expect(guest.game.gameMode).toBe("survival");
  });

  it("is moved back out of a closed zone", () => {
    expect(events).toContainEqual(expect.objectContaining({ type: "institution", kind: "refused", agent: "Guest", rule: "zone", period: "market" }));
    const roles = events.find((e) => e.type === "institution" && e.kind === "roles");
    expect(roles?.roles).toMatchObject({ Guest: "student", PplTea: "teacher" });
  });
});
