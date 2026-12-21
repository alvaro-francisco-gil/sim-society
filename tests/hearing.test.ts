import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Analysis } from "../src/analysis/index.js";
import type { CompletionRequest } from "../src/llm/backend.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import { colour, diffusionSkill, homes } from "../src/sim/diffusion.js";
import type { RunEvent } from "../src/sim/log.js";
import { Scenario } from "../src/sim/scenario.js";
import { runInText } from "../src/sim/text-run.js";

const names = ["Ana", "Bob", "Cyd", "Dia"];
/** Homes 10 apart on a 2×2 grid: Ana–Bob and Ana–Cyd are 10 blocks apart, Ana–Dia 14. */
const scenario = (hearing?: object) => Scenario.parse({
  id: "hearing-test", description: "Four homes; the holder speaks once.", world: "A village.",
  agents: names.map((name) => ({ name, description: "" })),
  diffusion: { holder: "Ana", seed: 3, level: 1, slots: 6, kinds: 4, mingleSeconds: 30, testSeconds: 20, homeSpacing: 10 },
  ...(hearing ? { hearing } : {}),
  budget: { seconds: 50, stepsPerAgent: 100 },
});
const { skill } = diffusionSkill(scenario().diffusion!, names);
const said = `the rule is ${skill.rule!.sequence.map(colour).join(", ")} repeated`;

/** Ana says the rule once, then tries to whisper it to Dia; everyone else waits. */
function policy() {
  const done = new Set<string>();
  return (req: CompletionRequest): string => {
    const me = /You are (\w+),/.exec(req.system)![1];
    if (me !== "Ana" || req.system.includes("TEST, ALONE")) return '{"action":"wait","seconds":3}';
    if (!done.has("say")) { done.add("say"); return JSON.stringify({ action: "say", text: said }); }
    if (!done.has("whisper")) { done.add("whisper"); return JSON.stringify({ action: "whisper", player: "Dia", text: said }); }
    return '{"action":"wait","seconds":3}';
  };
}

async function run(hearing?: object) {
  const dir = mkdtempSync(join(tmpdir(), "sim-hearing-"));
  const r = await runInText({ scenario: scenario(hearing), scenarioSha256: "test", backend: new ScriptedBackend("hearing", policy()), label: "test", seed: 0, runsDir: dir });
  const events: RunEvent[] = readFileSync(join(r.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  const analysis: Analysis = JSON.parse(readFileSync(join(r.dir, "analysis.json"), "utf8"));
  const chat = (n: string, priv: boolean) => events.some((e) => e.type === "observation" && e.agent === n
    && (e.observation as { chat: { from: string; text: string; private?: boolean }[] }).chat.some((c) => c.from === "Ana" && c.text === said && !!c.private === priv));
  const heardBy = (n: string) => chat(n, false), whisperedTo = (n: string) => chat(n, true);
  const results = events.filter((e) => e.type === "result" && e.agent === "Ana");
  return { events, analysis, heardBy, whisperedTo, results };
}

describe("homes for a diffusion", () => {
  it("lay agents on a grid, the given spacing apart, around the centre", () => {
    expect(homes(4, 10)).toEqual([{ dx: -5, dz: -5 }, { dx: 5, dz: -5 }, { dx: -5, dz: 5 }, { dx: 5, dz: 5 }]);
    expect(homes(6, 8).map((h) => h.dx)).toEqual([-8, 0, 8, -8, 0, 8]);
  });
});

describe("hearing by distance, in the text twin", () => {
  it("is off by default: one say reaches everyone, and no hearers are logged", async () => {
    const { heardBy, results } = await run();
    for (const n of ["Bob", "Cyd", "Dia"]) expect(heardBy(n)).toBe(true);
    expect(results[0]).toMatchObject({ ok: true, message: `you said "${said}"` });
    expect(results[0].heard).toBeUndefined();
  });

  it("a say reaches only agents within the radius, tells the speaker who heard, and logs them", async () => {
    const { heardBy, results, analysis } = await run({ sayRadius: 12 });
    expect(heardBy("Bob")).toBe(true);
    expect(heardBy("Cyd")).toBe(true);
    expect(heardBy("Dia")).toBe(false);
    expect(results[0]).toMatchObject({ ok: true, heard: ["Bob", "Cyd"], message: `you said "${said}"; heard by Bob, Cyd` });
    // The rule's path follows the hearers: Dia was out of earshot of the say, and reached by the whisper after it.
    expect(analysis.diffusion!.agents.Bob).toMatchObject({ reached: true, from: "Ana", via: "say" });
    expect(analysis.diffusion!.agents.Dia).toMatchObject({ reached: true, from: "Ana", via: "whisper" });
  });

  it("whispers reach any distance unless whisperRadius is set", async () => {
    const far = await run({ sayRadius: 12 });
    expect(far.results[1]).toMatchObject({ ok: true });
    expect(far.whisperedTo("Dia")).toBe(true);
    const near = await run({ sayRadius: 12, whisperRadius: 12 });
    expect(near.results[1]).toMatchObject({ ok: false });
    expect(String(near.results[1].message)).toMatch(/Dia is too far away to whisper to \(14 blocks/);
    expect(near.whisperedTo("Dia")).toBe(false);
  });

  it("tells a speaker when nobody was close enough", async () => {
    const { results } = await run({ sayRadius: 3 });
    expect(results[0]).toMatchObject({ heard: [], message: `you said "${said}"; nobody was close enough to hear you` });
  });
});

describe("notes", () => {
  it("refuse a note already in the notebook (case, spacing and full stop aside) as already written, after its time is spent", async () => {
    const lines = ["one", "two", "One.", "three", "four", "five", "one", "six"];
    let i = 0;
    const s = Scenario.parse({
      id: "notes-test", description: "One agent writes.", world: "A room.", agents: [{ name: "Ana", description: "" }],
      actions: ["note", "wait"], budget: { seconds: 30, stepsPerAgent: lines.length },
    });
    const dir = mkdtempSync(join(tmpdir(), "sim-notes-"));
    const r = await runInText({ scenario: s, scenarioSha256: "test", backend: new ScriptedBackend("notes", () => JSON.stringify({ action: "note", text: lines[i++] ?? "x" })), label: "test", seed: 0, runsDir: dir });
    const events: RunEvent[] = readFileSync(join(r.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    const results = events.filter((e) => e.type === "result").map((e) => e.ok);
    // "one" again, however long after: refused, and the result says the turn was wasted.
    expect(results).toEqual([true, true, false, true, true, true, false, true]);
    const wasted = events.filter((e) => e.type === "result" && e.wasted).map((e) => [e.wasted, String(e.message).slice(0, 15)]);
    expect(wasted).toEqual([["already written", "already written"], ["already written", "already written"]]);
    const notes = events.filter((e) => e.type === "result").map((e) => e.t);
    expect(notes[2] - notes[1]).toBeGreaterThanOrEqual(2000); // the refused note still took its time
  });

  it("put the notebook away for a while after two refused repeats in a row", async () => {
    const s = Scenario.parse({
      id: "notes-away", description: "One agent writes the same line.", world: "A room.", agents: [{ name: "Ana", description: "" }],
      actions: ["note", "wait"], budget: { seconds: 60, stepsPerAgent: 6 },
    });
    const dir = mkdtempSync(join(tmpdir(), "sim-notes-"));
    const r = await runInText({ scenario: s, scenarioSha256: "test", backend: new ScriptedBackend("same", () => '{"action":"note","text":"same"}'), label: "test", seed: 0, runsDir: dir });
    const events: RunEvent[] = readFileSync(join(r.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    const res = events.filter((e) => e.type === "result");
    expect(res.map((e) => e.ok)).toEqual([true, false, false, false, false, false]);
    expect(String(res[2].message)).toMatch(/put the notebook away for 30 seconds/);
    expect(String(res[3].message)).toMatch(/notebook is put away for \d+ more seconds/);
    expect(res[4].t - res[3].t).toBeLessThan(2000); // while it is away, trying costs no writing time
  });
});
