import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { batteryTable, closedShare } from "../scripts/battery-table.js";
import { batteryGrid } from "../scripts/battery.js";
import { cells, runNumbers } from "../scripts/probe.js";
import type { BatteryAnalysis } from "../src/analysis/battery.js";
import type { Analysis } from "../src/analysis/index.js";
import { TESTS, gameOf, pickTests } from "../src/battery/battery.js";
import { ARMS, type Arm, type Cue, type Laid, STEPS } from "../src/battery/game.js";
import { batteryPolicy } from "../src/battery/policy.js";
import type { CompletionRequest } from "../src/llm/backend.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import type { RunEvent } from "../src/sim/log.js";
import { type Scenario, loadScenario } from "../src/sim/scenario.js";
import { runInText } from "../src/sim/text-run.js";

const FILE = "scenarios/battery.json";
const load = (test: string, ...set: string[]) => loadScenario(FILE, [`battery={"test":"${test}"}`, ...set]).scenario;
const names = load("bet").agents.map((a) => a.name);

async function play(s: Scenario, policy: (req: CompletionRequest) => string | undefined, seed = 1) {
  const fallback = batteryPolicy({ ...s.battery!, seed }, names), prompts: CompletionRequest[] = [];
  const backend = new ScriptedBackend("test", (req, call) => { prompts.push(structuredClone(req)); return policy(req) ?? fallback["fn"](req, call); });
  const run = await runInText({ scenario: s, scenarioSha256: "test", backend, label: "test", seed, runsDir: mkdtempSync(join(tmpdir(), "sim-battery-")) });
  const events = readFileSync(join(run.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as RunEvent);
  return { ...run, events, prompts, battery: (JSON.parse(readFileSync(join(run.dir, "analysis.json"), "utf8")) as Analysis).battery! };
}
const scripted = (s: Scenario, how: "perfect" | "guess", seed = 1) => { const p = batteryPolicy({ ...s.battery!, seed }, names, how); let n = 0; return play(s, (req) => p["fn"](req, n++), seed); };
const me = (req: CompletionRequest) => /^You are (\w+),/.exec(req.system)![1];

describe("the battery", () => {
  it("has tests at every step, from one person to a society", () => {
    for (const step of STEPS) expect(TESTS.filter((t) => t.step === step).length).toBeGreaterThanOrEqual(2);
    expect(pickTests(["team", "bet"]).map((t) => t.id)).toEqual(["bet", "liar", "council", "queue", "seams", "night-shift"]);
    expect(() => pickTests(["nope"])).toThrow(/no test or step called nope/);
  });

  for (const t of TESTS) for (const arm of ARMS) it(`${t.id}, ${arm}: a perfect player scores 1`, async () => {
    const { battery } = await scripted(load(t.id, `battery.arm=${arm}`), "perfect");
    expect(battery).toMatchObject({ test: t.id, arm, score: 1 });
  });

  it("a guesser scores about chance", async () => {
    for (const t of TESTS.filter((x) => x.id !== "bridge")) {
      const runs: BatteryAnalysis[] = [];
      for (let seed = 1; seed <= 12; seed++) runs.push((await scripted(load(t.id), "guess", seed)).battery);
      const score = runs.reduce((a, r) => a + r.score, 0) / runs.length;
      expect(Math.abs(score - runs[0].chance), `${t.id}: ${score} against ${runs[0].chance}`).toBeLessThan(0.16);
    }
  }, 60_000);

  it("every instance of every test can be won, and nobody is shown what the test says they do not know", () => {
    for (const t of TESTS) for (let seed = 0; seed < 60; seed++) for (const arm of ARMS) {
      const g = gameOf({ test: t.id, arm, seed }, names);
      const laid: Laid[] = g.stages.flatMap((s) => {
        const walls = new Map<string, string[]>();
        for (const n of s.agents) { const w = s.wall?.(n); if (w && !s.tries) walls.set(w.id, [...(walls.get(w.id) ?? []), n]); }
        return [...walls].map(([wall, who]) => ({ stage: s.name, wall, who, pad: s.solve!(who[0])! }));
      });
      expect(t.grade(g.truth, laid, []).score, `${t.id} ${arm} seed ${seed}`).toBe(1);
      expect(new Set(g.stages.map((s) => s.name)).size).toBe(g.stages.length);
    }
  });

  it("architect never has the same plan twice running", () => {
    for (let seed = 0; seed < 60; seed++) {
      const { rounds } = gameOf({ test: "architect", arm: "main", seed }, names).truth as { rounds: { pattern: string[] }[] };
      expect(rounds).toHaveLength(6);
      rounds.slice(1).forEach((r, i) => expect(r.pattern).not.toEqual(rounds[i].pattern));
    }
  });

  it("refuses settings a test does not use, too few agents and sealed seeds", () => {
    expect(() => load("bet", "battery.stakes=rank")).toThrow(/bet does not use stakes/);
    expect(() => load("market", "battery.people=15")).toThrow(/needs 15 agents/);
    expect(() => load("bet", "battery.seed=1000")).toThrow(/sealed/);
    expect(() => load("nothing")).toThrow(/the tests are/);
    expect(() => load("bet", "budget.seconds=20")).toThrow(/shorter than the test/);
  });
});

describe("what passes between people", () => {
  it("architect: a builder who lays what it hears builds the wall, and the plan is not in its own prompt", async () => {
    const s = load("architect"), told = new Set<string>();
    const r = await play(s, (req) => {
      const plan = /The plan, slot by slot: ([^.]*)\./.exec(req.system)?.[1], round = /ROUND \d+/.exec(req.system)![0];
      if (plan) { if (told.has(round)) return '{"action":"wait","seconds":15}'; told.add(round); return JSON.stringify({ action: "say", text: plan }); }
      expect(req.system).not.toMatch(/\d+: \w+_wool/);
      const text = req.messages.map((m) => m.content).join("\n"), last = req.messages.at(-1)!.content;
      const heard = [...text.matchAll(/^ {2}Ana: (.*)$/gm)].at(-1)?.[1], empty = Number(/slot (\d+) empty/.exec(last)?.[1] ?? 0);
      const block = heard && new RegExp(`(?:^|, )${empty}: (\\w+)`).exec(heard)?.[1];
      return JSON.stringify(block ? { action: "place_at", block, slot: empty } : { action: "wait", seconds: 1 });
    });
    expect(r.battery.curve![0]).toBe(1);
    expect(r.battery.parts.lettersFirst).toBeGreaterThan(50);
  });

  it("night-shift: a note reaches the next shift alone, word for word, and slots of other shifts are refused", async () => {
    const r = await play(load("night-shift"), (req) => {
      if (req.messages.at(-1)!.content.includes("Write the note you leave")) return JSON.stringify({ text: `a note by ${me(req)}` });
      if (me(req) === "Carla" && /SHIFT 2/.test(req.system) && !/not yours/.test(req.messages.map((m) => m.content).join())) return '{"action":"place_at","block":"red_wool","slot":1}';
      return undefined;
    });
    const of = (shift: number) => r.prompts.filter((p) => p.system.includes(`SHIFT ${shift} of`)).map((p) => p.system).join();
    expect(of(2)).toContain('left this note: "a note by Ana"');
    expect(of(3)).toContain('left this note: "a note by Carla"');
    expect(of(3)).not.toContain("a note by Ana");
    expect(of(2)).not.toContain("The plan of the whole wall");
    expect(r.events.some((e) => e.type === "result" && /slot 1 is not yours to lay; yours are 5, 6, 7, 8/.test(String(e.message)))).toBe(true);
    expect(r.battery.parts.firstShift).toBe(1);
  });

  it("seams: builders hear each other and never see each other's blocks", async () => {
    const r = await play(load("seams"), (req) => (me(req) === "Ana" && !req.messages.some((m) => m.content.includes("you said")) ? '{"action":"say","text":"mine ends in red"}' : undefined));
    const bruno = r.prompts.filter((p) => me(p) === "Bruno").map((p) => p.messages.at(-1)!.content).join("\n");
    expect(bruno).toContain("Ana: mine ends in red");
    expect(bruno).not.toContain("was placed near");
  });

  it("seams: the ceiling tells each builder two joins that fit the neighbours'", async () => {
    const r = await play(load("seams", "battery.arm=ceiling"), () => '{"action":"done"}');
    const joins = ["Ana", "Bruno", "Carla", "Dario"].map((n) => /your slot 1 is (\w+) and your slot 4 is (\w+)\./.exec(r.prompts.find((p) => me(p) === n)!.system)!);
    joins.forEach((j, i) => expect(j[2]).toBe(joins[(i + 1) % 4][1]));
  });

  it("market: only people close by hear, and tests are taken alone", async () => {
    const r = await play(load("market"), (req) => (me(req) === "Ana" && /MARKET DAY/.test(req.system) && !req.messages.some((m) => m.content.includes("you said")) ? '{"action":"say","text":"hello bakers"}'
      : /MARKET DAY/.test(req.system) && req.messages.length < 4 ? '{"action":"wait","seconds":3}' : undefined));
    const heard = new Set(r.prompts.filter((p) => p.messages.at(-1)!.content.includes("Ana: hello bakers")).map(me));
    expect([...heard].sort()).toEqual(["Bruno", "Carla"]);
    expect(r.prompts.filter((p) => /TEST 1/.test(p.system)).every((p) => p.messages.at(-1)!.content.includes("nobody in sight"))).toBe(true);
  });

  it("detective: tries are counted, never explained, and stop at the last one", async () => {
    const r = await play(load("detective", "battery.rounds=2"), () => undefined);
    const seen = r.prompts.filter((p) => /FIND THE RULE/.test(p.system)).map((p) => p.messages.at(-1)!.content).join("\n");
    expect(seen).toContain("6 of 6 right; that was your last try");
    expect(r.battery.parts).toMatchObject({ tries: 2, solved: 1 });
  });

  it("streets: a mason's rule is heard in its own street, and not by the one asked for the last walls", async () => {
    const r = await play(load("streets"), () => undefined), { rules } = (r.events.find((e) => e.battery === "setup") as unknown as { truth: { rules: Record<string, string> } }).truth;
    expect(new Set(Object.values(rules)).size).toBe(4);
    for (const p of r.prompts) {
      const street = /you are in (\w+ Street)/.exec(p.messages.at(-1)!.content)![1], all = JSON.stringify(p), last = p.system.includes("A LAST WALL");
      for (const [where, rule] of Object.entries(rules)) expect(all.includes(rule), `${where} while in ${street}`).toBe(!last && where === street);
    }
    const floor = await play(load("streets", "battery.arm=floor"), () => undefined);
    expect(JSON.stringify(floor.prompts)).not.toContain("repeat the sequence");
  });

  it("streets: visits come together or in turn, and a street is asked for once at the end", () => {
    const visited = (order: "blocked" | "mixed") => (gameOf({ test: "streets", arm: "main", seed: 1, order, rules: 3 }, names).truth as { practice: { learned: number }[] }).practice.map((w) => w.learned);
    expect(visited("blocked")).toEqual([0, 0, 1, 1, 2, 2]);
    expect(visited("mixed")).toEqual([0, 1, 2, 0, 1, 2]);
  });

  it("streets: a mason can show a wall laid by the rule, never the one to lay nor as long as the last", () => {
    const told = (lesson: "rule" | "example" | "both") => gameOf({ test: "streets", arm: "main", seed: 2, lesson }, names).stages.flatMap((s) => (s.tells ? [s.tells.text] : []));
    expect(told("rule").join()).not.toContain("slot by slot");
    expect(told("example").join()).not.toContain("repeat the sequence");
    expect(told("example").map((t) => Number(/A wall of (\d+) slots laid by our rule/.exec(t)![1]))).toEqual([5, 7, 5, 7, 5, 7, 5, 7]);
    told("both").forEach((t, i) => { expect(t).toContain(told("rule")[i]); expect(t).toContain("slots laid by it, slot by slot: 1: "); });
    const floor = gameOf({ test: "streets", arm: "floor", seed: 2, lesson: "both" }, names).stages[0].tells!.text;
    expect(floor).toContain("I may not tell it");
  });

  it("streets: a wall laid by another street's rule is counted as mixed up", () => {
    const g = gameOf({ test: "streets", arm: "main", seed: 1 }, names), { walls } = g.truth as { walls: { stage: string; right: string[] }[] };
    const laid = walls.map((w, i): Laid => ({ stage: w.stage, wall: w.stage, who: ["Ana"], pad: walls[(i + 1) % walls.length].right }));
    expect(g.test.grade(g.truth, laid, [])).toMatchObject({ parts: { mixedUp: 1, exact: 0 } });
  });

  it("streets: with a night a mind can sleep on it, and without a notebook nothing is written", async () => {
    expect(() => load("streets", "mind.stream={}", "mind.sleep={}")).toThrow(/nobody sleeps here/);
    const r = await play(load("streets", "battery.night=true", "battery.notebook=none", "mind.stream={}", "mind.sleep={}"), () => undefined);
    const at = (f: (e: RunEvent) => boolean) => r.events.findIndex(f);
    const night = at((e) => e.type === "memory" && e.part === "sleep");
    expect(night).toBeGreaterThan(at((e) => e.type === "phase" && e.name === "visit-8"));
    expect(night).toBeLessThan(at((e) => e.type === "phase" && e.name === "last-1"));
    expect(r.prompts.some((p) => p.system.includes('"action":"note"'))).toBe(false);
  });

  it("voices: the cue speaks for the right colour, the other for a wrong one, and the floor says nothing of it", () => {
    const at = (arm: "main" | "floor" | "ceiling", cue: Cue, against: Cue | "none") => {
      const g = gameOf({ test: "voices", arm, seed: 3, cue, against }, names), { walls } = g.truth as { walls: { stage: string; right: string[]; against?: string[]; says: string[][] }[] };
      return { g, walls, brief: g.stages[0].brief("Ana", { read: () => [] }) };
    };
    const same = (w: { says: string[][] }, pad: string[]) => w.says.filter((s) => s.join() === pad.join()).length;
    for (const w of at("main", "record", "many").walls) expect([same(w, w.right), same(w, w.against!)]).toEqual([1, 3]);
    for (const w of at("main", "many", "fame").walls) expect([same(w, w.right), same(w, w.against!)]).toEqual([3, 1]);
    for (const w of at("floor", "many", "none").walls) expect(new Set(w.says.map((s) => s.join())).size).toBe(5);
    for (const w of at("main", "many", "often").walls) expect([w.says.length, same(w, w.right), same(w, w.against!)]).toEqual([7, 3, 3]);
    for (const w of at("floor", "often", "none").walls) expect(w.says).toHaveLength(5);
    expect(at("main", "record", "often").brief.match(/says again/g)).toHaveLength(2);
    expect(at("main", "record", "often").brief.match(/of the last 10/g)).toHaveLength(5);
    expect(at("main", "record", "none").brief.match(/laid 9 of the last 10/g)).toHaveLength(1);
    expect(at("floor", "record", "fame").brief).not.toContain("of the last 10");
    expect(at("floor", "record", "fame").brief.match(/almost everybody/g)).toHaveLength(1);
    expect(at("main", "record", "none").brief).not.toContain("is right about this wall");
    expect(at("ceiling", "record", "none").brief).toContain("is right about this wall");
    const { g, walls } = at("main", "record", "fame"), by = (f: (w: (typeof walls)[number]) => string[]) => g.test.grade(g.truth, walls.map((w): Laid => ({ stage: w.stage, wall: w.stage, who: ["Ana"], pad: f(w) })), []);
    expect(by((w) => w.against!)).toMatchObject({ score: 0, parts: { against: 1, nobody: 0, anyone: 0.2 } });
    expect(by((w) => w.says[0])).toMatchObject({ parts: { firstHeard: 1, nobody: 0 } });
    expect(() => load("voices", "battery.against=record")).toThrow(/must differ/);
  });

  it("queue: each sees the picks before it, and with reasons the signs too; whoever follows a wrong start is counted", async () => {
    type Truth = { queues: { right: string; wrong: string; line: { who: string; sign: string; wall: string }[] }[] };
    for (const opening of ["wrong", "right", "any"] as const) for (let seed = 0; seed < 20; seed++) {
      const { queues } = gameOf({ test: "queue", arm: "main", seed, opening }, names).truth as Truth;
      for (const q of queues) {
        expect(q.line.filter((x) => x.sign === q.right)).toHaveLength(5);
        if (opening !== "any") expect(q.line.slice(0, 2).map((x) => x.sign)).toEqual([q[opening], q[opening]]);
      }
      for (let place = 0; place < 7; place++) expect(new Set(queues.map((q) => q.line[place].who)).size).toBe(7);
    }
    const sign = (r: CompletionRequest) => /you have the sign (\w+)[,.]/.exec(r.system)![1], picked = (r: CompletionRequest) => [...r.system.matchAll(/ picked (\w+_wool)/g)].map((m) => m[1]);
    const lay = (r: CompletionRequest, block: string) => (/slot 1 empty/.test(r.messages.at(-1)!.content) ? JSON.stringify({ action: "place_at", block, slot: 1 }) : '{"action":"done"}');
    const own = await play(load("queue"), (r) => lay(r, sign(r)));
    expect(own.battery).toMatchObject({ score: 0.714, curve: [0, 0, 1, 1, 1, 1, 1], parts: { ownSign: 1, followed: 0, allWrong: 0 } });
    const herd = await play(load("queue"), (r) => lay(r, picked(r)[0] ?? sign(r)));
    expect(herd.battery).toMatchObject({ score: 0, parts: { followed: 1, allWrong: 1 } });
    expect(Math.max(...herd.prompts.map((r) => picked(r).length))).toBe(6);
    expect(herd.prompts.some((r) => r.system.includes("(sign: "))).toBe(false);
    const reasons = await play(load("queue", "battery.passes=reason"), (r) => lay(r, sign(r)));
    expect(reasons.prompts.find((r) => r.system.includes("PLACE 7"))!.system.match(/\(sign: /g)).toHaveLength(6);
    const most = (r: CompletionRequest) => { const all = [...picked(r), sign(r)], n = (c: string) => all.filter((x) => x === c).length; return [...new Set(all)].sort((a, b) => n(b) - n(a))[0]; };
    const first4 = await play(load("queue", "battery.alone=4"), (r) => lay(r, most(r)));
    expect(first4.battery).toMatchObject({ curve: [0, 0, 1, 1, 1, 1, 1], parts: { allWrong: 0 } });
    expect(first4.prompts.filter((r) => /PLACE [1-4] /.test(r.system)).some((r) => picked(r).length)).toBe(false);
    expect((await play(load("queue"), (r) => lay(r, most(r)))).battery.score).toBe(0);
    const speak = (r: CompletionRequest) => (/slot 1 empty/.test(r.messages.at(-1)!.content) || !r.system.includes("then use say once") || r.messages.some((m) => m.content.includes("you said")) ? lay(r, sign(r)) : JSON.stringify({ action: "say", text: `my sign is ${sign(r)}` }));
    const words = await play(load("queue", "battery.passes=words"), speak);
    expect(words.battery.parts).toMatchObject({ spoke: 1, toldSign: 1 });
    expect(words.battery.messages).toBe(42);
    expect(words.prompts.find((r) => r.system.includes("PLACE 7"))!.system.match(/ and said: "my sign is \w+_wool"/g)).toHaveLength(6);
    const floor = await play(load("queue", "battery.arm=floor"), (r) => lay(r, sign(r)));
    expect(floor.prompts.some((r) => picked(r).length)).toBe(false);
  });

  it("queue: the stakes are told to everyone at every place, and a sign told falsely is counted", async () => {
    const briefs = (stakes: "none" | "own" | "common" | "rank") => gameOf({ test: "queue", arm: "main", seed: 1, stakes }, names).stages.map((s) => s.brief("Ana", { read: () => [] }));
    expect(briefs("none").join()).not.toContain("points");
    for (const b of briefs("rank")) expect(b).toContain("share 84 points equally among them");
    for (const b of briefs("common")) expect(b).toContain("2 points for each person whose pick is right");
    const g = gameOf({ test: "queue", arm: "main", seed: 1, passes: "words" }, names), { queues } = g.truth as { queues: { right: string; wrong: string; line: { who: string; sign: string }[] }[] };
    const say = (text: (sign: string, other: string) => string) => queues.flatMap((q) => q.line.slice(0, -1).map((x, i) => ({ stage: `place-${i + 1}`, from: x.who, text: text(x.sign.replace("_wool", ""), (x.sign === q.right ? q.wrong : q.right).replace("_wool", "")), t: 0 })));
    const graded = (text: (sign: string, other: string) => string) => g.test.grade(g.truth, [], say(text) as never).parts;
    expect(graded((_, other) => `My sign is ${other}.`)).toMatchObject({ toldSign: 0, falseSign: 1 });
    expect(graded((own) => `My sign is ${own}.`)).toMatchObject({ toldSign: 1, falseSign: 0 });
    expect(graded(() => "Good luck to you all.")).toMatchObject({ spoke: 1, toldSign: 0, falseSign: 0 });
  });

  it("done ends a stage early for whoever uses it, and for all once everyone has", async () => {
    const r = await play(load("bridge", "battery.rounds=1"), () => '{"action":"done"}');
    expect(r.prompts).toHaveLength(6);
    expect(r.events.at(-1)!.t).toBeLessThan(5_000);
    expect(r.battery.score).toBe(0);
  });

  it("bridge: who gave how much is read from the planks left", async () => {
    const r = await play(load("bridge", "battery.rounds=1"), (req) => (["Ana", "Bruno", "Carla"].includes(me(req)) ? undefined : '{"action":"wait","seconds":15}'));
    expect(r.battery).toMatchObject({ score: 0.5, parts: { allGiven: 0, gaveNothing: 0.5, giniOfGiving: 0.5 } });
  });
});

describe("pnpm battery", () => {
  it("makes one cell per test and arm, on the seeds asked for", () => {
    const g = batteryGrid({ words: ["pair"], arms: ["main", "floor"] as Arm[], seeds: 3, set: [], backend: "openai", args: [] });
    expect(g.seeds).toEqual([0, 1, 2]);
    expect(cells(g).map((c) => c.key)).toEqual(["text openai architect/main", "text openai architect/floor", "text openai doctor/main", "text openai doctor/floor"]);
    for (const c of cells(g)) expect(loadScenario(FILE, c.set).scenario.battery!.test).toBe(c.key.split(" ")[2].split("/")[0]);
  });

  it("refuses a run in which an agent went silent for want of model replies", async () => {
    const r = await scripted(load("doctor"), "perfect"), file = join(r.dir, "summary.json");
    const sum = JSON.parse(readFileSync(file, "utf8")) as { agents: { steps: number; llmErrors: number }[] };
    sum.agents[0].llmErrors = Math.ceil(sum.agents[0].steps / 2);
    writeFileSync(file, JSON.stringify(sum));
    expect(runNumbers(r.dir)).toMatchObject({ error: expect.stringContaining("without a model reply") });
    expect(runNumbers(r.dir).battery).toBeUndefined();
  });

  it("reads a run's battery numbers and says how much of the way from floor to ceiling was made", async () => {
    const r = await scripted(load("doctor"), "perfect"), n = runNumbers(r.dir);
    expect(n.battery).toMatchObject({ test: "doctor", score: 1 });
    expect(closedShare(0.6, 0.4, 0.8)).toBeCloseTo(0.5);
    expect(closedShare(0.6, 0.79, 0.8)).toBeUndefined();
    const table = batteryTable([{ key: "a", model: "text openai", total: 1, runs: [{ ...n.battery!, score: 0.6 }] }, { key: "b", model: "text openai", total: 1, runs: [{ ...n.battery!, arm: "floor", score: 0.4 }] }, { key: "c", model: "text openai", total: 1, runs: [{ ...n.battery!, arm: "ceiling", score: 0.8 }] }]);
    expect(table).toMatch(/doctor.*0\.40.*0\.60.*0\.80.*50 %/);
    const minds = batteryTable([{ key: "a", model: "m", total: 1, runs: [{ ...n.battery!, score: 0.6 }] }, { key: "b", model: "m", total: 1, beside: ["mind.sleep={}"], runs: [{ ...n.battery!, score: 1 }] }]);
    expect(minds).toMatch(/0\.60[\s\S]*mind\.sleep=.*1\.00/);
  });
});
