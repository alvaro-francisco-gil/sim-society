import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cells, runNumbers, table } from "../scripts/probe.js";

describe("pnpm probe", () => {
  it("expands a grid into one cell per combination, setting and model", () => {
    const c = cells({
      scenario: "s.json", settings: ["text", "minecraft"], set: ["teach.condition=told"],
      models: [{ label: "qwen", backend: "openai" }, { label: "llama", backend: "openai", env: { LLM_MODEL: "x" } }],
      grid: { "teach.level": [1, 3], "teach.countedPad": [true] },
    });
    expect(c).toHaveLength(2 * 2 * 2);
    expect(c[0]).toMatchObject({ key: "text qwen level=1 countedPad=true", set: ["teach.condition=told", "teach.level=1", "teach.countedPad=true"] });
    expect(c.at(-1)!.key).toBe("minecraft llama level=3 countedPad=true");
  });

  it("reads a run's teaching means and probe answers, quoted commas and all", () => {
    const dir = mkdtempSync(join(tmpdir(), "probe-"));
    writeFileSync(join(dir, "judge.json"), JSON.stringify({ teaching: { mean: { n: 3, pre: 0.2, post: 0.8, exactPost: 0.67 } } }));
    writeFileSync(join(dir, "probes.csv"), [
      "t,agent,kind,probe,trigger,answer,why,error",
      '10,A,probe,belong,at 10 s,4,"I like it, mostly",',
      "11,B,probe,belong,at 10 s,2,lonely,",
      "12,A,probe,moved,after day-1,yes,,",
      "13,B,probe,moved,after day-1,no,,",
      "14,A,press,,,,,",
    ].join("\n"));
    expect(runNumbers(dir)).toMatchObject({ students: 3, post: 0.8, exactPost: 0.67, probes: { belong: 3, moved: 0.5 } });
  });

  it("prints one row per cell, weighting means by students", () => {
    const [cell] = cells({ scenario: "s.json" });
    const out = table([{ cell, runs: [
      { dir: "a", students: 3, post: 1, exactPost: 1, probes: { belong: 4 } },
      { dir: "b", students: 1, post: 0, exactPost: 0, probes: { belong: 2 } },
      { dir: "", students: 0, probes: {}, error: "boom" },
    ] }]);
    const [head, row] = out.split("\n");
    expect(head.split(/\s+/)).toEqual(["cell", "runs", "students", "post", "exact", "belong"]);
    expect(row.split(/\s{2,}/)).toEqual(["text default", "2/3", "4", "0.75", "0.75", "3.00"]);
  });
});
