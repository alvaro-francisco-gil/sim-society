import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { bm25, tokens } from "../src/agent/bm25.js";
import { IMPORTANCE, MemoryStream, StreamConfig, StreamState } from "../src/agent/memory-stream.js";
import { LlmMind } from "../src/agent/mind.js";
import type { Observation } from "../src/agent/observation.js";
import type { CompletionRequest } from "../src/llm/backend.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import { runBranches } from "../src/sim/branch-run.js";
import type { LifeFile, LifeState } from "../src/sim/lives.js";
import type { RunEvent } from "../src/sim/log.js";
import { Scenario } from "../src/sim/scenario.js";
import { runInText } from "../src/sim/text-run.js";

const obs = (over: Partial<Observation> = {}): Observation => ({
  t: 0, position: { x: 0, y: 64, z: 0 }, health: 20, food: 20, timeOfDay: 1000,
  inventory: {}, nearbyBlocks: {}, nearbyPlayers: [], chat: [], ...over,
});
const config = (over: Partial<StreamConfig> = {}) => StreamConfig.parse(over);

describe("BM25", () => {
  it("splits compound names and drops stop words", () => {
    expect(tokens("I put the red_wool in slot 2")).toEqual(["put", "red_wool", "red", "wool", "slot"]);
  });
  it("ranks the document that shares the query's rarer words first, and gives nothing to one that shares none", () => {
    const docs = ["Ana said the rule is red then blue", "Bob said hello", "I collected oak_log", "Ana said hello"].map(tokens);
    const s = bm25(tokens("what is the rule, red or blue?"), docs);
    expect(s.indexOf(Math.max(...s))).toBe(0);
    expect(s[2]).toBe(0);
  });
});

describe("the memory stream", () => {
  it("stores what was heard, seen and done, each with its importance, the action with the world's answer", () => {
    const m = new MemoryStream(config());
    m.recall(obs({ chat: [{ from: "Ana", text: "hola", t: 0 }, { from: "Bob", text: "psst", t: 0, private: true }, { from: "World", text: "Day 1 begins.", t: 0 }], seen: ["a red_wool was placed near Ana"] }));
    m.decided(obs(), { action: { action: "place_at", block: "red_wool", slot: 1 } });
    m.recall(obs({ lastResult: { ok: true, message: "slot 1 is red_wool" } }));
    m.decided(obs(), { action: { action: "collect", block: "oak_log", count: 2 } });
    m.recall(obs({ lastResult: { ok: false, message: "no oak_log within 32 blocks" } }));
    m.decided(obs(), { action: { action: "wait", seconds: 3 } });
    m.recall(obs({ lastResult: { ok: true, message: "waited" } }));
    expect(m.memories.map((x) => [x.kind, x.text, x.importance])).toEqual([
      ["heard", 'Ana said: "hola"', IMPORTANCE.heard],
      ["heard", 'Bob told me privately: "psst"', IMPORTANCE.heardPrivately],
      ["heard", "World: Day 1 begins.", IMPORTANCE.heardWorld],
      ["seen", "I saw a red_wool was placed near Ana", IMPORTANCE.seen],
      ["did", "I put red_wool in slot 1: slot 1 is red_wool", IMPORTANCE.changedWorld],
      ["did", "I collected 2 oak_log, but it failed: no oak_log within 32 blocks", IMPORTANCE.failed],
    ]);
  });

  it("recalls by recency, importance and relevance, within its token budget, and never what it has just heard", () => {
    const m = new MemoryStream(config({ promptTokens: 60, reflection: false }));
    m.recall(obs({ chat: [{ from: "Ana", text: "the rule is red then blue then white", t: 0 }] }));
    for (let i = 0; i < 30; i++) m.recall(obs({ chat: [{ from: "Bob", text: `nice weather number ${i}`, t: 0 }] }));
    const text = m.recall(obs({ chat: [{ from: "Cyd", text: "does anyone know the rule? red or blue first?", t: 0 }] }))!;
    expect(text).toContain("What you remember from before");
    expect(text).toContain('(31 steps ago) Ana said: "the rule is red then blue then white"');
    expect(text).not.toContain("Cyd");
    expect(text.length / 4).toBeLessThanOrEqual(60);
  });

  it("with the paper's equal weights, the old memory on topic loses to fresh ones off topic", () => {
    const m = new MemoryStream(config({ promptTokens: 60, reflection: false, weights: { recency: 1, importance: 1, relevance: 1 } }));
    m.recall(obs({ chat: [{ from: "Ana", text: "the rule is red then blue then white", t: 0 }] }));
    for (let i = 0; i < 30; i++) m.recall(obs({ chat: [{ from: "Bob", text: `nice weather number ${i}`, t: 0 }] }));
    expect(m.recall(obs({ chat: [{ from: "Cyd", text: "does anyone know the rule? red or blue first?", t: 0 }] }))).not.toContain("the rule is");
  });

  it("is the same given the same steps: two streams fed alike recall alike", () => {
    const feed = (m: MemoryStream) => Array.from({ length: 40 }, (_, i) => m.recall(obs({ chat: [{ from: i % 2 ? "Ana" : "Bob", text: `word${i % 7} thing${i % 3}`, t: 0 }] })));
    expect(feed(new MemoryStream(config()))).toEqual(feed(new MemoryStream(config())));
  });

  it("reflects when enough has happened, and keeps the insights as weightier memories", () => {
    const m = new MemoryStream(config({ reflectAfter: 10 }));
    m.recall(obs({ chat: [{ from: "Ana", text: "a", t: 0 }, { from: "Ana", text: "b", t: 0 }] }));
    expect(m.due()).toBeUndefined();
    m.recall(obs({ chat: [{ from: "Ana", text: "c", t: 0 }] }));
    const q = m.due()!;
    expect(q.question).toContain('- Ana said: "c"');
    expect(m.due()).toBeUndefined();
    expect(q.take({ insights: ["Ana talks a lot"] })).toEqual(["I realised: Ana talks a lot"]);
    expect(m.memories.at(-1)).toMatchObject({ kind: "insight", text: "I realised: Ana talks a lot", importance: IMPORTANCE.insight });
  });

  it("forgets the least important first when full", () => {
    const m = new MemoryStream(config({ maxMemories: 10, reflection: false }));
    m.recall(obs({ chat: [{ from: "Ana", text: "keep me", t: 0, private: true }] }));
    for (let i = 0; i < 12; i++) m.recall(obs({ seen: [`thing ${i}`] }));
    expect(m.memories).toHaveLength(10);
    expect(m.memories[0].text).toBe('Ana told me privately: "keep me"');
    expect(m.memories[1].text).toBe("I saw thing 3");
  });

  it("forgets what has not come back for a while, the weightier later, and by default nothing", () => {
    const lasts = (importance: number, forget: number) => {
      const m = new MemoryStream(config({ forget, promptTokens: 20 })); // no room, so nothing comes back
      m.add("heard", "the copper door is north", importance);
      for (let i = 1; i <= 100; i++) { m.recall(obs()); if (!m.memories.length) return i - 1; }
      return Infinity;
    };
    expect([lasts(5, 10), lasts(4, 10), lasts(8, 10), lasts(5, 0)]).toEqual([10, 8, 16, Infinity]);
  });

  it("keeps longer what came back after being away, and not what never left", () => {
    const m = new MemoryStream(config({ forget: 10 })), fact = () => m.memories[0];
    m.add("heard", "the copper door is north", 5);
    for (let i = 0; i < 6; i++) m.recall(obs());
    expect(fact().returns).toBeUndefined();
    fact().lastAccess -= 5;
    m.recall(obs());
    expect(fact().returns).toBe(1);
    fact().lastAccess -= 18;
    m.recall(obs());
    expect(fact().returns).toBe(2);
  });

  it("goes on from a saved state", () => {
    const a = new MemoryStream(config());
    a.recall(obs({ chat: [{ from: "Ana", text: "remember this", t: 0 }] }));
    const b = new MemoryStream(config(), a.state() as StreamState);
    expect(b.state()).toEqual(a.state());
    expect(b.recall(obs())).toContain('(1 steps ago) Ana said: "remember this"');
  });
});

describe("surprise, repeats and sources in the memory stream", () => {
  const lay = (m: MemoryStream, ok = true) => {
    m.decided(obs(), { action: { action: "place_pattern", blocks: ["red_wool", "blue_wool"] } });
    m.recall(obs({ lastResult: { ok, message: ok ? "you laid 2 blocks" : "no block at hand" } }));
  };
  const last = (m: MemoryStream) => m.memories.at(-1)!;

  it("weighs a moment by how little of it was foretold, from most to least", () => {
    const m = new MemoryStream(config({ surprise: 3 }));
    lay(m);
    expect(last(m).importance).toBe(IMPORTANCE.changedWorld + 3); // like nothing before it
    for (let i = 0; i < 12; i++) lay(m);
    expect(last(m).importance).toBeLessThan(1.5); // the same again, and it was expected to work
    lay(m, false);
    expect(last(m).importance).toBeGreaterThan(IMPORTANCE.failed + 2); // what always worked did not
  });

  it("takes the same blocks in another order for something new", () => {
    const m = new MemoryStream(config({ surprise: 3 }));
    const heard = (text: string) => m.recall(obs({ chat: [{ from: "Tomas", text, t: 0 }] }));
    heard("repeat red_wool, blue_wool, green_wool, yellow_wool"); heard("repeat red_wool, blue_wool, green_wool, yellow_wool");
    const again = last(m).importance;
    heard("repeat yellow_wool, green_wool, red_wool, blue_wool");
    expect(last(m).importance).toBeGreaterThan(again + 1);
  });

  it("does not weaken what is said again", () => {
    const m = new MemoryStream(config({ surprise: 3, repeats: "once" }));
    for (let i = 0; i < 3; i++) m.recall(obs({ chat: [{ from: "Tomas", text: "red then blue", t: 0 }] }));
    expect(last(m)).toMatchObject({ times: 3, importance: IMPORTANCE.heard + 3 });
  });

  it("keeps a moment lived again word for word as one memory that says how often", () => {
    const m = new MemoryStream(config({ repeats: "once" }));
    lay(m); lay(m); lay(m);
    expect(m.memories).toHaveLength(1);
    expect(m.recall(obs())).toContain("(3 times, the last 1 steps ago) I laid the pattern");
    expect(new MemoryStream(config(), m.state()).memories[0].times).toBe(3);
  });

  it("says of one's own idea that nobody confirmed it, and not of what the world settles", () => {
    const m = new MemoryStream(config({ sources: "told" }));
    lay(m);
    expect(last(m).text).toMatch(/nobody has told you it is right\)$/);
    m.decided(obs(), { action: { action: "note", text: "red, then blue" } });
    m.recall(obs({ lastResult: { ok: false, message: "already written" } }));
    expect(last(m).text).toMatch(/already written \(your own idea: nobody has told you it is right\)$/);
    lay(m, false);
    expect(last(m).text).toMatch(/no block at hand$/);
    m.decided(obs(), { action: { action: "collect", block: "oak_log", count: 2 } });
    m.recall(obs({ lastResult: { ok: true, message: "you collected 2" } }));
    expect(last(m).text).toBe("I collected 2 oak_log: you collected 2");
  });
});

describe("echoes in what the memory stream brings back", () => {
  const laid = (m: MemoryStream, ...blocks: string[]) => {
    m.decided(obs(), { action: { action: "place_pattern", blocks: blocks.map((b) => `${b}_wool`) } });
    m.recall(obs({ lastResult: { ok: true, message: `you laid ${blocks.length} blocks on slots 1 to ${blocks.length}` } }));
  };
  const noted = (m: MemoryStream, text: string, ok = true) => {
    m.decided(obs(), { action: { action: "note", text } });
    m.recall(obs({ lastResult: { ok, message: ok ? "you wrote in your notebook (1 notes)" : "already written: that is in your notebook" } }));
  };
  const guess = ["red", "blue", "yellow", "green", "red", "blue", "yellow", "green", "red"], rule = ["green", "red", "blue", "green", "red", "blue", "green", "red", "yellow"];
  const live = (echoes: number) => {
    const m = new MemoryStream(config({ echoes, promptTokens: 1000 }));
    for (let i = 0; i < 3; i++) laid(m, ...guess);
    noted(m, `Pattern: ${guess.map((b) => `${b}_wool`).join(", ")}`); noted(m, `Pattern: ${guess.map((b) => `${b}_wool`).join(", ")}`, false);
    laid(m, ...rule);
    return m;
  };
  const back = (m: MemoryStream) => m.retrieve("pattern").map((x) => x.text);

  it("says once what several memories say, and keeps them all", () => {
    expect(back(live(1))).toHaveLength(6);
    const m = live(0.5), texts = back(m);
    expect(texts.filter((t) => t.includes("red_wool, blue_wool, yellow_wool, green_wool"))).toHaveLength(1);
    expect(m.memories).toHaveLength(6);
  });

  it("does not take another order, or another day, for the same thing", () => {
    expect(back(live(0.5)).filter((t) => t.includes("green_wool, red_wool, blue_wool, green_wool"))).toHaveLength(1);
    const m = new MemoryStream(config({ echoes: 0.5 }));
    m.recall(obs({ chat: [{ from: "World", text: "Day 1 of 2 begins.", t: 0 }, { from: "World", text: "Day 2 of 2 begins.", t: 0 }] }));
    expect(back(m)).toHaveLength(2);
  });
});

describe("instructions beside the memory stream", () => {
  const brief = "TEST, ALONE. The rule: red, then blue. Nobody can help you now.";
  const mind = (stream: Record<string, unknown>, over = {}) => new LlmMind(new ScriptedBackend("say", () => '{"action":"say","text":"hi"}'),
    { persona: { name: "Ana", description: "" }, world: "w", memorySteps: 2, temperature: 0, parts: [new MemoryStream(config(stream))], ...over });
  const texts = (m: LlmMind) => (m.parts().stream as StreamState).memories.map((x) => x.text);

  it("remembers them sentence by sentence as told, in time for the first turn, and the same ones once", async () => {
    const m = mind({ instructions: "stored" });
    m.setPhase({ brief });
    await m.decide(obs());
    const told = ['I was told: "TEST, ALONE."', 'I was told: "The rule: red, then blue."', 'I was told: "Nobody can help you now."'];
    expect(texts(m)).toEqual(told);
    expect(m.systemPrompt()).toContain(told[1]);
    m.setPhase({ brief });
    await m.decide(obs());
    expect(texts(m).filter((t) => t.startsWith("I was told"))).toEqual(told);
  });

  it("stores nothing of them by default", async () => {
    const m = mind({});
    m.setPhase({ brief });
    await m.decide(obs());
    expect(texts(m)).toEqual([]);
  });

  it("stand before what is remembered, after it, or both", async () => {
    for (const briefs of ["before", "after", "both"] as const) {
      const m = mind({}, { briefs });
      m.setPhase({ brief });
      await m.decide(obs({ chat: [{ from: "Bob", text: "hello", t: 0 }] }));
      await m.decide(obs());
      const p = m.systemPrompt();
      expect(p.indexOf(brief)).toBeGreaterThan(-1);
      const memories = p.indexOf("What you remember");
      expect([p.indexOf(brief) < memories, p.lastIndexOf(brief) > memories]).toEqual([briefs !== "after", briefs !== "before"]);
      expect(p.split(brief)).toHaveLength(briefs === "both" ? 3 : 2);
    }
  });
});

describe("the mind with a memory stream", () => {
  it("puts recalled memories in the system prompt; without one the prompt is as before", async () => {
    const reqs: CompletionRequest[] = [];
    const llm = new ScriptedBackend("say", (req) => { reqs.push(req); return '{"action":"say","text":"hi"}'; });
    const base = { persona: { name: "Ana", description: "" }, world: "w", memorySteps: 2, temperature: 0 };
    const plain = new LlmMind(llm, base), withStream = new LlmMind(llm, { ...base, parts: [new MemoryStream(config())] });
    await withStream.decide(obs({ chat: [{ from: "Bob", text: "the chest is north", t: 0 }] }));
    await withStream.decide(obs({ chat: [{ from: "Bob", text: "where is the chest?", t: 0 }] }));
    expect(reqs[1].system).toContain('Bob said: "the chest is north"');
    expect(reqs[1].system.replace(/\n\nWhat you remember[\s\S]*?(?=\n\nEach turn)/, "")).toBe(plain.systemPrompt());
    expect(Object.keys(withStream.parts())).toEqual(["stream"]);
    expect(plain.state().parts).toBeUndefined();
  });
});

const names = ["Ana", "Bob"];
const scenario = (over: Record<string, unknown> = {}) => Scenario.parse({
  id: "stream-test", description: "Two agents who talk, with a memory stream.", world: "A village.",
  agents: names.map((name) => ({ name, description: "" })), actions: ["say", "wait", "note"],
  budget: { seconds: 60, stepsPerAgent: 30 }, mind: { memorySteps: 2, temperature: 0, stream: { reflectAfter: 20 } }, ...over,
});
/** Each agent says one numbered line per turn, waits a little, and answers a reflection with one insight. */
function talker() {
  const n = new Map<string, number>();
  return new ScriptedBackend("talker", (req: CompletionRequest) => {
    const me = /You are (\w+),/.exec(req.system)![1];
    const last = String(req.messages.at(-1)?.content ?? "");
    if (last.includes("A moment to think")) return JSON.stringify({ insights: [`${me} heard ${(last.match(/said/g) ?? []).length} lines`] });
    const k = (n.get(me) ?? 0) + 1;
    n.set(me, k);
    return k % 2 ? JSON.stringify({ action: "say", text: `${me} line ${k} about wool` }) : '{"action":"wait","seconds":2}';
  });
}
const events = (dir: string) => readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as RunEvent);

describe("a run with a memory stream", () => {
  it("reflects during the run, and a branch replays it exactly", async () => {
    const runsDir = join(mkdtempSync(join(tmpdir(), "stream-")), "runs");
    const parent = await runInText({ scenario: scenario(), scenarioSha256: "x", backend: talker(), label: "t", seed: 0, runsDir, checkpointAtMs: 20_000 });
    const reflections = events(parent.dir).filter((e) => e.type === "memory");
    expect(reflections.length).toBeGreaterThan(1);
    expect(reflections[0]).toMatchObject({ part: "stream", kind: "reflection" });
    expect(reflections[0].error).toBeUndefined();
    expect((reflections[0].stored as string[])[0]).toMatch(/^I realised: \w+ heard \d+ lines$/);
    const [b] = await runBranches({ parentDir: parent.dir, atSeconds: 20, change: { remove: [], say: [], set: [] }, backend: talker(), runsDir });
    expect(b.divergences).toEqual([]);
    expect(b.checkpointSha256).toBe(parent.checkpointSha256);
    const steps = (dir: string) => events(dir).filter((e) => e.type === "action" || e.type === "memory").map((e) => [e.agent, e.action ?? e.kind]);
    expect(steps(b.dir)).toEqual(steps(parent.dir));
  });

  it("is part of a life: the stream goes on in the next run", async () => {
    const d = mkdtempSync(join(tmpdir(), "stream-life-"));
    const s = scenario({ lives: { id: "v" }, budget: { seconds: 10, stepsPerAgent: 4 } });
    await runInText({ scenario: s, scenarioSha256: "x", backend: talker(), label: "t", seed: 0, runsDir: join(d, "runs") });
    await runInText({ scenario: s, scenarioSha256: "x", backend: talker(), label: "t", seed: 0, runsDir: join(d, "runs") });
    const life = JSON.parse(readFileSync(join(d, "lives", "v", "Ana", "life.json"), "utf8")) as LifeFile;
    const state = (sha: string | null) => (JSON.parse(readFileSync(join(d, "lives", "v", "Ana", "states", `${sha}.json`), "utf8")) as LifeState).mind!.stream as StreamState;
    expect(state(life.runs[0].end).step).toBe(4);
    expect(state(life.runs[1].end).step).toBe(8);
    expect(state(life.runs[1].end).memories.length).toBeGreaterThan(state(life.runs[0].end).memories.length);
  });
});
