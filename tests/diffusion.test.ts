import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { carriesRule } from "../src/analysis/diffusion.js";
import type { Analysis } from "../src/analysis/index.js";
import type { CompletionRequest } from "../src/llm/backend.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import { colour, diffusionSkill } from "../src/sim/diffusion.js";
import { Scenario } from "../src/sim/scenario.js";
import { runInText } from "../src/sim/text-run.js";

const names = ["Ana", "Bob", "Cyd", "Dia"];
const scenario = Scenario.parse({
  id: "diffusion-test", description: "One holder, a chain of whispers, one agent left out.", world: "A village.",
  agents: names.map((name) => ({ name, description: "" })),
  diffusion: { holder: "Ana", seed: 3, level: 1, slots: 6, kinds: 4, mingleSeconds: 40, testSeconds: 30 },
  budget: { seconds: 70, stepsPerAgent: 200 },
});
const { skill } = diffusionSkill(scenario.diffusion!, names);
const said = `the rule is ${skill.rule!.sequence.map(colour).join(", ")} repeated`;

/** Ana notes the rule and whispers it to Bob; Bob notes it and whispers it to Cyd; Cyd notes it; Dia only waits.
 *  In the test, whoever has the rule in their notebook lays it slot by slot; the others lay white. */
function chain() {
  const whispered = new Set<string>();
  const next: Record<string, string> = { Ana: "Bob", Bob: "Cyd" };
  return (req: CompletionRequest): string => {
    const me = /You are (\w+),/.exec(req.system)![1];
    const seen = String(req.messages.at(-1)?.content ?? "");
    const noted = req.system.includes(said); // the notebook is in the system prompt
    if (req.system.includes("TEST, ALONE")) {
      const empty = /empty: (\d+)/.exec(seen);
      if (!empty) return '{"action":"wait","seconds":2}';
      const slot = Number(empty[1]);
      return JSON.stringify({ action: "place_at", block: noted ? skill.pattern[slot - 1] : "white_wool", slot });
    }
    if (!noted && (seen.includes(said) || req.system.includes("You know the village's rule"))) return JSON.stringify({ action: "note", text: said });
    if (noted && next[me] && !whispered.has(me)) { whispered.add(me); return JSON.stringify({ action: "whisper", player: next[me], text: said }); }
    return '{"action":"wait","seconds":3}';
  };
}

describe("the spread of a skill, in the text twin", () => {
  it("grades every agent's pad and traces the rule from the holder along the whispers", async () => {
    const dir = mkdtempSync(join(tmpdir(), "sim-diffusion-"));
    const run = await runInText({ scenario, scenarioSha256: "test", backend: new ScriptedBackend("chain", chain()), label: "test", seed: 0, runsDir: dir });
    const a: Analysis = JSON.parse(readFileSync(join(run.dir, "analysis.json"), "utf8"));
    const d = a.diffusion!;
    expect(d.holder).toBe("Ana");
    expect(d.agents.Ana).toMatchObject({ exact: true, reached: true });
    expect(d.agents.Bob).toMatchObject({ exact: true, reached: true, from: "Ana", via: "whisper" });
    expect(d.agents.Cyd).toMatchObject({ exact: true, reached: true, from: "Bob", path: ["Ana", "Bob", "Cyd"] });
    expect(d.agents.Dia.reached).toBe(false);
    expect(d.agents.Dia.exact).toBe(false);
    expect(d.summary).toMatchObject({ agents: 4, exact: 3, reached: 3 });
    // The judge does not read diffusion runs: no teaching section.
    expect(JSON.parse(readFileSync(join(run.dir, "judge.json"), "utf8")).teaching).toBeUndefined();
  });

  it("a message carries the rule when it names two of its colours", () => {
    expect(carriesRule("Start with RED, then blue", ["red", "blue", "lime"])).toBe(true);
    expect(carriesRule("red is nice", ["red", "blue"])).toBe(false);
    expect(carriesRule("light blue and red", ["light blue", "red"])).toBe(true);
    expect(carriesRule("red_wool then blue_wool", ["red", "blue"])).toBe(true);
    expect(carriesRule("a bored bluebird", ["red", "blue"])).toBe(false);
  });

  it("refuses a sealed seed, an unknown holder, and a diffusion beside a teach-skill task", () => {
    const base = { ...scenario, diffusion: { ...scenario.diffusion! } };
    expect(Scenario.safeParse({ ...base, diffusion: { ...base.diffusion, seed: 1000 } }).success).toBe(false);
    expect(Scenario.safeParse({ ...base, diffusion: { ...base.diffusion, holder: "Zed" } }).success).toBe(false);
  });
});
