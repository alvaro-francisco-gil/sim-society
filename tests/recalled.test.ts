import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { recalledLines, recalledOf, shareWith } from "../src/analysis/recalled.js";
import { batteryPolicy } from "../src/battery/policy.js";
import type { RunEvent } from "../src/sim/log.js";
import { loadScenario } from "../src/sim/scenario.js";
import { runInText } from "../src/sim/text-run.js";

async function play(...set: string[]) {
  const { scenario } = loadScenario("scenarios/battery.json", ['battery={"test":"streets","notebook":"none","rules":2}', ...set]);
  const run = await runInText({ scenario, scenarioSha256: "x", backend: batteryPolicy({ ...scenario.battery!, seed: 1 }, scenario.agents.map((a) => a.name)), label: "t", seed: 1, runsDir: mkdtempSync(join(tmpdir(), "recalled-")) });
  return readFileSync(join(run.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as RunEvent);
}

describe("what came back", () => {
  it("is logged for each decision when asked for, and changes nothing else", async () => {
    const plain = await play("mind.stream={}"), traced = await play('mind.stream={"trace":true}');
    expect(recalledOf(plain)).toEqual([]);
    expect(recalledLines(plain, [])[0]).toContain("mind.stream.trace");
    const acts = (es: RunEvent[]) => es.filter((e) => e.type === "action").map((e) => e.action);
    expect(acts(traced)).toEqual(acts(plain));
    expect(recalledOf(traced)).toHaveLength(acts(traced).length);
  });

  it("says in which phases a memory was in front of the mind", async () => {
    const all = recalledOf(await play('mind.stream={"trace":true}')), at = (phase: string) => all.filter((r) => r.phase === phase);
    expect(at("visit-1")[0].texts).toEqual([]);
    expect(shareWith(at("last-1"), "mason of")).toBe(1);
    expect(shareWith(at("last-1"), "no such words")).toBe(0);
  });

  it("holds no more than the room for it", async () => {
    const per = async (tokens: number) => Math.max(...recalledOf(await play(`mind.stream={"trace":true,"promptTokens":${tokens}}`)).map((r) => r.texts.join("").length));
    expect(await per(100)).toBeLessThan(400);
    expect(await per(400)).toBeGreaterThan(await per(100));
  });
});
