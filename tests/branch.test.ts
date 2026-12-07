import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Analysis } from "../src/analysis/index.js";
import type { CompletionRequest } from "../src/llm/backend.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import { NO_CHANGE, applySet, checkSet, firstMessageAt, readReplies } from "../src/sim/branch.js";
import { runBranches } from "../src/sim/branch-run.js";
import { compareRuns, readTraces } from "../src/sim/compare.js";
import { colour, diffusionSkill } from "../src/sim/diffusion.js";
import type { RunEvent } from "../src/sim/log.js";
import { Scenario } from "../src/sim/scenario.js";
import { runInText } from "../src/sim/text-run.js";

const names = ["Ana", "Bob", "Cyd", "Dia"];
const scenario = Scenario.parse({
  id: "branch-test", description: "One holder, a chain of whispers, one agent left out.", world: "A village.",
  agents: names.map((name) => ({ name, description: "" })),
  diffusion: { holder: "Ana", seed: 3, level: 1, slots: 6, kinds: 4, mingleSeconds: 40, testSeconds: 30 },
  budget: { seconds: 70, stepsPerAgent: 200 },
});
const { skill } = diffusionSkill(scenario.diffusion!, names);
const said = `the rule is ${skill.rule!.sequence.map(colour).join(", ")} repeated`;

/** As tests/diffusion.test.ts: Ana notes the rule and whispers it to Bob, Bob to Cyd; Dia waits. A
 *  policy with state (who has whispered), so a branch must replay it call by call. */
function chain() {
  const whispered = new Set<string>();
  const next: Record<string, string> = { Ana: "Bob", Bob: "Cyd" };
  return new ScriptedBackend("chain", (req: CompletionRequest): string => {
    const me = /You are (\w+),/.exec(req.system)![1];
    const seen = String(req.messages.at(-1)?.content ?? "");
    const noted = req.system.includes(said);
    if (req.system.includes("TEST, ALONE")) {
      const empty = /empty: (\d+)/.exec(seen);
      if (!empty) return '{"action":"wait","seconds":2}';
      const slot = Number(empty[1]);
      return JSON.stringify({ action: "place_at", block: noted ? skill.pattern[slot - 1] : "white_wool", slot });
    }
    if (!noted && (seen.includes(said) || req.system.includes("You know the village's rule"))) return JSON.stringify({ action: "note", text: said });
    if (noted && next[me] && !whispered.has(me)) { whispered.add(me); return JSON.stringify({ action: "whisper", player: next[me], text: said }); }
    return '{"action":"wait","seconds":3}';
  });
}

const events = (dir: string) => readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as RunEvent);
const analysis = (dir: string) => (JSON.parse(readFileSync(join(dir, "analysis.json"), "utf8")) as Analysis).diffusion!;
/** What agents perceived and did, in order: the run as its agents lived it. */
const lived = (dir: string) => events(dir).filter((e) => ["observation", "action", "result"].includes(e.type)).map(({ t, ...e }) => ({ t, ...e }));

async function parentRun(checkpointAtMs?: number) {
  return runInText({ scenario: Scenario.parse(scenario), scenarioSha256: "test", backend: chain(), label: "parent", seed: 0, runsDir: mkdtempSync(join(tmpdir(), "sim-branch-")), checkpointAtMs });
}

describe("counterfactual branches of a text run", () => {
  it("records every reply with its prompt's hash", async () => {
    const p = await parentRun();
    const r = readReplies(p.dir);
    expect(Object.keys(r).sort()).toEqual(names);
    expect(r.Ana[0]).toMatchObject({ agent: "Ana", n: 0, t: 0 });
    expect(r.Ana[0].hash).toMatch(/^[0-9a-f]{16}$/);
    expect(r.Ana.every((x, i) => x.n === i)).toBe(true);
  });

  it("a checkpoint is plain data: written, read back and hashed, it is the same", async () => {
    const p = await parentRun(10_000);
    const cp = JSON.parse(readFileSync(join(p.dir, "checkpoint.json"), "utf8"));
    expect(cp.atMs).toBe(10_000);
    expect(cp.world.t).toBe(10_000);
    const { atMs, sha256, ...state } = cp;
    expect(createHash("sha256").update(JSON.stringify(state)).digest("hex")).toBe(sha256);
    expect(sha256).toBe(p.checkpointSha256);
    expect(JSON.parse(JSON.stringify(state))).toEqual(state);
    // What the state holds: every agent's mind, notebook and tally, and the plane.
    expect(state.agents.map((a: { name: string }) => a.name)).toEqual(names);
    expect(state.agents[0].notebook.notes).toEqual([said]);
    expect(state.world.bodies).toHaveLength(4);
    void atMs;
  });

  it("a branch with no change reaches the parent's checkpoint and then lives the parent's run again", async () => {
    const p = await parentRun(10_000);
    const [b] = await runBranches({ parentDir: p.dir, atSeconds: 10, change: NO_CHANGE, backend: chain(), runsDir: mkdtempSync(join(tmpdir(), "sim-branch-")) });
    expect(b.arm).toBe("control");
    expect(b.divergences).toEqual([]);
    expect(b.checkpointSha256).toBe(p.checkpointSha256);
    expect(lived(b.dir)).toEqual(lived(p.dir));
    for (const d of compareRuns(readTraces(p.dir), readTraces(b.dir))) expect(d).toMatchObject({ firstDifferentStep: undefined, sameFinalInventory: true, maxPositionGap: 0 });
    expect(analysis(b.dir)).toEqual(analysis(p.dir));
    const m = JSON.parse(readFileSync(join(b.dir, "manifest.json"), "utf8"));
    expect(m.branch).toMatchObject({ parent: p.runId, atSeconds: 10, change: NO_CHANGE, salt: 0 });
  });

  it("removing the holder just before she speaks: the rule never leaves her, and she takes no test", async () => {
    const p = await parentRun();
    const at = firstMessageAt(events(p.dir), "Ana")!;
    expect(at).toBe(2); // she notes the rule (2 s), then whispers
    const results = await runBranches({ parentDir: p.dir, atSeconds: at, change: { remove: ["Ana"], say: [], set: [] }, backend: chain(), runsDir: mkdtempSync(join(tmpdir(), "sim-branch-")) });
    expect(results.map((r) => r.arm)).toEqual(["change", "control"]);
    const [change, control] = results;
    expect(change.checkpointSha256).toBe(control.checkpointSha256);
    expect(change.divergences).toEqual([]);
    const d = analysis(change.dir);
    expect(Object.keys(d.agents)).toEqual(["Bob", "Cyd", "Dia"]);
    expect(d.summary).toMatchObject({ agents: 3, reached: 0, exact: 0 });
    expect(analysis(control.dir).summary).toMatchObject({ agents: 4, reached: 3, exact: 3 });
    // Ana stopped at T; the others agree with the parent until the news would have come.
    const ana = readTraces(change.dir).Ana.steps.filter((s) => s.action !== "-");
    expect(ana.map((s) => JSON.parse(s.action).action)).toEqual(["note"]);
    expect(events(change.dir).some((e) => e.type === "world" && e.branch === "change")).toBe(true);
  });

  it("a replay that stops matching its parent says where", async () => {
    const p = await parentRun();
    const other = new ScriptedBackend("chain", () => '{"action":"wait","seconds":1}');
    const [b] = await runBranches({ parentDir: p.dir, atSeconds: 20, change: NO_CHANGE, backend: other, runsDir: mkdtempSync(join(tmpdir(), "sim-branch-")) });
    expect(b.divergences!.length).toBeGreaterThan(0);
    expect(b.divergences![0]).toMatchObject({ n: 0, t: 0, why: "the scripted policy replied otherwise than in the parent" });
  });

  it("repeats pair the change with a control on the same salt", async () => {
    const p = await parentRun();
    const results = await runBranches({ parentDir: p.dir, atSeconds: 5, change: { remove: [], say: ["World: the pads are closed today."], set: [] }, repeat: 2, backend: chain(), runsDir: mkdtempSync(join(tmpdir(), "sim-branch-")) });
    expect(results.map((r) => `${r.arm}${r.salt}`)).toEqual(["change1", "control1", "change2", "control2"]);
    const heard = events(results[0].dir).filter((e) => e.type === "observation" && JSON.stringify(e.observation).includes("the pads are closed"));
    expect(heard.length).toBe(4);
  });

  it("changes only what the run reads after T", () => {
    expect(() => checkSet("hearing.sayRadius=5")).not.toThrow();
    expect(() => checkSet("budget.stepsPerAgent=10")).not.toThrow();
    expect(() => checkSet("diffusion.testSeconds=5")).toThrow(/only what the run reads after T/);
    const s = Scenario.parse(scenario);
    applySet(s, 'hearing={"sayRadius":4}');
    expect(s.hearing).toEqual({ sayRadius: 4 });
  });

  it("with a window, calls run in parallel yet a run is lived the same whatever order the replies come back in", async () => {
    const windowed = { ...scenario, twin: { windowMs: 450 } };
    /** The chain policy, answering after a random wall-clock delay: replies return out of order. */
    const jittered = (seed: number) => {
      const inner = chain();
      let x = seed;
      return { id: inner.id, complete: async (req: CompletionRequest) => {
        x = (x * 1103515245 + 12345) % 2 ** 31;
        await new Promise((r) => setTimeout(r, x % 7));
        return inner.complete(req);
      } };
    };
    const run = (seed: number) => runInText({ scenario: Scenario.parse(windowed), scenarioSha256: "test", backend: jittered(seed), label: `w${seed}`, seed: 0, runsDir: mkdtempSync(join(tmpdir(), "sim-branch-")) });
    const [a, b] = [await run(1), await run(2)];
    expect(lived(b.dir)).toEqual(lived(a.dir));
    expect(analysis(a.dir).summary).toMatchObject({ agents: 4, reached: 3, exact: 3 });
    const [c] = await runBranches({ parentDir: a.dir, atSeconds: 10, change: NO_CHANGE, backend: jittered(3), runsDir: mkdtempSync(join(tmpdir(), "sim-branch-")) });
    expect(c.divergences).toEqual([]);
    expect(lived(c.dir)).toEqual(lived(a.dir));
  });
});
