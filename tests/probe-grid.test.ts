import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cells, defaultParallel, errorLine, inOrder, pool, reachable, runNumbers, table } from "../scripts/probe.js";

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
    writeFileSync(join(dir, "judge.json"), JSON.stringify({ teaching: { mean: { n: 3, pre: 0.2, post: 0.8, exactPost: 0.67, shiftedPost: 0.9 } } }));
    writeFileSync(join(dir, "probes.csv"), [
      "t,agent,kind,probe,trigger,answer,why,error",
      '10,A,probe,belong,at 10 s,4,"I like it, mostly",',
      "11,B,probe,belong,at 10 s,2,lonely,",
      "12,A,probe,moved,after day-1,yes,,",
      "13,B,probe,moved,after day-1,no,,",
      "14,A,press,,,,,",
    ].join("\n"));
    expect(runNumbers(dir)).toMatchObject({ students: 3, post: 0.8, exactPost: 0.67, shiftedPost: 0.9, probes: { belong: 3, moved: 0.5 } });
  });

  it("crosses named variants with the grid", () => {
    const c = cells({ scenario: "s.json", variants: { told: ["teach.condition=told", "teach.teacher=null"], taught: ["teach.condition=dialogue"] }, grid: { "teach.level": [2, 3] } });
    expect(c.map((x) => x.key)).toEqual(["text default told level=2", "text default told level=3", "text default taught level=2", "text default taught level=3"]);
    expect(c[1].set).toEqual(["teach.condition=told", "teach.teacher=null", "teach.level=3"]);
  });

  it("reports a run with no model reply as failed, not as zeros", () => {
    const dir = mkdtempSync(join(tmpdir(), "probe-"));
    writeFileSync(join(dir, "judge.json"), JSON.stringify({ teaching: { mean: { n: 3, pre: 0, post: 0, exactPost: 0 } } }));
    writeFileSync(join(dir, "summary.json"), JSON.stringify({ agents: [{ steps: 450, llmCalls: 0 }, { steps: 450, llmCalls: 0 }] }));
    expect(runNumbers(dir).error).toMatch(/no model call succeeded/);
  });

  it("names a validation error by its message, not its closing bracket", () => {
    expect(errorLine('ZodError: [\n  {\n    "message": "condition told has no teacher"\n  }\n]')).toBe("condition told has no teacher");
    expect(errorLine("Error: boom\n")).toBe("Error: boom");
  });

  it("finds no server where none listens", async () => {
    expect(await reachable("http://127.0.0.1:9")).toBe(false);
  });

  it("prints one row per cell, weighting means by students", () => {
    const [cell] = cells({ scenario: "s.json" });
    const out = table([{ cell, runs: [
      { dir: "a", students: 3, post: 1, exactPost: 1, shiftedPost: 1, probes: { belong: 4 } },
      { dir: "b", students: 1, post: 0, exactPost: 0, shiftedPost: 0.5, probes: { belong: 2 } },
      { dir: "", students: 0, probes: {}, error: "boom" },
    ] }]);
    const [head, row] = out.split("\n");
    expect(head.split(/\s+/)).toEqual(["cell", "runs", "students", "post", "exact", "shifted", "belong"]);
    expect(row.split(/\s{2,}/)).toEqual(["text default", "2/3", "4", "0.75", "0.75", "0.88", "3.00"]);
  });

  it("runs at most n tasks at once and keeps their order, whatever order they finish in", async () => {
    let running = 0, peak = 0;
    const finished: number[] = [];
    const delays = [30, 5, 20, 1, 10];
    const out = await pool(2, delays.map((ms, i) => async () => {
      peak = Math.max(peak, ++running);
      await new Promise((r) => setTimeout(r, ms));
      running--; finished.push(i);
      return i * 10;
    }));
    expect(out).toEqual([0, 10, 20, 30, 40]);
    expect(peak).toBe(2);
    expect(finished).not.toEqual([0, 1, 2, 3, 4]);
    expect(await pool(3, [])).toEqual([]);
  });

  it("prints results in grid order, holding back the ones that finish early", () => {
    const seen: string[] = [];
    const put = inOrder<string>((i, v) => seen.push(`${i}:${v}`));
    put(2, "c"); put(1, "b");
    expect(seen).toEqual([]);
    put(0, "a");
    expect(seen).toEqual(["0:a", "1:b", "2:c"]);
    put(3, "d");
    expect(seen.at(-1)).toBe("3:d");
  });

  it("defaults to 6 runs at once, fewer when RAM is short, never none", () => {
    const gb = 2 ** 30;
    expect(defaultParallel(16 * gb)).toBe(6);
    expect(defaultParallel(1.5 * gb)).toBe(2);
    expect(defaultParallel(0.5 * gb)).toBe(1);
  });
});
