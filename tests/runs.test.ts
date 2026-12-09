import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runRow, runRows, runsPage, writeRunsIndex } from "../src/sim/runs.js";

const put = (dir: string, name: string, v: unknown) => writeFileSync(join(dir, name), typeof v === "string" ? v : JSON.stringify(v));

/** A runs folder: one finished teaching run in the text twin, one grove run, one that never finished. */
function fakeRuns(): string {
  const root = mkdtempSync(join(tmpdir(), "sim-runs-"));
  const teach = join(root, "20261205-134106-teach-skill-v2-text-openai-s0");
  mkdirSync(teach);
  put(teach, "manifest.json", { runId: "t", scenarioId: "teach-skill-v2", backend: "openai:Qwen/Qwen3-4B-AWQ", agentBackends: { Bruno: "openai:Llama" }, seed: 0, code: { dirty: false }, world: { kind: "text" }, startedAt: "2026-12-05T13:41:06.000Z", scenario: { agents: [{ name: "Tomas" }, { name: "Ana" }, { name: "Bruno" }] } });
  put(teach, "summary.json", { seconds: 239.96 });
  put(teach, "judge.json", { judgeVersion: "3", agents: { Tomas: { steps: 10, failedActions: 1, messages: { public: 4, private: 1 } }, Ana: { steps: 10, failedActions: 3, messages: { public: 0, private: 0 } } }, gifts: { "Ana>Tomas": 2 }, inequality: 0.1,
    teaching: { condition: "dialogue", chance: 0.25, mean: { n: 2, pre: 0.222, post: 0.555, gain: 0.333, exactPost: 0.5 } } });
  put(teach, "probes.csv", "t,agent,kind,probe,trigger,answer,why,error\n90000,Ana,probe,interest,after pre-test,3,x,\n90000,Bruno,probe,interest,after pre-test,4,y,\n90001,Ana,press,,,,,\n");
  put(teach, "events.jsonl", JSON.stringify({ t: 0, type: "run_start" }) + "\n");
  const grove = join(root, "20261203-101010-grove-commons-openai-s1");
  mkdirSync(grove);
  put(grove, "manifest.json", { scenarioId: "grove-commons", backend: "openai:Qwen/Qwen3-4B-AWQ", world: { version: "1.21.1" }, scenario: { agents: [{ name: "A" }], humans: ["Alex"] } });
  put(grove, "summary.json", { seconds: 270 });
  put(grove, "judge.json", { agents: { A: { steps: 5, failedActions: 0 } }, gifts: {}, grove: { final: 0, collapsed: true } });
  const broken = join(root, "20261201-000000-hello-world-scripted-s0");
  mkdirSync(broken);
  put(broken, "manifest.json", { scenarioId: "hello-world", backend: "scripted", world: {} });
  return root;
}

describe("the runs dashboard", () => {
  it("reads a run's headline numbers, models, teaching scores and probe means", () => {
    const root = fakeRuns();
    const r = runRow(join(root, "20261205-134106-teach-skill-v2-text-openai-s0"));
    expect(r).toMatchObject({ scenario: "teach-skill-v2", setting: "text", agents: 3, seconds: 240, steps: 20, failedShare: 0.2, messages: 5, gifts: 2, inequality: 0.1, probes: 2, date: "2026-12-05 13:41" });
    expect(r.models).toEqual(["openai:Qwen/Qwen3-4B-AWQ", "openai:Llama"]);
    expect(r.teaching).toEqual({ condition: "dialogue", pre: 0.222, post: 0.555, gain: 0.333, exactPost: 0.5, chance: 0.25, n: 2 });
    expect(r.probeMeans).toEqual({ interest: 3.5 });
    expect(r.problem).toBeUndefined();
  });

  it("marks the grove's end, the humans in a run, and runs that did not finish", () => {
    const rows = runRows(fakeRuns());
    expect(rows.map((r) => r.scenario)).toEqual(["teach-skill-v2", "grove-commons", "hello-world"]);
    expect(rows[1]).toMatchObject({ setting: "minecraft", commonsFinal: 0, collapsed: true, humans: ["Alex"] });
    expect(rows[2].problem).toMatch(/summary/);
    expect(rows[2].date).toBe("2026-12-01 00:00");
  });

  it("writes one page linking each run's replay, written when missing, with no network", () => {
    const root = fakeRuns();
    const path = writeRunsIndex(root);
    expect(existsSync(join(root, "20261205-134106-teach-skill-v2-text-openai-s0", "view.html"))).toBe(true);
    const html = readFileSync(path, "utf8");
    expect(html).toContain("20261205-134106-teach-skill-v2-text-openai-s0/view.html");
    expect(html).not.toMatch(/(src|href)="https?:/);
  });

  it("reads each run's development for the series panel, and the lives its agents lived", () => {
    const root = fakeRuns();
    const dir = join(root, "20261208-090000-village-text-scripted-s0");
    mkdirSync(dir);
    put(dir, "manifest.json", { scenarioId: "village", lives: { id: "village-1", start: "head", saves: true, agents: { Ana: { life: "village-1/Ana", age: 2, startSha: "abc" } } }, scenario: { agents: [{ name: "Ana" }] } });
    put(dir, "events.jsonl", [{ t: 0, type: "run_start" }, { t: 5, type: "action", agent: "Ana", action: { action: "say", text: "hi" } }, { t: 6, type: "result", agent: "Ana", ok: true }].map((e) => JSON.stringify(e)).join("\n"));
    const r = runRow(dir);
    expect(r.lives).toEqual(["village-1/Ana"]);
    expect(r.trend?.run.messages).toBe(1);
    put(dir, "analysis.json", { development: { windowing: "days", windows: [], marks: [], population: {}, run: { messages: 9 }, end: {} } });
    expect(runRow(dir).trend?.run.messages).toBe(9);
    const html = runsPage([r]);
    expect(html).toContain('id="series"');
    expect(html).toContain("function lineChart");
  });

  it("keeps a run's text from closing the page's script", () => {
    const html = runsPage([{ id: "x</script><b>", date: "", scenario: "s", setting: "text", models: [], agents: 0, humans: [], probes: 0, probeMeans: {} }]);
    expect(html).not.toContain("x</script>");
  });
});
