import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { viewData, viewHtml } from "../src/sim/view.js";

/** A tiny run on disk: two agents, one talks and one whispers, a failed action, beacon contacts. */
function fakeRun(): string {
  const dir = mkdtempSync(join(tmpdir(), "sim-view-"));
  const obs = (t: number, agent: string, x: number) => ({ t, type: "observation", agent, observation: { position: { x, y: 64, z: 0 } } });
  const events = [
    { t: 0, type: "run_start" },
    obs(100, "Ana", 0), obs(100, "Bruno", 4),
    { t: 200, type: "action", agent: "Ana", action: { action: "say", text: "hello </script><b>x</b>" }, thought: "be nice" },
    { t: 210, type: "result", agent: "Ana", ok: true, message: "you said" },
    { t: 300, type: "action", agent: "Bruno", action: { action: "collect", block: "oak_log", count: 2 } },
    { t: 900, type: "result", agent: "Bruno", ok: false, message: "no oak_log within 32 blocks" },
    { t: 950, type: "action", agent: "Bruno", action: { action: "whisper", player: "Ana", text: "psst" } },
    { t: 960, type: "result", agent: "Bruno", ok: true, message: "you whispered" },
    { t: 970, type: "world", beacons: "setup", zones: [{ name: "hall", x1: -5, z1: -5, x2: 5, z2: 5 }] },
    obs(1000, "Ana", 2), obs(1000, "Bruno", 3),
  ];
  writeFileSync(join(dir, "events.jsonl"), events.map((e) => JSON.stringify(e)).join("\n") + "\n");
  writeFileSync(join(dir, "manifest.json"), JSON.stringify({ runId: "r1", scenarioId: "demo", backend: "scripted", scenario: { description: "d", agents: [{ name: "Ana" }, { name: "Bruno" }] } }));
  writeFileSync(join(dir, "judge.json"), JSON.stringify({ judgeVersion: "3", agents: { Ana: { steps: 2 } } }));
  writeFileSync(join(dir, "beacons.csv"), "t_ms,observer,observer_id,observed,observed_id,observed_kind,rssi\n7000,Ana,1,Bruno,2,person,-70\n7000,Bruno,2,Ana,1,person,-71\n7000,Ana,1,room:hall,200,room,-60\n14000,Ana,1,Bruno,2,person,-72\n");
  return dir;
}

describe("the run viewer", () => {
  it("reads tracks, talk, failed actions, zones and beacon contacts from the run's files", () => {
    const d = viewData(fakeRun());
    expect(d.agents).toEqual(["Ana", "Bruno"]);
    expect(d.tracks.Ana.map((p) => p.x)).toEqual([0, 2]);
    expect(d.lines.map((l) => l.kind)).toEqual(["say", "thought", "act", "whisper"]);
    expect(d.lines[2]).toMatchObject({ agent: "Bruno", ok: false });
    expect(d.lines[3]).toMatchObject({ to: "Ana", text: "psst" });
    expect(d.zones[0].name).toBe("hall");
    expect(d.contacts).toEqual([{ a: "Ana", b: "Bruno", n: 3 }]);
    expect(d.scans).toBe(2);
    expect(d.endT).toBe(1000);
  });

  it("carries how the population developed, and ways to group agents", () => {
    const d = viewData(fakeRun());
    expect(d.dev.windowing).toBe("time");
    expect(d.dev.population.messages.reduce((a, b) => a! + b!, 0)).toBe(2);
    expect(d.dev.networks.talk.flat()).toEqual([["Ana", "Bruno", 2]]); // a say with no hearing list reaches everyone, and a whisper
    expect(d.groups).toEqual({});
    expect(viewHtml(d)).toContain('id="devsec"');
  });

  it("writes one page whose data cannot break out of its script", () => {
    const html = viewHtml(viewData(fakeRun()));
    expect(html.startsWith("<!DOCTYPE html>")).toBe(true);
    expect(html).not.toContain("</script><b>");
    expect(html).toContain("\\u003c/script>");
    expect(html.match(/<\/script>/g)).toHaveLength(1);
  });

  it("reads a run longer than a function call takes arguments (a long run of 100 agents)", () => {
    const dir = mkdtempSync(join(tmpdir(), "sim-view-big-"));
    const lines = Array.from({ length: 150_000 }, (_, i) => JSON.stringify({ t: i, type: "observation", agent: `A${i % 100}`, observation: { position: { x: i % 7, y: 64, z: 0 } } }));
    writeFileSync(join(dir, "events.jsonl"), lines.join("\n") + "\n");
    const d = viewData(dir);
    expect(d.endT).toBe(149_999);
    expect(d.agents).toHaveLength(100);
    expect(viewHtml(d)).toContain("lo(pts.map");
  });
});
