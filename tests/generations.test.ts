import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Example, GenerationConfig, buildDataset, chooseAgents, outcome } from "../src/generations/data.js";
import { AdapterRecord, GenerationFile, adapterRecord, adapterSha256, runAdapters } from "../src/generations/lineage.js";
import type { CompletionRequest } from "../src/llm/backend.js";
import { OpenAiCompatibleBackend } from "../src/llm/openai-compatible.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import { promptHash, readReplies } from "../src/sim/branch.js";
import { colour, diffusionSkill } from "../src/sim/diffusion.js";
import type { RunEvent } from "../src/sim/log.js";
import { Scenario } from "../src/sim/scenario.js";
import { runInText } from "../src/sim/text-run.js";

const names = ["Ana", "Bob", "Cyd"];
const scenario = Scenario.parse({
  id: "gen-test", description: "One holder whispers the rule; the others guess.", world: "A village.",
  agents: names.map((name) => ({ name, description: "" })),
  diffusion: { holder: "Ana", seed: 3, level: 1, slots: 6, kinds: 4, mingleSeconds: 30, testSeconds: 30 },
  budget: { seconds: 60, stepsPerAgent: 200 },
});
const { skill } = diffusionSkill(scenario.diffusion!, names);
const said = `the rule is ${skill.rule!.sequence.map(colour).join(", ")} repeated`;

/** Ana notes the rule and whispers it to Bob; in the test the noted lay the rule. Cyd's every third
 *  reply is unusable (a retry) and Bob places on slot 99 once (a failed action). */
function policy() {
  let whispered = false, misplaced = false;
  return new ScriptedBackend("gen", (req: CompletionRequest, call: number): string => {
    const me = /You are (\w+),/.exec(req.system)![1];
    const seen = String(req.messages.at(-1)?.content ?? "");
    const noted = req.system.includes(said);
    if (req.system.includes("TEST, ALONE")) {
      const empty = /empty: (\d+)/.exec(seen);
      if (!empty) return '{"action":"wait","seconds":2}';
      if (me === "Bob" && !misplaced) { misplaced = true; return '{"action":"place_at","block":"red_wool","slot":99}'; }
      const slot = Number(empty[1]);
      return JSON.stringify({ action: "place_at", block: noted ? skill.pattern[slot - 1] : "white_wool", slot });
    }
    if (me === "Cyd" && call % 3 === 0) return "not json at all";
    if (!noted && (seen.includes(said) || req.system.includes("You know the village's rule"))) return JSON.stringify({ action: "note", text: said });
    if (me === "Ana" && noted && !whispered) { whispered = true; return JSON.stringify({ action: "whisper", player: "Bob", text: said }); }
    return '{"action":"wait","seconds":3}';
  });
}

const tmp = (p: string) => mkdtempSync(join(tmpdir(), p));
const events = (dir: string) => readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as RunEvent);
const examples = (dir: string) => readFileSync(join(dir, "dataset.jsonl"), "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l) as Example);
const config = (o: Record<string, unknown>) => GenerationConfig.parse({ name: "g-test", ...o });
const run = () => runInText({ scenario: Scenario.parse(scenario), scenarioSha256: "test", backend: policy(), label: "gen", seed: 0, runsDir: tmp("sim-gen-run-") });

describe("a generation's training set", () => {
  it("rebuilds every prompt exactly and keeps the steps whose action succeeded", async () => {
    const r = await run();
    const out = tmp("sim-gen-");
    const info = await buildDataset(config({ runs: [r.dir] }), (d) => d, out);
    const calls = Object.values(readReplies(r.dir)).flat();
    expect(info.runs[0]).toMatchObject({ calls: calls.length, replayed: calls.length, mismatched: 0 });
    const ev = events(r.dir);
    const ok = ev.filter((e) => e.type === "result" && e.ok === true);
    expect(ev.some((e) => e.type === "result" && e.ok === false)).toBe(true);
    expect(ev.some((e) => e.type === "llm" && e.error)).toBe(true);
    expect(info.examples).toBe(ok.length);

    // Each pair is a recorded call: the prompt hashes to the recorded hash and the reply is the recorded reply.
    const byHash = new Map(calls.map((c) => [c.hash, c.text]));
    const xs = examples(out);
    expect(xs.map((x) => `${x.source.agent}@${x.source.step}`).sort()).toEqual(ok.map((e) => `${e.agent}@${e.step}`).sort());
    for (const x of xs) {
      const [system, ...messages] = x.messages;
      const h = promptHash({ system: system.content, messages: messages as { role: "user" | "assistant"; content: string }[] });
      expect(byHash.get(h)).toBe(x.completion);
      expect(x.completion).not.toBe("not json at all");
    }
    expect(info.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.parse(readFileSync(join(out, "dataset.json"), "utf8"))).toMatchObject({ examples: xs.length, sha256: info.sha256, rule: { steps: "succeeded", agents: "all" } });
  });

  it("with decided, keeps failed actions too; with names, only those agents", async () => {
    const r = await run();
    const decided = await buildDataset(config({ runs: [r.dir], steps: "decided" }), (d) => d, tmp("sim-gen-"));
    expect(decided.examples).toBe(events(r.dir).filter((e) => e.type === "action").length);
    const bob = tmp("sim-gen-");
    await buildDataset(config({ runs: [r.dir], agents: { names: ["Bob"] } }), (d) => d, bob);
    expect(new Set(examples(bob).map((x) => x.source.agent))).toEqual(new Set(["Bob"]));
  });

  it("leaves out calls whose prompt no longer matches the run", async () => {
    const r = await run();
    const file = join(r.dir, "replies.jsonl");
    const recs = readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l) as { agent: string; n: number; hash: string });
    const bob = recs.find((x) => x.agent === "Bob" && x.n === 0)!;
    bob.hash = "0".repeat(16);
    writeFileSync(file, recs.map((x) => JSON.stringify(x)).join("\n") + "\n");
    const out = tmp("sim-gen-");
    const info = await buildDataset(config({ runs: [r.dir], steps: "decided" }), (d) => d, out);
    expect(info.runs[0].mismatched).toBe(1);
    expect(examples(out).some((x) => x.source.agent === "Bob" && x.source.step === 1)).toBe(false);
  });

  it("refuses runs that thought with the Claude subscription", async () => {
    const r = await run();
    const f = join(r.dir, "manifest.json");
    writeFileSync(f, JSON.stringify({ ...JSON.parse(readFileSync(f, "utf8")), backend: "claude-cli:haiku" }));
    await expect(buildDataset(config({ runs: [r.dir] }), (d) => d, tmp("sim-gen-"))).rejects.toThrow(/never training data/);
  });

  it("ranks agents by an outcome, and never takes people", () => {
    const dir = tmp("sim-gen-judge-");
    writeFileSync(join(dir, "judge.json"), JSON.stringify({ teaching: { students: { Ana: { post: { score: 0.5 } }, Bob: { post: { score: 0.9 } }, Cyd: { post: { score: 0.7 } } } } }));
    const by = "judge:teaching.students.{agent}.post.score";
    expect(outcome(dir, by, "Bob")).toBe(0.9);
    expect(outcome(dir, by, "Tomas")).toBeUndefined();
    expect(chooseAgents({ top: 2, by }, dir, ["Tomas", "Ana", "Bob", "Cyd"], [])).toEqual(["Bob", "Cyd"]);
    const human: RunEvent[] = [{ t: 0, type: "join", agent: "Bob", human: true }];
    expect(chooseAgents({ top: 2, by }, dir, ["Ana", "Bob", "Cyd"], human)).toEqual(["Cyd", "Ana"]);
    expect(chooseAgents("all", dir, ["Ana", "Bob"], human)).toEqual(["Ana"]);
    expect(() => config({ runs: ["x"], agents: { top: 1, by: "judge:teaching.mean.post" } })).toThrow();
  });
});

const record: AdapterRecord = { name: "g1", sha256: "ab".repeat(32), base: "Qwen/Qwen3-4B", datasetSha256: "cd".repeat(32), runs: ["r0"], parents: [] };

describe("adapters and lineage", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("names an adapter by its weights, and notices when they change", () => {
    const dir = tmp("sim-gen-adapter-");
    writeFileSync(join(dir, "adapter_config.json"), "{}");
    writeFileSync(join(dir, "adapter_model.safetensors"), "weights");
    const g: Partial<GenerationFile> = { name: "g1", base: "Qwen/Qwen3-4B", adapterSha256: adapterSha256(dir), parents: ["g0"],
      dataset: { sha256: "ef".repeat(32), examples: 3, rule: { name: "g1", runs: ["r1"], steps: "succeeded", agents: "all" }, runs: [{ run: "r1", agents: [], calls: 0, replayed: 0, mismatched: 0, selected: 3 }] } };
    writeFileSync(join(dir, "generation.json"), JSON.stringify(g));
    expect(adapterRecord("g1", dir)).toEqual({ name: "g1", sha256: g.adapterSha256, base: "Qwen/Qwen3-4B", datasetSha256: "ef".repeat(32), runs: ["r1"], parents: ["g0"] });
    writeFileSync(join(dir, "adapter_model.safetensors"), "other weights");
    expect(() => adapterRecord("g1", dir)).toThrow(/changed since it was trained/);
  });

  it("asks the server for the adapter by name", async () => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify({ choices: [{ message: { content: "{}" } }] })));
    vi.stubGlobal("fetch", fetch);
    const b = new OpenAiCompatibleBackend({ baseUrl: "http://x/v1", model: "Qwen/Qwen3-4B-AWQ", adapter: record });
    expect(b.id).toBe("openai:g1");
    await b.complete({ system: "s", messages: [] });
    expect(JSON.parse(String(fetch.mock.calls[0][1].body)).model).toBe("g1");
  });

  it("records each agent's adapter in the manifest", async () => {
    const withAdapter = Object.assign(policy(), { adapter: record });
    const r = await runInText({ scenario: Scenario.parse(scenario), scenarioSha256: "test", backend: policy(), agentBackends: { Bob: withAdapter }, label: "gen", seed: 0, runsDir: tmp("sim-gen-run-") });
    const m = JSON.parse(readFileSync(join(r.dir, "manifest.json"), "utf8")) as { adapters: Record<string, AdapterRecord> };
    expect(m.adapters).toEqual({ Bob: record });
    expect(runAdapters(r.dir)).toEqual(["g1"]);
  });
});
