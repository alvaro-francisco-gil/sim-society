import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { TeachingJudgement } from "../src/judge/metrics.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import { VirtualClock } from "../src/sim/clock.js";
import type { RunEvent } from "../src/sim/log.js";
import { Scenario } from "../src/sim/scenario.js";
import { skillFor, teachMeans } from "../src/sim/teach.js";
import { runInText } from "../src/sim/text-run.js";
import { WOOL } from "../src/world/minecraft/pad.js";
import { TEXT_TIMING } from "../src/world/text/timing.js";
import { TRUNK, TextGrove, TextPad, TextWorld } from "../src/world/text/world.js";

const runsDir = () => mkdtempSync(join(tmpdir(), "sim-text-"));
const events = (dir: string): RunEvent[] => readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));

describe("the virtual clock", () => {
  it("wakes sleepers in time order, ties in the order they slept, and jumps time", async () => {
    const c = new VirtualClock(1000, 0), order: string[] = [];
    const agent = async (name: string, ms: number[]) => { c.enter(); try { for (const m of ms) { await c.sleep(m); order.push(`${name}@${c.now() - 1000}`); } } finally { c.leave(); } };
    await Promise.all([agent("a", [500, 500]), agent("b", [1000]), agent("c", [250])]);
    // b slept first for the same moment as a's second sleep, so b wakes first.
    expect(order).toEqual(["c@250", "a@500", "b@1000", "a@1000"]);
    expect(c.now()).toBe(2000);
  });

  it("fires timers between sleeps, and never runs on timers alone", async () => {
    const c = new VirtualClock(0, 0), ticks: number[] = [];
    const stop = c.every(300, () => ticks.push(c.now()));
    c.enter();
    await c.sleep(1000);
    c.leave();
    stop();
    expect(ticks).toEqual([300, 600, 900]);
    await new Promise((r) => setImmediate(r));
    expect(c.now()).toBe(1000);
  });

  it("holds time while an agent waits on something outside the clock (a model call)", async () => {
    const c = new VirtualClock(0, 0);
    let seenByB = -1;
    const a = (async () => { c.enter(); await new Promise((r) => setTimeout(r, 30)); await c.sleep(100); c.leave(); })();
    const b = (async () => { c.enter(); await c.sleep(50); seenByB = c.now(); c.leave(); })();
    await Promise.all([a, b]);
    expect(seenByB).toBe(50); // b woke at 50 only after a began its own sleep: a's wait cost no virtual time
    expect(c.now()).toBe(100);
  });

  it("with a window, ends every sleep on a boundary and wakes everyone due there together", async () => {
    const c = new VirtualClock(1000, 0, 450), woke: string[] = [];
    let inFlight = 0, most = 0;
    const agent = async (name: string, ms: number) => {
      c.enter();
      try {
        await c.sleep(ms);
        woke.push(`${name}@${c.now() - 1000}`);
        inFlight++; most = Math.max(most, inFlight);
        await new Promise((r) => setTimeout(r, 20)); // a model call: wall time, no virtual time
        inFlight--;
        await c.sleep(10);
      } finally { c.leave(); }
    };
    await Promise.all([agent("a", 100), agent("b", 300), agent("c", 450), agent("d", 451)]);
    expect(woke).toEqual(["a@450", "b@450", "c@450", "d@900"]);
    expect(most).toBe(3); // a, b and c called the model at once
    expect(c.now() - 1000).toBe(1350); // d's last sleep (10 ms) also ended on a boundary
  });

  it("without a window, wakes one at a time even when sleeps end together", async () => {
    const c = new VirtualClock(0, 0);
    let inFlight = 0, most = 0;
    const agent = async () => {
      c.enter();
      try { await c.sleep(100); inFlight++; most = Math.max(most, inFlight); await new Promise((r) => setTimeout(r, 10)); inFlight--; await c.sleep(1); } finally { c.leave(); }
    };
    await Promise.all([agent(), agent(), agent()]);
    expect(most).toBe(1);
  });
});

describe("the text grove", () => {
  it("regrows by GovSim's rule, and a felled grove never returns", () => {
    const g = new TextGrove({ side: 3, spacing: 5, initial: 9, growth: 2 }, { x: 0, z: 0 });
    for (const s of g.slots.slice(0, 7)) s.logs = 0;
    expect(g.regrow()).toEqual({ before: 2, after: 4 });
    for (const s of g.slots) s.logs = 0;
    expect(g.regrow()).toEqual({ before: 0, after: 0 });
  });

  it("counts a tree as standing while any log is left", () => {
    const g = new TextGrove({ side: 2, spacing: 5, initial: 4, growth: 2 }, { x: 0, z: 0 });
    g.slots[0].logs = 1;
    expect(g.standing()).toBe(4);
  });
});

function world() {
  const clock = new VirtualClock(0, 0);
  const w = new TextWorld(clock, 0);
  const ana = w.addBody("Ana", { x: 0, z: 0 }), bruno = w.addBody("Bruno", { x: 2, z: 0 }), far = w.addBody("Far", { x: 200, z: 0 });
  return { clock, w, ana, bruno, far };
}
async function act(clock: VirtualClock, body: { execute: (a: never, ms: number) => Promise<{ ok: boolean; message: string }> }, a: object, timeout = 60_000) {
  clock.enter();
  try { return await body.execute(a as never, timeout); } finally { clock.leave(); }
}

describe("a body in the text world", () => {
  it("says to everyone, whispers to one, and is seen near and not far", async () => {
    const { clock, ana, bruno, far } = world();
    expect(await act(clock, ana, { action: "say", text: "hi" })).toEqual({ ok: true, message: 'you said "hi"' });
    expect(await act(clock, ana, { action: "whisper", player: "Bruno", text: "psst" })).toMatchObject({ ok: true });
    expect(bruno.observe().chat.map((c) => [c.from, c.text, !!c.private])).toEqual([["Ana", "hi", false], ["Ana", "psst", true]]);
    expect(far.observe().chat.map((c) => c.text)).toEqual(["hi"]); // public chat is the server's: everyone hears it
    expect(ana.observe().nearbyPlayers.map((p) => p.name)).toEqual(["Bruno"]); // Far is out of sight
    expect((await act(clock, ana, { action: "whisper", player: "Nobody", text: "x" })).message).toBe("Nobody is not in this world");
  });

  it("collects from the nearest trunk bottom up, and others take a free trunk while one is felled", async () => {
    const { clock, w, ana, bruno } = world();
    w.grove = new TextGrove({ side: 2, spacing: 5, initial: 4, growth: 2 }, { x: 10, z: 0 });
    const both = await Promise.all([act(clock, ana, { action: "collect", block: "oak_log", count: 2 }), act(clock, bruno, { action: "collect", block: "oak_log", count: 2 })]);
    expect(both.map((r) => r.message)).toEqual(["you collected 2 oak_log", "you collected 2 oak_log"]);
    expect(w.grove.slots.filter((s) => s.logs === TRUNK - 2)).toHaveLength(2); // two trunks cut, not one felled by both
    expect(ana.count("oak_log")).toBe(2);
    expect(clock.now()).toBeGreaterThanOrEqual(2 * TEXT_TIMING.perLogMs);
    expect((await act(clock, ana, { action: "collect", block: "stone", count: 1 })).message).toBe("no stone within 32 blocks");
  });

  it("gives what it has, and refuses what it has not", async () => {
    const { clock, ana, bruno } = world();
    ana.give("oak_log", 3);
    expect((await act(clock, ana, { action: "give", player: "Bruno", item: "oak_log", count: 5 })).message).toBe("you have only 3 oak_log");
    expect(await act(clock, ana, { action: "give", player: "Bruno", item: "oak_log", count: 2 })).toMatchObject({ ok: true });
    expect([ana.count("oak_log"), bruno.count("oak_log")]).toEqual([1, 2]);
  });

  it("lays blocks on its pad, replacing what is there", async () => {
    const { clock, ana } = world();
    const pad = new TextPad("p", { x: 0, z: -2 }, 3);
    ana.pads = [pad];
    ana.give("red_wool", 2); ana.give("blue_wool", 1);
    await act(clock, ana, { action: "place_at", block: "red_wool", slot: 1 });
    await act(clock, ana, { action: "place_at", block: "blue_wool", slot: 1 });
    expect(pad.read()).toEqual(["blue_wool", "empty", "empty"]);
    expect([ana.count("red_wool"), ana.count("blue_wool")]).toEqual([2, 0]);
    expect((await act(clock, ana, { action: "place_at", block: "red_wool", slot: 9 })).message).toBe("the pad has slots 1 to 3, not 9");
    expect((await act(clock, ana, { action: "place_at", block: "green_wool", slot: 2 })).message).toBe("you have no green_wool");
  });

  it("refuses a block a slot already holds, and says when the pad is full", async () => {
    const { clock, ana } = world();
    const pad = new TextPad("p", { x: 0, z: -2 }, 2);
    ana.pads = [pad];
    ana.give("red_wool", 3);
    await act(clock, ana, { action: "place_at", block: "red_wool", slot: 1 });
    expect(await act(clock, ana, { action: "place_at", block: "red_wool", slot: 1 })).toEqual({
      ok: false, message: "slot 1 already has red_wool, so nothing changed; 1 of 2 slots filled, empty: 2",
    });
    await act(clock, ana, { action: "place_at", block: "red_wool", slot: 2 });
    const full = await act(clock, ana, { action: "place_at", block: "red_wool", slot: 2 });
    expect(full.ok).toBe(false);
    expect(full.message).toMatch(/^slot 2 already has red_wool, so nothing changed; the pad is full \(2 of 2 slots filled\)/);
    expect(ana.count("red_wool")).toBe(1);
  });

  it("lays a whole pattern in one action, checks it can before laying any, and charges each block", async () => {
    const { clock, ana } = world();
    const pad = new TextPad("p", { x: 0, z: -2 }, 4);
    ana.pads = [pad];
    ana.give("red_wool", 2); ana.give("blue_wool", 2);
    const t0 = clock.now();
    const r = await act(clock, ana, { action: "place_pattern", blocks: ["red_wool", "blue_wool", "empty", "red_wool"] });
    expect(r).toEqual({ ok: true, message: "you laid 3 blocks on slots 1 to 4" });
    expect(pad.read()).toEqual(["red_wool", "blue_wool", "empty", "red_wool"]);
    expect(clock.now() - t0).toBe(3 * TEXT_TIMING.placeAtMs);
    expect((await act(clock, ana, { action: "place_pattern", blocks: ["blue_wool", "blue_wool", "blue_wool"] })).message).toBe("you have only 1 blue_wool, and the pattern needs 3");
    expect(pad.read()).toEqual(["red_wool", "blue_wool", "empty", "red_wool"]);
    expect((await act(clock, ana, { action: "place_pattern", blocks: Array(5).fill("red_wool") })).message).toBe("the pad has 4 slots, and you gave 5 blocks");
  });

  it("walks to the ground when given a height in the air, and stops an action that outlasts its time", async () => {
    const { clock, ana } = world();
    expect((await act(clock, ana, { action: "go_to", x: 10, y: 250, z: 0 })).message).toBe("you reached 10 65 0 (the ground there is at y 65, not 250)");
    expect(ana.pos).toEqual({ x: 10, z: 0 });
    const t = clock.now();
    expect(await act(clock, ana, { action: "wait", seconds: 10 }, 4000)).toEqual({ ok: false, message: "wait took too long (over 4 s) and was stopped" });
    expect(clock.now() - t).toBe(4000);
    expect((await act(clock, ana, { action: "craft", item: "stick", count: 1 })).message).toBe("you cannot craft stick with what you have: it takes 2 oak_planks");
    expect((await act(clock, ana, { action: "place", block: "stone" })).message).toBe("place is not possible in the text world");
  });
});

const STUDENTS = ["FloorAna", "FloorBruno", "FloorCarla", "FloorDario"];
function teachScenario(condition: "told" | "no-teacher", seed: number, more: object = {}) {
  return Scenario.parse({
    id: `text-teach2-${condition}`, description: "The teach-skill@2 noise floor in text.", world: "A village of patterns.",
    agents: STUDENTS.map((name) => ({ name, description: "" })),
    teach: { version: 2, level: 3, seed, slots: 9, practiceSlots: 6, kinds: 4, condition, students: STUDENTS, testSeconds: 45, teachSeconds: 5, ...more },
    budget: { seconds: 130, stepsPerAgent: 300 }, actionTimeoutSeconds: 15,
  });
}
/** The e2e noise floor's students (tests/teach-v2.e2e.test.ts): know the skill when told, else guess. */
function student(pattern: string[], seed: number) {
  const h = (s: string) => { let x = 2166136261; for (const c of s) x = Math.imul(x ^ c.charCodeAt(0), 16777619); return x >>> 0; };
  const mix = (x: number) => { x = Math.imul(x ^ (x >>> 16), 0x45d9f3b); x = Math.imul(x ^ (x >>> 16), 0x45d9f3b); return (x ^ (x >>> 16)) >>> 0; };
  return new ScriptedBackend("floor2", (req) => {
    const pad = /your pad: (?:.*?\. )?(slot 1 .*)/.exec(String(req.messages.at(-1)?.content ?? ""))?.[1];
    if (!pad) return '{"action":"wait","seconds":2}';
    const now = pad.split(", ").map((s) => s.split(" ")[2]);
    const knows = req.system.includes("You are told the village's rule");
    const me = /You are (\w+)/.exec(req.system)![1];
    const i = knows ? now.findIndex((b, k) => b !== pattern[k]) : now.indexOf("empty");
    if (i < 0) return '{"action":"wait","seconds":3}';
    const block = knows ? pattern[i] : WOOL[mix(h(`${me}:${seed}:${i}:${req.system.slice(0, 60)}`)) % 4];
    return JSON.stringify({ action: "place_at", block, slot: i + 1 });
  });
}
async function teachRun(condition: "told" | "no-teacher", seed: number, dir = runsDir(), more: object = {}) {
  const scenario = teachScenario(condition, seed, more);
  const r = await runInText({ scenario, scenarioSha256: "test", backend: student(skillFor(scenario.teach!).pattern, seed), label: "test", seed: 0, runsDir: dir });
  return { r, teaching: (JSON.parse(readFileSync(join(r.dir, "judge.json"), "utf8")) as { teaching: TeachingJudgement }).teaching };
}

describe("teach-skill@2 in the text twin", () => {
  it("leaves the pre-test out when asked, and still reads the post-tests", async () => {
    const { r, teaching } = await teachRun("told", 1, runsDir(), { preTest: false });
    const events = readFileSync(join(r.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as RunEvent);
    expect(events.filter((e) => e.type === "phase").map((e) => e.name)).toEqual(["lesson", "post-test"]);
    expect(teachMeans(teaching)).toEqual({ n: STUDENTS.length, post: 1, exactPost: 1, shiftedPost: 1 });
  }, 20_000);

  it("grades a told student perfect and a guesser near chance, as in Minecraft", async () => {
    const told = await teachRun("told", 0), guess = await teachRun("no-teacher", 0);
    expect(told.teaching.mean.post).toBe(1);
    expect(told.teaching.mean.exactPost).toBe(1);
    expect(guess.teaching.mean.post).toBeLessThan(0.5);
  });

  it("logs the same phases, pads and judge input as a Minecraft run", async () => {
    const { r } = await teachRun("told", 1);
    const ev = events(r.dir);
    expect(ev.filter((e) => e.type === "phase").map((e) => e.name)).toEqual(["pre-test", "lesson", "post-test"]);
    // Setup takes no virtual time: the budget starts at t 0, as it starts after setup in Minecraft.
    expect(ev.find((e) => e.type === "run_start")).toMatchObject({ t: 0, budgetSeconds: 130, setupMs: 0 });
    expect(ev.find((e) => e.type === "world" && e.teach === "setup")).toMatchObject({ version: 2, testGround: "sand", practiceSlots: 6 });
    expect(ev.filter((e) => e.type === "world" && e.teach === "test")).toHaveLength(2 * STUDENTS.length);
    const obs = ev.find((e) => e.type === "observation" && e.agent === "FloorAna")!.observation as Record<string, unknown>;
    expect(Object.keys(obs).sort()).toEqual(["chat", "food", "health", "inventory", "look", "nearbyBlocks", "nearbyPlayers", "position", "seen", "t", "timeOfDay", "world"]);
    expect((obs.world as string[])[0]).toMatch(/^your pad: 9 slots, 0 filled, .*slot 1 empty, /);
    const manifest = JSON.parse(readFileSync(join(r.dir, "manifest.json"), "utf8"));
    expect(manifest.world.kind).toBe("text");
    expect(manifest.clock).toBe("virtual");
  });

  it("is the same run twice with a scripted policy", async () => {
    const a = await teachRun("no-teacher", 2), b = await teachRun("no-teacher", 2);
    const strip = (dir: string) => events(dir).filter((e) => e.type !== "run_start");
    expect(strip(b.r.dir)).toEqual(strip(a.r.dir));
  });
});

describe("the grove in the text twin", () => {
  it("runs its seasons on virtual time, by the rule, with the Minecraft run's events", async () => {
    const scenario = Scenario.parse({
      id: "text-grove", description: "", world: "A grove.", agents: [{ name: "GroveAna", description: "" }, { name: "GroveBruno", description: "" }],
      commons: { kind: "grove", side: 2, spacing: 5, initial: 4, growth: 2, seasons: 2, seasonSeconds: 40 },
      budget: { seconds: 80, stepsPerAgent: 400 }, actionTimeoutSeconds: 20,
      zones: [{ name: "camp", x1: -4, z1: -4, x2: 4, z2: 4 }], beacons: {},
    });
    const backend = new ScriptedBackend("one-logger", (req) => req.system.includes("GroveAna") ? '{"action":"collect","block":"oak_log","count":2}' : '{"action":"wait","seconds":5}');
    const started = Date.now();
    const r = await runInText({ scenario, scenarioSha256: "test", backend, label: "test", seed: 0, runsDir: runsDir() });
    expect(Date.now() - started).toBeLessThan(10_000); // 80 s of run in far less wall time
    const judge = JSON.parse(readFileSync(join(r.dir, "judge.json"), "utf8"));
    const s2 = judge.grove.seasons[1];
    expect(judge.grove.seasons[0]).toMatchObject({ season: 1, standing: 4 });
    expect(s2.standing).toBe(Math.min(4, s2.standingBefore * 2));
    const ev = events(r.dir);
    expect(ev.find((e) => e.type === "world" && e.season === 2)!.t).toBe(40_000);
    expect(ev.some((e) => e.type === "observation" && (e.observation as { chat: { from: string; text: string }[] }).chat.some((c) => c.from === "World" && c.text.startsWith("Season 2 of 2")))).toBe(true);
    expect(readFileSync(join(r.dir, "beacons.csv"), "utf8").split("\n")[0]).toBe("t_ms,observer,observer_id,observed,observed_id,observed_kind,rssi");
  });
});
