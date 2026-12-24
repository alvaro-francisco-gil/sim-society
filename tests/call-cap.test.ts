import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CallCapReached, CappedBackend } from "../src/llm/call-cap.js";
import type { LlmBackend } from "../src/llm/backend.js";
import { runInText } from "../src/sim/text-run.js";
import { loadScenario } from "../src/sim/scenario.js";

function counting(): LlmBackend & { calls: number } {
  return { id: "fake", calls: 0, async complete() { this.calls++; return { text: '{"thought":"","action":"wait","seconds":5}', latencyMs: 1 }; } };
}
const ask = { system: "", messages: [] };
const file = () => join(mkdtempSync(join(tmpdir(), "cap-")), "sub", "calls.log");

describe("a cap on model calls", () => {
  it("is shared by every backend that counts in the same file, in parallel too", async () => {
    const f = file(), inner = counting();
    const two = [new CappedBackend(inner, 5, f), new CappedBackend(inner, 5, f)];
    const got = await Promise.allSettled(Array.from({ length: 12 }, (_, i) => two[i % 2].complete(ask)));
    expect(got.filter((r) => r.status === "fulfilled")).toHaveLength(5);
    expect(inner.calls).toBe(5);
    expect(readFileSync(f, "utf8").trim().split("\n")).toHaveLength(12);
  });

  it("ends the run in an error, not in agents that stand still", async () => {
    const inner = counting();
    const { scenario, sha256 } = loadScenario("scenarios/teach-skill-v2.json", []);
    const run = runInText({ scenario, scenarioSha256: sha256, backend: new CappedBackend(inner, 7, file()), label: "test", seed: 0, runsDir: mkdtempSync(join(tmpdir(), "cap-runs-")) });
    await expect(run).rejects.toBeInstanceOf(CallCapReached);
    expect(inner.calls).toBe(7);
  });
});
