import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { analyzeWild, wildLines } from "../src/analysis/wild.js";
import { renderObservation } from "../src/agent/observation.js";
import { actionDocs } from "../src/agent/actions.js";
import type { RunEvent, RunLog } from "../src/sim/log.js";
import { loadScenario, Scenario } from "../src/sim/scenario.js";
import { runInText } from "../src/sim/text-run.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import { ARRIVED, type Living, keepDays, setNature, sleepingShare, welcomePeople, WILD_ACTIONS } from "../src/sim/wild.js";
import { DAY_TICKS, burns, directionTo, feelings, hourWords, sightsLine, step, seesCell } from "../src/world/wild.js";

const { scenario } = loadScenario("scenarios/alone.json");
const raw = JSON.parse(JSON.stringify(scenario)) as Record<string, unknown>;
const problems = (change: Record<string, unknown>) => Scenario.safeParse({ ...raw, ...change }).error?.issues.map((i) => i.message).join("; ") ?? "";
const fakeLog = () => { const events: RunEvent[] = []; return { events, log: { event: (e: RunEvent) => events.push(e) } as unknown as RunLog }; };

describe("an open-world scenario", () => {
  it("keeps its actions out of every other scenario", () => {
    expect(problems({ wild: undefined, actions: ["say", "hunt"] })).toContain("hunt belongs to the open world");
    for (const a of WILD_ACTIONS) expect(actionDocs()).not.toContain(`"action":"${a}"`);
  });
  it("shows its actions without values to play back, and leaves the others' examples as they were", () => {
    const shown = actionDocs(scenario.actions, "beside", scenario.mind.examples);
    expect(shown).toContain('{"action":"collect","block":"<block>","count":<number>}');
    expect(shown).toContain('{"action":"build","block":"<block>","x":<x>,"y":<y>,"z":<z>}');
    expect(shown.match(/^\{.*?\}/gm)!.join()).not.toMatch(/\d|oak|bread|north/);
    expect(actionDocs()).toContain('"item":"oak_log","count":2');
  });
  it("is not combined with the campus's machinery, and names its actions and its place", () => {
    expect(problems({ hunger: {} })).toContain("hunger is not combined with the open world");
    expect(problems({ actions: undefined })).toContain("names its actions");
    expect(problems({ spread: undefined })).toContain("where people arrive");
  });
  it("is refused by the text twin", async () => {
    await expect(runInText({ scenario, scenarioSha256: "x", backend: new ScriptedBackend("x", () => ""), label: "t", seed: 0 })).rejects.toThrow("Minecraft only");
  });
});

describe("people playing in the open world", () => {
  it("may be named in a scenario, and none is by default", () => {
    expect(problems({ humans: ["Guest", ".Guest_2"] })).toBe("");
    expect(loadScenario("scenarios/village-with-people.json").scenario.humans).toEqual([]);
  });
  it("lets a night pass once every agent sleeps, whoever stays up", () => {
    const needed = (agents: number, people: number) => Math.max(1, Math.ceil(((agents + people) * sleepingShare(agents, people)) / 100));
    for (let a = 1; a <= 16; a++) for (let p = 0; p <= 4; p++) expect(needed(a, p)).toBe(a);
  });
  it("brings each to the door once, whenever they come, and only greets one who was here before", () => {
    const said: string[] = [], { events, log } = fakeLog();
    let online = ["Guest"], tick = () => {};
    const stop = welcomePeople({
      online: () => online, agentsAlive: () => 5, door: () => ({ x: 1.5, y: 70, z: -2.5 }), log,
      rcon: (c) => { said.push(c); return c === "tag .Old list" ? `.Old has 1 tags: ${ARRIVED}` : ""; },
      every: (_, f) => { tick = f; return () => { tick = () => {}; }; },
    });
    expect(said).toContain("tp Guest 1 70 -3");
    expect(said).toContain("spawnpoint Guest 1 70 -3");
    tick();
    expect(said.filter((c) => c.startsWith("tp "))).toHaveLength(1);
    online = ["Guest", ".Old"];
    tick();
    expect(said).not.toContain("clear .Old");
    expect(events.filter((e) => e.type === "world").map((e) => [e.agent, e.wild])).toEqual([["Guest", "arrives"], [".Old", "back"]]);
    stop();
    expect(said.at(-1)).toBe("gamerule playersSleepingPercentage 100");
  });
});

describe("the land in words", () => {
  it("names directions as Minecraft has them, there and back", () => {
    expect(directionTo({ x: 0, z: 0 }, { x: 0, z: -9 })).toBe("north");
    for (const d of ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"] as const) expect(directionTo({ x: 0, z: 0 }, step(d))).toBe(d);
  });
  it("groups what is seen by kind, with the nearest", () => {
    expect(sightsLine([{ name: "sheep", distance: 20, direction: "east" }, { name: "sheep", distance: 11.6, direction: "north" }, { name: "water", distance: 5, direction: "west" }]))
      .toBe("2 sheep (nearest 12 blocks north), water (5 blocks west)");
  });
  it("sees the bottom of a shaft from its rim, and nothing through the ground", () => {
    // Flat ground whose top blocks are at y 63, with a shaft five deep at 1 0.
    const solid = (x: number, y: number, z: number) => y <= 63 && !(x === 1 && z === 0 && y > 58), feet = { x: 0.5, y: 64, z: 0.5 };
    expect(seesCell(feet, { x: 1, y: 58, z: 0 }, solid)).toBe(true);
    expect(seesCell(feet, { x: 0, y: 63, z: 0 }, solid)).toBe(true); // underfoot
    expect(seesCell(feet, { x: -2, y: 60, z: 0 }, solid)).toBe(false);
    expect(seesCell({ x: -4.5, y: 64, z: 0.5 }, { x: 1, y: 58, z: 0 }, solid)).toBe(false);
  });
  it("tells the hour, and what burns", () => {
    expect(hourWords(0)).toBe("early morning");
    expect(hourWords(12600)).toBe("night");
    expect([burns("coal"), burns("birch_log"), burns("stone")]).toEqual([8, 1.5, undefined]);
  });
  it("says what a body feels, never what to do", () => {
    expect(feelings({ food: 20, health: 20, awake: 0 })).toBe("you feel well");
    expect(feelings({ food: 20, health: 20, awake: 0, breathless: true })).toBe("your head is under water and you cannot breathe");
    expect(feelings({ food: 20, health: 12, awake: 0, hurtBy: "by a blow or a fall" })).toBe("you have just been hurt: by a blow or a fall; you are hurt");
    expect(feelings({ food: 0, health: 5, awake: 40000 })).toBe("you are starving, and it is killing you; you are badly hurt; you are worn out: you have not slept for more than a day");
    const o = { t: 0, position: { x: 0, y: 0, z: 0 }, health: 20, food: 6, timeOfDay: 0, inventory: {}, nearbyBlocks: {}, nearbyPlayers: [], chat: [] };
    expect(renderObservation({ ...o, feel: "you are sleepy" })).toContain("You feel: you are sleepy");
    expect(renderObservation(o)).not.toContain("You feel");
  });
});

describe("nature", () => {
  it("has monsters only where a scenario wants them", () => {
    const sent = (monsters?: boolean) => { const out: string[] = []; setNature((c) => { out.push(c); return ""; }, fakeLog().log, { monsters }); return out; };
    expect(sent()).toContain("gamerule doMobSpawning false");
    expect(sent(true)).toContain("gamerule doMobSpawning true");
  });
  it("starves people as slowly as a scenario says, and never falls back to Minecraft's pace unsaid", () => {
    const sent: string[] = [];
    setNature((c) => { sent.push(c); return "ok"; }, fakeLog().log, { starving: 20 })();
    expect(sent).toContain("simkit starving 60");
    expect(sent.at(-1)).toBe("simkit starving -");
    sent.length = 0;
    expect(() => setNature((c) => { sent.push(c); return "Unknown command"; }, fakeLog().log, { starving: 20 })).toThrow("kit plugin");
    expect(sent).toContain("difficulty peaceful");
  });
  it("mends the fed as slowly as a scenario says", () => {
    const sent: string[] = [];
    setNature((c) => { sent.push(c); return "ok"; }, fakeLog().log, { mending: 40 })();
    expect(sent).toContain("simkit mending 120");
    expect(sent.at(-1)).toBe("simkit mending -");
  });
  it("lets herds have young and what is planted grow at a scenario's pace", () => {
    const sent: string[] = [];
    setNature((c) => { sent.push(c); return /^gamerule \w+$/.test(c) ? "Gamerule x is currently set to: 3" : "ok"; }, fakeLog().log, { herds: 1, growth: 3 })();
    expect(sent).toContain("simkit herds 24000");
    expect(sent).toContain("gamerule randomTickSpeed 9");
    expect(sent.at(-1)).toBe("simkit herds -");
    expect(sent).toContain("gamerule randomTickSpeed 3");
  });
  it("is put back as it was", () => {
    const sent: string[] = [];
    const on: string[] = [];
    setNature((c) => { on.push(c); return ""; }, fakeLog().log, { goesOn: true });
    expect(on.filter((c) => c.startsWith("difficulty"))).toEqual(["difficulty hard"]); // peaceful, for a moment, would feed everyone
    const undo = setNature((c) => { sent.push(c); return /^gamerule \w+$/.test(c) ? "Gamerule x is currently set to: true" : "ok"; }, fakeLog().log);
    expect(sent.at(-1)).toBe("difficulty hard");
    sent.length = 0;
    undo();
    expect(sent).toContain("difficulty peaceful");
    expect(sent).toContain("gamerule doMobSpawning true");
    expect(sent).not.toContain("gamerule doDaylightCycle true");
  });
});

/** Two people, a clock moved by hand, and the means to kill one. */
function world(days: number, more: Partial<Parameters<typeof keepDays>[1]> = {}) {
  let time = 5, tick = () => {};
  const { events, log } = fakeLog(), removed = new Set<string>(), left: string[] = [], kill: Record<string, (c: string) => void> = {};
  const mornings: number[] = [];
  const person = (name: string): Living => ({ name, health: () => 20, food: () => 15, onDeath: (f) => { kill[name] = f; }, quit: () => left.push(name) });
  keepDays({ days }, { people: [person("Ana"), person("Bea")], removed, time: () => time, log, every: (_, f) => { tick = f; return () => {}; }, morning: (d) => { mornings.push(d); }, ...more });
  return { mornings, events, removed, left, kill, to: (day: number) => { time = day * DAY_TICKS + 10; tick(); } };
}

describe("the days", () => {
  it("are counted from the first, and end the run after the last", () => {
    const w = world(2);
    w.to(1);
    expect(w.removed.size).toBe(0);
    w.to(2);
    expect([...w.removed]).toEqual(["Ana", "Bea"]);
    w.to(3);
    expect(w.events.map((e) => e.wild)).toEqual(["day", "day", "over"]);
    expect(w.mornings).toEqual([1, 2]);
  });
  it("go on without the dead, who leave for good", () => {
    const w = world(3);
    w.kill.Ana("Ana starved to death");
    w.kill.Ana("Ana starved to death");
    expect([...w.removed]).toEqual(["Ana"]);
    expect(w.left).toEqual(["Ana"]);
    w.to(1);
    expect(w.events.filter((e) => e.wild === "death")).toEqual([{ type: "world", wild: "death", agent: "Ana", day: 1, cause: "Ana starved to death" }]);
    expect(Object.keys(w.events.at(-1)!.people as object)).toEqual(["Bea"]);
  });
  it("where people play, take nobody for good, are kept at each sunrise, and end at the first after they left", () => {
    const fell: string[] = [], did: string[] = [];
    let enough = false;
    const w = world(30, { fell: (n) => { fell.push(n); }, sunrise: () => { did.push("sunrise"); }, save: (d) => { did.push(`save ${d}`); }, enough: () => enough });
    w.kill.Ana("Ana starved to death");
    expect([fell, [...w.removed], w.left]).toEqual([["Ana"], [], []]);
    w.to(1);
    w.kill.Ana("Ana drowned");
    expect(fell).toEqual(["Ana", "Ana"]);
    enough = true;
    w.to(2);
    expect(did).toEqual(["sunrise", "save 2", "sunrise"]);
    expect(w.events.at(-1)).toMatchObject({ wild: "over", day: 2, days: 2 });
    expect([...w.removed]).toEqual(["Ana", "Bea"]);
  });
});

describe("a life in numbers", () => {
  const ev = (e: Record<string, unknown>) => ({ t: 0, ...e }) as unknown as RunEvent;
  const seen = (t: number, inventory: Record<string, number>, food = 20) => ev({ t, type: "observation", agent: "Ana", observation: { inventory, food, health: 20 } });
  const did = (action: Record<string, unknown>, ok: boolean, message = "") => [ev({ type: "action", agent: "Ana", action }), ev({ type: "result", agent: "Ana", ok, message })];
  const events = [
    ev({ type: "world", wild: "day", day: 1, people: { Ana: {} } }), seen(1000, { bread: 3 }),
    ...did({ action: "eat", item: "bread" }, true), ...did({ action: "hunt", animal: "cow" }, true),
    ...did({ action: "dig", x: 1, y: 2, z: 3 }, false, "nothing to dig at 1 2 3"), ...did({ action: "dig", x: 1, y: 2, z: 4 }, false, "nothing to dig at 1 2 4"),
    seen(9000, { bread: 2, beef: 1 }, 4), ev({ type: "world", wild: "day", day: 2, people: { Ana: {} } }), ...did({ action: "sleep" }, true),
    ev({ type: "world", wild: "death", agent: "Ana", day: 2, cause: "Ana drowned" }),
  ];
  it("counts what was held, eaten, killed and slept, and groups failures", () => {
    const a = analyzeWild(events)!;
    expect(a.people.Ana).toMatchObject({ days: 2, died: { day: 2, cause: "Ana drowned" }, items: [{ item: "bread", second: 1 }, { item: "beef", second: 9 }], ate: { bread: 1 }, killed: { cow: 1 }, nightsSlept: 1, lowest: { food: 4, health: 20 }, failures: [{ why: "dig: nothing to dig at N N N", times: 2 }] });
    expect(wildLines(a)[0]).toContain("died on day 2: Ana drowned");
  });
  it("is nothing for any other run", () => { expect(analyzeWild([seen(0, {})])).toBeUndefined(); });
});

describe("a body's walks", () => {
  it("are never ended with pathfinder.stop(), which leaves the body unable to walk again", () => {
    const body = readFileSync("src/world/minecraft/body.ts", "utf8") + readFileSync("src/world/minecraft/wild.ts", "utf8");
    expect(body.replace(/^\s*\*.*$/gm, "")).not.toMatch(/pathfinder\.stop\(/);
  });
});
