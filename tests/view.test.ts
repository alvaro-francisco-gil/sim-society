import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cameras, viewData, viewHtml } from "../src/sim/view.js";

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

  it("shows what each agent keeps: its life, its insights and its skills with their verdicts", () => {
    const dir = mkdtempSync(join(tmpdir(), "sim-view-mind-"));
    const place = (slot: number, block: string) => ({ action: "place_at", slot, block });
    const brought = { name: "fell-two", description: "fell two logs", steps: [{ action: "collect", block: "oak_log", count: 2 }], evidence: ["ok"], saved: 1, uses: 3, successes: 2 };
    const events = [
      { t: 0, type: "run_start" },
      { t: 0, type: "life", kind: "start", agent: "Ana", life: "v/Ana", age: 2, startSha: "abcdef0123", brings: { notes: 3, memories: 40, insights: 2, skills: [brought] } },
      { t: 0, type: "life", kind: "start", agent: "Bruno", life: "v/Bruno", age: 0, startSha: null, brings: { notes: 0, memories: 0, insights: 0, skills: [] } },
      { t: 100, type: "memory", agent: "Ana", part: "stream", kind: "reflection", latencyMs: 5, stored: ["I realised: Bruno knows the pattern"] },
      { t: 150, type: "memory", agent: "Bruno", part: "stream", kind: "reflection", latencyMs: 5, error: "no JSON", replies: ["hmm"] },
      { t: 200, type: "skill", agent: "Ana", kind: "save", pending: true, name: "first-two", description: "lay slots 1 and 2", steps: [place(0, "red_wool"), place(1, "blue_wool")] },
      { t: 210, type: "skill", agent: "Bruno", kind: "save", pending: true, name: "guess", description: "", steps: [place(0, "white_wool")] },
      { t: 300, type: "skill", agent: "Ana", kind: "verified", name: "first-two", why: "the post backs it up", grade: { test: "post", slots: [1, 2], right: 2, padRight: 5, padSlots: 9 } },
      { t: 300, type: "skill", agent: "Bruno", kind: "refused", name: "guess", why: "the post does not back it up: 0 of the 1 slots it laid are right", grade: { test: "post", slots: [1], right: 0, padRight: 1, padSlots: 9 } },
      { t: 400, type: "action", agent: "Ana", action: { action: "use_skill", name: "fell-two" } },
      { t: 410, type: "action", agent: "Ana", action: brought.steps[0], skill: "fell-two", skillStep: 1 },
      { t: 420, type: "result", agent: "Ana", ok: true, message: "collected 2 oak_log", skill: "fell-two", skillStep: 1 },
      { t: 430, type: "skill", agent: "Ana", kind: "use", name: "fell-two", ok: true, message: "you did fell-two" },
      { t: 500, type: "life", kind: "end", agent: "Ana", life: "v/Ana", end: "ffff0000aa", saved: true },
      { t: 500, type: "life", kind: "end", agent: "Bruno", life: "v/Bruno", end: "eeee0000aa", saved: false, why: "another run moved the life meanwhile" },
    ];
    writeFileSync(join(dir, "events.jsonl"), events.map((e) => JSON.stringify(e)).join("\n") + "\n");
    writeFileSync(join(dir, "manifest.json"), JSON.stringify({ runId: "r2", scenarioId: "demo", backend: "scripted", scenario: { agents: [{ name: "Ana" }, { name: "Bruno" }, { name: "Cleo" }] },
      lives: { id: "v", start: "head", saves: true, agents: { Ana: { life: "v/Ana", age: 2, startSha: "abcdef0123" }, Bruno: { life: "v/Bruno", age: 0, startSha: null } } } }));
    const d = viewData(dir);
    expect(d.lives).toEqual({ id: "v", start: "head", saves: true });
    expect(Object.keys(d.minds)).toEqual(["Ana", "Bruno"]);
    const ana = d.minds.Ana;
    expect(ana.life).toMatchObject({ life: "v/Ana", age: 2, saved: true, end: "ffff0000aa", brings: { notes: 3, memories: 40, insights: 2 } });
    expect(ana.insights).toEqual([{ t: 100, text: "Bruno knows the pattern" }]);
    expect(ana.skills.map((k) => [k.name, k.status, k.uses, k.successes, k.t])).toEqual([["fell-two", "saved", 4, 3, undefined], ["first-two", "kept", 0, 0, 200]]);
    expect(ana.skills[1]).toMatchObject({ steps: ['place_at (slot 0, block "red_wool")', 'place_at (slot 1, block "blue_wool")'], grade: { right: 2 } });
    expect(d.minds.Bruno).toMatchObject({ reflections: 1, failedReflections: 1, insights: [], life: { saved: false, why: "another run moved the life meanwhile" } });
    expect(d.minds.Bruno.skills[0]).toMatchObject({ name: "guess", status: "refused" });
    const kinds = d.lines.map((l) => [l.t, l.kind, l.ok]);
    expect(kinds.filter(([, k]) => k !== "act")).toEqual([[0, "life", true], [0, "life", true], [100, "memory", true], [150, "memory", false], [200, "skill", true], [210, "skill", true],
      [300, "skill", true], [300, "skill", false], [430, "skill", true], [500, "life", true], [500, "life", true]]);
    expect(d.lines.find((l) => l.kind === "act")!.text).toBe('collect (block "oak_log", count 2) → collected 2 oak_log (skill fell-two, step 1)');
    expect(d.lines[0].text).toBe("v/Ana, run 3: brings 1 skill, 40 memories (2 insights), 3 notes");
    expect(d.lines.find((l) => l.t === 300 && l.agent === "Ana")!.text).toBe("skill first-two kept: the post backs it up (slots 1, 2; the post pad 5/9)");
    const html = viewHtml(d);
    expect(html).toContain('id="mindsec"');
    expect(html).toContain('["memory","insights"]');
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
    const lines = Array.from({ length: 150_000 }, (_, i) => JSON.stringify(Math.floor(i / 100) % 50 === 0
      ? { t: i, type: "memory", agent: `A${i % 100}`, part: "stream", kind: "reflection", stored: [`I realised: ${i}`] }
      : { t: i, type: "observation", agent: `A${i % 100}`, observation: { position: { x: i % 7, y: 64, z: 0 } } }));
    writeFileSync(join(dir, "events.jsonl"), lines.join("\n") + "\n");
    const d = viewData(dir);
    expect(d.endT).toBe(149_999);
    expect(d.agents).toHaveLength(100);
    expect(d.cameras).toHaveLength(1);
    expect(Object.keys(d.minds)).toHaveLength(100);
    expect(d.minds.A7.insights).toHaveLength(30);
    expect(viewHtml(d)).toContain('id="focus"');
  });

  it("frames the map on where the agents are: a village and a far line of test pads are two frames", () => {
    const track = (i: number) => [{ t: 0, x: (i % 10) * 8 - 36, z: Math.floor(i / 10) * 8 - 36 }, { t: 60_000, x: 14, z: 42 + 20 * i }];
    const tracks = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`A${i}`, track(i)]));
    const cams = cameras(tracks, 90_000);
    expect(cams).toHaveLength(2);
    expect(cams[0]).toMatchObject({ from: 0 });
    expect(cams[0].to).toBeGreaterThan(59_000);
    expect(cams[0].to).toBeLessThanOrEqual(60_500);
    expect(cams[0].z2).toBeLessThan(60); // the village, not stretched to the pads
    expect(cams[1].z2).toBeGreaterThan(1_900);
  });

  it("leaves a few wanderers out of a crowd's frame, pads a lone pair, and widens to a zone it touches", () => {
    const tracks: Record<string, { t: number; x: number; z: number }[]> = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`A${i}`, [{ t: 0, x: i % 5, z: Math.floor(i / 5) }]]));
    tracks.Far = [{ t: 0, x: 900, z: 900 }];
    const [c] = cameras(tracks, 1_000);
    expect(c.x2).toBeLessThan(50);
    const [pair] = cameras({ A: [{ t: 0, x: 0, z: 0 }], B: [{ t: 0, x: 1, z: 0 }] }, 1_000);
    expect(pair.x2 - pair.x1).toBeGreaterThanOrEqual(16);
    const [zoned] = cameras({ A: [{ t: 0, x: 0, z: 0 }] }, 1_000, [{ x1: -2, z1: -2, x2: 30, z2: 2 }]);
    expect(zoned.x2).toBeGreaterThan(31);
    expect(cameras({}, 0)).toEqual([{ from: 0, to: 0, x1: -10, z1: -10, x2: 10, z2: 10 }]);
  });
});
