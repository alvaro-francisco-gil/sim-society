import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { IMPORTANCE, MemoryStream, StreamConfig } from "../src/agent/memory-stream.js";
import { Night, SleepConfig, fragments, replayed, sleep } from "../src/agent/sleep.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import { VirtualClock } from "../src/sim/clock.js";
import { type RunEvent, RunLog } from "../src/sim/log.js";
import { type Body, runScenario } from "../src/sim/run.js";
import { Scenario } from "../src/sim/scenario.js";
import { rng } from "../src/sim/teach.js";
import { runInText } from "../src/sim/text-run.js";
import { viewData } from "../src/sim/view.js";

const cfg = (over: Partial<SleepConfig> = {}) => SleepConfig.parse(over);

/** A day: many greetings alike, one thing said, one failure. */
function lived(): MemoryStream {
  const m = new MemoryStream(StreamConfig.parse({}));
  for (let i = 0; i < 6; i++) m.add("heard", 'Bob said: "good morning"', IMPORTANCE.heard);
  m.add("did", "I crafted 1 torch, but it failed: you have no coal", IMPORTANCE.failed);
  m.add("heard", 'Ana said: "coal lies under the north hill"', IMPORTANCE.heard);
  m.add("seen", "I saw Bob dig", IMPORTANCE.seen);
  return m;
}

/** Sleeps a night, answering each question; gives the night and the questions asked. */
function night(m: MemoryStream, c: SleepConfig, seed = 1, answers = true): { night?: Night; asked: string[] } {
  const asked: string[] = [], g = sleep(m, c, rng(seed));
  for (let n = g.next(); ; n = g.next()) {
    if (n.done) return { night: n.value, asked };
    asked.push(n.value.question);
    if (answers) n.value.take(n.value.schema.parse(n.value.kind === "scene" ? { scene: `scene ${asked.length}` } : { insights: ["torches need coal", "b", "c", "d", "e", "f"] }));
  }
}

describe("a night's sleep", () => {
  it("brings back what failed first, then the rare, and the same thing once", () => {
    const back = replayed(lived().memories, cfg(), rng(1)).map((m) => m.text);
    expect(back[0]).toContain("no coal");
    expect(back[1]).toContain("north hill");
    expect(back).toHaveLength(4);
  });

  it("does not fill the night with one moment in many wordings", () => {
    const m = lived();
    for (const w of ["first", "again", "now", "once more"]) m.add("did", `I wrote in my notebook ${w}: "red then blue then green then white"`, IMPORTANCE.note);
    const back = replayed(m.memories, cfg({ episodes: 3 }), rng(1)).map((x) => x.text);
    expect(back.filter((t) => t.includes("notebook"))).toHaveLength(1);
  });

  it("brings back the latest, or any, when asked to", () => {
    const m = lived();
    expect(replayed(m.memories, cfg({ replay: "recent", episodes: 1 }), rng(1))[0].text).toBe("I saw Bob dig");
    const any = (seed: number) => replayed(m.memories, cfg({ replay: "random" }), rng(seed)).map((x) => x.text).join();
    expect(any(1)).toBe(any(1));
    expect(new Set([1, 2, 3, 4, 5].map(any)).size).toBeGreaterThan(1);
  });

  it("joins a scene from moments alike when it is not strange, and from any day when it is", () => {
    const ms = lived().memories, first = ms.find((m) => m.text.includes("torch"))!, coal = ms.find((m) => m.text.includes("hill"))!, greeting = ms[0];
    expect(fragments(first, [first, greeting, coal], ms, 0, rng(1))[1]).toBe(coal);
    const old = { ...greeting, id: 99, text: "long ago" };
    expect(fragments(first, [first, coal], [first, old], 1, rng(1))).toEqual([first, old]);
  });

  it("keeps insights whole and scenes faint and marked, strengthens what came back and fades the rest", () => {
    const m = lived();
    const { night: n, asked } = night(m, cfg({ episodes: 2 }));
    expect(asked).toHaveLength(3);
    expect(asked[2]).toContain("which never happened:\n- scene 1\n- scene 2");
    expect(n).toMatchObject({ night: 1, strengthened: 2, faded: 7, insights: ["I realised: torches need coal", "I realised: b", "I realised: c"] });
    const by = (t: string) => m.memories.find((x) => x.text.includes(t))!;
    expect(by("no coal").importance).toBe(IMPORTANCE.failed + 1);
    expect(by("good morning").importance).toBe(IMPORTANCE.heard - 0.5);
    expect(by("scene 1")).toMatchObject({ kind: "imagined", importance: IMPORTANCE.imagined });
    expect(by("scene 1").text).toContain("it never happened");
    expect(by("torches need coal")).toMatchObject({ kind: "insight", importance: IMPORTANCE.insight });
  });

  it("replays only the day since the last night, never its own scenes, and does nothing when there was none", () => {
    const m = lived();
    night(m, cfg());
    expect(night(m, cfg())).toEqual({ night: undefined, asked: [] });
    m.add("heard", 'Ana said: "the well is dry"', IMPORTANCE.heard);
    expect(night(m, cfg()).night).toMatchObject({ night: 2, replayed: ['Ana said: "the well is dry"', expect.any(String), expect.any(String), expect.any(String)] });
    expect(m.memories.find((x) => x.text.includes("torches need coal"))!.importance).toBe(IMPORTANCE.insight);
    const again = new MemoryStream(m.c, m.state());
    expect(again.nights).toBe(2);
    expect(again.sinceSlept()).toEqual([]);
  });

  it("leaves nothing of a scene, asks nothing and changes no weight when its levers say so", () => {
    const m = lived();
    night(m, cfg({ keep: "nothing" }));
    expect(m.memories.some((x) => x.kind === "imagined")).toBe(false);
    const still = lived(), before = still.memories.map((x) => x.importance);
    const { asked, night: n } = night(still, cfg({ scenes: 0, insights: 0, strengthen: 0, fade: 0 }));
    expect(asked).toEqual([]);
    expect(n).toMatchObject({ strengthened: 0, faded: 0 });
    expect(still.memories.map((x) => x.importance)).toEqual(before);
  });

  it("makes fresh what came back, as many others, or nothing", () => {
    const fresh = (freshen: SleepConfig["freshen"]) => {
      const m = new MemoryStream(StreamConfig.parse({}), { ...lived().state(), step: 50 }), { night: n } = night(m, cfg({ episodes: 2, freshen, scenes: 0, insights: 0 }));
      const texts = new Set(m.memories.filter((x) => x.lastAccess === 50).map((x) => x.text));
      return { count: texts.size, returned: n!.replayed.filter((t) => texts.has(t)).length };
    };
    expect(fresh("returned")).toEqual({ count: 2, returned: 2 });
    expect(fresh("random")).toEqual({ count: 2, returned: 0 });
    expect(fresh("none")).toEqual({ count: 0, returned: 0 });
  });

  it("asks for the morning's insights with nothing brought back, as the control for replay", () => {
    const m = lived(), { night: n, asked } = night(m, cfg({ episodes: 0, older: 0, scenes: 0 }));
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain("What holds in all you lived that will help you");
    expect(asked[0]).not.toContain("came back");
    expect(n).toMatchObject({ replayed: [], scenes: [], strengthened: 0, insights: ["I realised: torches need coal", "I realised: b", "I realised: c"] });
    expect(() => cfg({ episodes: 0 })).toThrow("scenes are made of what comes back");
  });

  it("goes on when no reply was usable", () => {
    const m = lived();
    expect(night(m, cfg(), 1, false).night).toMatchObject({ scenes: [], insights: [], night: 1 });
  });

  it("carries no word of the theory in what it asks", () => {
    expect(night(lived(), cfg()).asked.join("\n")).not.toMatch(/dream|consolidat|replay|hippocamp|cortex|memor/i);
  });
});

describe("sleep in a run", () => {
  const scenario = (over: Record<string, unknown> = {}, mind: Record<string, unknown> = { stream: {}, sleep: {} }) => ({
    id: "text-sleep", description: "d", world: "A village.", agents: [{ name: "Ana", description: "" }, { name: "Bob", description: "" }],
    actions: ["say", "wait"], days: { count: 2, dayMinutes: 0.5, reflection: false }, mind, budget: { seconds: 60, stepsPerAgent: 50 }, ...over,
  });
  const backend = (seen: string[]) => new ScriptedBackend("sleeper", (req) => {
    const q = String(req.messages.at(-1)!.content);
    if (q.startsWith("You are asleep")) return '{"scene":"The well flies over the hill."}';
    if (q.startsWith("It is almost morning")) return '{"insights":["the well is by the hill"]}';
    seen.push(req.system);
    return seen.length < 4 ? '{"action":"say","text":"the well is by the hill"}' : '{"action":"wait","seconds":5}';
  });
  const run = async (raw: unknown, seen: string[] = []) => {
    const r = await runInText({ scenario: Scenario.parse(raw), scenarioSha256: "t", backend: backend(seen), label: "t", seed: 0, runsDir: mkdtempSync(join(tmpdir(), "sim-sleep-")) });
    return { dir: r.dir, events: readFileSync(join(r.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as RunEvent) };
  };

  it("happens at night, is logged and shown, and its insight is in the next day's prompt", async () => {
    const seen: string[] = [];
    const { dir, events } = await run(scenario(), seen);
    const slept = events.filter((e) => e.type === "memory" && e.agent === "Ana");
    expect(slept.map((e) => e.kind)).toEqual(["scene", "scene", "morning", "night"]);
    expect(seen.at(-1)).toContain("I realised: the well is by the hill");
    const lines = viewData(dir).lines.filter((l) => l.kind === "memory" && l.agent === "Ana").map((l) => l.text);
    expect(lines[0]).toBe("imagined in its sleep: The well flies over the hill.");
    expect(lines.at(-1)).toMatch(/^night 1: \d+ moments? came back/);
  });

  it("changes nothing in a run without it", async () => {
    const seen: string[] = [];
    const { events } = await run(scenario({}, { stream: { reflection: false } }), seen);
    expect(events.some((e) => e.type === "memory")).toBe(false);
  });

  it("rewrites the notebook as many times as its control says", async () => {
    const { events } = await run(scenario({ actions: ["say", "wait", "note"], days: { count: 2, dayMinutes: 0.5, reflectionPasses: 3 } }, {}));
    expect(events.filter((e) => e.type === "reflection" && e.agent === "Ana")).toHaveLength(3);
  });

  /** One person of the open world who does a few things and lies down once; the bed answers `slept`. */
  const openWorld = async (slept: { ok: boolean; message: string }, atNight = (): string => '{"insights":["x"],"scene":"y"}') => {
    const s = Scenario.parse({ id: "t", description: "", world: "w", agents: [{ name: "Ana", description: "" }], wild: { days: 1 }, spread: { biome: "minecraft:plains", radius: 3 }, actions: ["explore", "sleep"], budget: { seconds: 600, stepsPerAgent: 5 }, mind: { stream: {}, sleep: {} } });
    const body: Body = {
      name: "Ana", quit() {}, execute: async (a) => (a.action === "sleep" ? slept : { ok: true, message: "you walked" }),
      observe: (last) => ({ t: 0, position: { x: 0, y: 64, z: 0 }, health: 20, food: 20, timeOfDay: 1000, inventory: {}, nearbyBlocks: {}, nearbyPlayers: [], chat: [], lastResult: last }),
    };
    let turn = 0;
    const llm = new ScriptedBackend("w", (req) => (/^(You are asleep|It is almost)/.test(req.messages.at(-1)!.content) ? atNight() : ++turn === 3 ? '{"action":"sleep"}' : '{"action":"explore","direction":"east","blocks":16}'));
    const dir = mkdtempSync(join(tmpdir(), "sim-sleep-")), clock = new VirtualClock(1_000_000, 0), log = new RunLog(dir, 1_000_000, () => clock.now());
    const [sum] = await runScenario({ scenario: s, scenarioSha256: "x", backend: llm, bodies: [body], log, runId: "r", seed: 1, t0: 1_000_000, world: {}, clock });
    return { sum, kinds: readFileSync(join(log.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as RunEvent).filter((e) => e.type === "memory").map((e) => e.kind) };
  };

  it("follows a sleep that lasted until morning in the open world, and no other", async () => {
    expect((await openWorld({ ok: true, message: "you slept until morning" })).kinds).toEqual(["scene", "scene", "morning", "night"]);
    expect((await openWorld({ ok: false, message: "something woke you before morning" })).kinds).toEqual([]);
  });

  it("does not cost a village its day when the model fails at night", async () => {
    const { sum, kinds } = await openWorld({ ok: true, message: "you slept until morning" }, () => { throw new Error("fetch failed"); });
    expect(sum).toMatchObject({ steps: 5, llmErrors: 1 });
    expect(kinds).toEqual([]);
  });

  it("is refused without a memory stream, and where nobody sleeps", () => {
    expect(() => Scenario.parse(scenario({}, { sleep: {} }))).toThrow("mind.stream");
    expect(() => Scenario.parse(scenario({ days: undefined }))).toThrow("nobody sleeps here");
  });
});
