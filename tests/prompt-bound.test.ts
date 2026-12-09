import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ChatLine, heardLines, renderObservation } from "../src/agent/observation.js";
import type { CompletionRequest } from "../src/llm/backend.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import { wholeNumber } from "../src/sim/args.js";
import { runBranches } from "../src/sim/branch-run.js";
import type { RunEvent } from "../src/sim/log.js";
import { runRow } from "../src/sim/runs.js";
import { HEARD_CHARS, Scenario, recordedScenario } from "../src/sim/scenario.js";
import { runInText } from "../src/sim/text-run.js";
import { viewData } from "../src/sim/view.js";

const line = (i: number): ChatLine => ({ from: "Ana", text: `message ${i} ${"x".repeat(40)}`, t: i });
const obs = (chat: ChatLine[]) => ({ t: 0, position: { x: 0, y: 64, z: 0 }, health: 20, food: 20, timeOfDay: 1000, inventory: {}, nearbyBlocks: {}, nearbyPlayers: [], chat });

describe("what one prompt shows of what was heard", () => {
  it("keeps the most recent lines that fit and says how many earlier ones it leaves out", () => {
    const chat = Array.from({ length: 50 }, (_, i) => line(i));
    const { shown, dropped } = heardLines(chat, 600);
    expect(shown.join("\n").length).toBeLessThanOrEqual(600);
    expect(dropped + shown.length).toBe(50);
    expect(shown.at(-1)).toContain("message 49 ");
    const text = renderObservation(obs(chat), 600);
    expect(text).toContain(`(${dropped} earlier messages not shown)`);
    expect(text).not.toContain("message 0 ");
  });

  it("always shows the last line, says one message in the singular, and shows everything without a cap", () => {
    expect(heardLines([line(0), line(1)], 5)).toEqual({ shown: [`  Ana: ${line(1).text}`], dropped: 1 });
    expect(renderObservation(obs([line(0), line(1)]), 5)).toContain("(1 earlier message not shown)");
    expect(heardLines(Array.from({ length: 50 }, (_, i) => line(i)), null).dropped).toBe(0);
    expect(renderObservation(obs([]), 5)).toContain("(silence)");
  });

  it("is a scenario default, and a run recorded before it replays with no cap", () => {
    const base = { id: "x", description: "", world: "w", agents: [{ name: "Ana", description: "" }], budget: { seconds: 10, stepsPerAgent: 1 } };
    expect(Scenario.parse(base).mind.heardChars).toBe(HEARD_CHARS);
    expect(Scenario.parse({ ...base, mind: { memorySteps: 2 } }).mind.heardChars).toBe(HEARD_CHARS);
    expect(recordedScenario({ ...base, mind: { memorySteps: 8, temperature: 0.7 } }).mind.heardChars).toBeNull();
    expect(recordedScenario({ ...base, mind: { memorySteps: 8, temperature: 0.7, heardChars: 900 } }).mind.heardChars).toBe(900);
  });
});

/** Four talkers say a long line every step; Dario only waits, the longest wait there is, so he hears a
 *  great deal between his steps (place-hall seed 1, 2026-12-09: 37 lines at once). The backend refuses
 *  a prompt past its context, as vLLM does. */
const LIMIT_CHARS = 16_000;
const talkers = ["Ana", "Bruno", "Carla", "Eva"];
function flood(heardChars: number | null) {
  return Scenario.parse({
    id: "long-chat", description: "A hall full of talk and one listener.", world: "A hall.",
    agents: [...talkers, "Dario"].map((name) => ({ name, description: "" })),
    actions: ["say", "wait"], mind: { memorySteps: 4, temperature: 0, heardChars },
    budget: { seconds: 120, stepsPerAgent: 200 },
  });
}
function vllmLike(limit = LIMIT_CHARS) {
  return new ScriptedBackend("vllm-like", (req: CompletionRequest) => {
    const chars = req.system.length + req.messages.reduce((n, m) => n + String(m.content).length, 0);
    if (chars > limit) throw new Error(`HTTP 400 the prompt is ${chars} characters, past ${limit}`);
    const me = /^You are (\w+),/.exec(req.system)![1];
    return me === "Dario" ? '{"action":"wait","seconds":15}' : JSON.stringify({ action: "say", text: `${me} here, talking about the hall at some length, ${"la ".repeat(60)}` });
  });
}
const events = (dir: string): RunEvent[] => readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
const summary = (dir: string) => JSON.parse(readFileSync(join(dir, "summary.json"), "utf8")) as { agents: { name: string; llmErrors: number; noDecision: number }[] };
const dario = (dir: string) => summary(dir).agents.find((a) => a.name === "Dario")!;

describe("a long chat and a small context", () => {
  it("without a cap, the listener's prompts outgrow the context, and the summary, the replay and the runs page count it", async () => {
    const r = await runInText({ scenario: flood(null), scenarioSha256: "test", backend: vllmLike(), label: "nocap", seed: 0, runsDir: mkdtempSync(join(tmpdir(), "sim-bound-")) });
    expect(dario(r.dir).llmErrors).toBeGreaterThan(0);
    expect(dario(r.dir).noDecision).toBe(0); // what used to be the only count, and hid it
    expect(events(r.dir).some((e) => e.type === "error" && e.agent === "Dario")).toBe(true);
    expect(viewData(r.dir).modelErrors.Dario).toBe(dario(r.dir).llmErrors);
    expect(runRow(r.dir).modelErrors).toBe(summary(r.dir).agents.reduce((n, a) => n + a.llmErrors, 0));
  });

  it("with the default cap, every prompt fits and older lines are counted, not shown", async () => {
    const r = await runInText({ scenario: flood(HEARD_CHARS), scenarioSha256: "test", backend: vllmLike(), label: "cap", seed: 0, runsDir: mkdtempSync(join(tmpdir(), "sim-bound-")) });
    expect(summary(r.dir).agents.every((a) => a.llmErrors === 0)).toBe(true);
    const replies = readFileSync(join(r.dir, "replies.jsonl"), "utf8");
    expect(replies.split("\n").filter(Boolean).length).toBeGreaterThan(50);
    const heard = events(r.dir).filter((e) => e.type === "observation" && e.agent === "Dario").map((e) => (e.observation as { chat: unknown[] }).chat.length);
    expect(Math.max(...heard)).toBeGreaterThan(15); // the log keeps every line he heard
    expect(JSON.parse(readFileSync(join(r.dir, "manifest.json"), "utf8")).scenario.mind.heardChars).toBe(HEARD_CHARS);
  });

  it("a run recorded before the cap still branches without diverging", async () => {
    const runsDir = mkdtempSync(join(tmpdir(), "sim-bound-"));
    // A context large enough for every prompt: the parent's prompts are what an old run's were, uncapped.
    const s = { ...flood(null), budget: { seconds: 60, stepsPerAgent: 200 } };
    const p = await runInText({ scenario: s, scenarioSha256: "test", backend: vllmLike(1e9), label: "old", seed: 0, runsDir });
    expect(summary(p.dir).agents.every((a) => a.llmErrors === 0)).toBe(true);
    // Before T Dario heard more than the cap shows, so a replay under the default cap would diverge.
    const before = events(p.dir).filter((e) => e.type === "observation" && e.agent === "Dario" && e.t < 50_000);
    expect(before.some((e) => heardLines((e.observation as { chat: ChatLine[] }).chat, HEARD_CHARS).dropped > 0)).toBe(true);
    const mPath = join(p.dir, "manifest.json"), m = JSON.parse(readFileSync(mPath, "utf8"));
    delete m.scenario.mind.heardChars;
    writeFileSync(mPath, JSON.stringify(m));
    const [b] = await runBranches({ parentDir: p.dir, atSeconds: 50, change: { remove: [], say: [], set: [] }, backend: vllmLike(1e9), runsDir });
    expect(b.divergences ?? []).toEqual([]);
  });
});

describe("whole numbers on the command line", () => {
  it("accepts digits only, at least the minimum", () => {
    expect(wholeNumber("--seed", "0")).toBe(0);
    expect(wholeNumber("--seed", "17")).toBe(17);
    for (const bad of ["field", "", "1.5", "-1", "1e3", "0x10", " 3", "NaN"]) expect(() => wholeNumber("--seed", bad)).toThrow(/--seed is a whole number from 0/);
    expect(() => wholeNumber("--repeat", "0", 1)).toThrow(/--repeat is a whole number from 1, not "0"/);
  });

  it("pnpm sim run refuses --seed field before anything starts", () => {
    let err = "";
    try {
      execFileSync(process.execPath, ["--import", "tsx", "src/sim/cli.ts", "run", "scenarios/hello-world.json", "--backend", "scripted", "--setting", "text", "--seed", "field"],
        { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, SIM_HOME: mkdtempSync(join(tmpdir(), "sim-bound-")) } });
    } catch (e) { err = String((e as { stderr: string }).stderr); }
    expect(err).toContain('--seed is a whole number from 0, not "field"');
  });
});
