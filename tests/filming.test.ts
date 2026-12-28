import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import protocol from "minecraft-protocol";
import { describe, expect, it } from "vitest";
import { type Moment, type Subject, aim, shows, stand } from "../src/filming/camera.js";
import { score, worsened } from "../src/filming/check.js";
import { graph, longestTear, retime } from "../src/filming/edit.js";
import { VERSION } from "../src/filming/packets.js";
import { Reel } from "../src/filming/reel.js";
import { type Beat, beatsOf, pick, scenes, shots } from "../src/filming/shots.js";
import { subtitles } from "../src/filming/subtitles.js";
import { type Frame, TAPE_FILE, decode, encode, readTape } from "../src/filming/tape.js";
import type { RunEvent } from "../src/sim/log.js";
import { Scenario } from "../src/sim/scenario.js";

const does = (t: number, agent: string, step: number, action: object) => ({ t, type: "action", agent, step, action });
const ends = (t: number, agent: string, step: number, ok = true) => ({ t, type: "result", agent, step, ok });
const serializer = (protocol as any).createSerializer({ state: "play", isServer: true, version: VERSION });
const packet = (t: number, name: string, params: object): Frame => decode(encode(t, "play", serializer.createPacketBuffer({ name, params })))[0];
const id = "00000000-0000-3000-8000-00000000000a";

describe("a tape", () => {
  const frames = [
    packet(0, "player_info", { action: { add_player: true }, data: [{ uuid: id, player: { name: "Ana", properties: [] } }] }),
    packet(10, "spawn_entity", { entityId: 7, objectUUID: id, type: 128, x: 1, y: 65, z: 2, pitch: 0, yaw: 0, headPitch: 64, objectData: 0, velocity: { x: 0, y: 0, z: 0 } }),
    packet(100, "rel_entity_move", { entityId: 7, dX: 4096, dY: 0, dZ: -2048, onGround: true }),
    packet(200, "entity_teleport", { entityId: 7, x: 9, y: 70, z: 9, yaw: 0, pitch: 0, onGround: true }),
  ];
  it("gives back every packet with its name and time, and all but the last of one cut short", () => {
    const bytes = Buffer.concat(frames.map((f) => encode(f.t, f.phase, f.bytes)));
    expect(decode(bytes).map((f) => [f.t, f.name])).toEqual([[0, "player_info"], [10, "spawn_entity"], [100, "rel_entity_move"], [200, "entity_teleport"]]);
    expect(decode(bytes.subarray(0, -3))).toHaveLength(3);
  });
  it("is read from a run's folder, and a run without one says how to record", () => {
    const dir = mkdtempSync(join(tmpdir(), "tape-"));
    expect(() => readTape(dir)).toThrow(/record=true/);
    writeFileSync(join(dir, TAPE_FILE), gzipSync(encode(5, "play", frames[0].bytes)));
    expect(readTape(dir)).toHaveLength(1);
  });
  it("knows where someone was at any moment", () => {
    const r = new Reel(frames);
    expect(r.names).toEqual(["Ana"]);
    expect(r.at("Ana", 5)).toBeUndefined();
    expect(r.at("Ana", 50)).toMatchObject({ eye: { x: 1, z: 2 }, yaw: 90 });
    expect(r.at("Ana", 150)!.eye).toMatchObject({ x: 2, z: 1.5 });
    expect(r.at("Ana", 999)!.eye).toMatchObject({ x: 9, z: 9 });
  });
});

describe("what is worth filming", () => {
  const spots: Record<string, number> = { Ana: 0, Bruno: 3, Carla: 40 };
  const reel = { names: Object.keys(spots), at: (n: string): Subject => ({ name: n, eye: { x: spots[n], y: 66, z: 0 }, yaw: 0 }) };
  const beat = (from: number, agent: string, text: string): Beat => ({ from, until: from + 2000, agent, text });
  it("is what was said, handed over and laid, not what was refused", () => {
    const log = [does(0, "Ana", 1, { action: "say", text: "x".repeat(45) }), ends(10, "Ana", 1), does(5000, "Ana", 2, { action: "say", text: "no" }), ends(5001, "Ana", 2, false),
      does(6000, "Ana", 3, { action: "give", player: "Bruno", item: "bread", count: 1 }), ends(9000, "Ana", 3), does(12_000, "Ana", 4, { action: "place_at", block: "red_wool", slot: 2 }), ends(14_000, "Ana", 4)] as unknown as RunEvent[];
    expect(beatsOf(log, 15)).toEqual([{ from: 0, until: 3000, agent: "Ana", text: "x".repeat(45) }, { from: 6500, until: 10250, agent: "Ana", to: "Bruno", does: "gives Bruno bread" }, { from: 12_000, until: 14_600, agent: "Ana", does: "lays red wool in slot 2" }]);
  });
  it("is one conversation among those near each other, another for whoever is far or much later", () => {
    const s = scenes([beat(0, "Ana", "a"), beat(100, "Carla", "c"), beat(3000, "Bruno", "b"), beat(60_000, "Ana", "d")], reel);
    expect(s.map((x) => x.map((b) => b.text))).toEqual([["a", "b"], ["c"], ["d"]]);
  });
  it("prefers an exchange to one person repeating themselves, within the length asked for", () => {
    const talk = [beat(0, "Ana", "bread?"), beat(3000, "Bruno", "for a joke")], same = [0, 1, 2].map((i) => beat(20_000 + i * 3000, "Carla", "hello"));
    expect(pick([same, talk], 8000)).toEqual([talk]);
  });
  it("is one shot a turn, with whom they speak to; two at once share it and no moment is shown twice", () => {
    const s = shots([beat(0, "Ana", "a"), beat(500, "Bruno", "b"), beat(4000, "Ana", "c")], reel);
    expect(s.map((x) => [x.from, x.until, x.people])).toEqual([[-700, 3300, ["Ana", "Bruno"]], [3300, 6600, ["Ana", "Bruno"]]]);
  });
});

describe("a still camera", () => {
  const wall = { solid: (_x: number, _y: number, z: number) => z === 2, filled: (_x: number, _y: number, z: number) => z === 2 };
  const ana: Subject = { name: "Ana", eye: { x: 0.5, y: 66.6, z: 0.5 }, yaw: -90 }, bruno: Subject = { name: "Bruno", eye: { x: 3.5, y: 66.6, z: 0.5 }, yaw: 90 };
  const moments: Moment[] = [{ subjects: [ana, bruno], others: [] }];
  it("stands where both are whole and apart, on their side of the wall", () => {
    const s = stand(wall, moments)!;
    expect(s.shown).toBe(1);
    expect(s.from.z).toBeLessThan(2);
    expect(Math.abs(aim(s.from, ana.eye).yaw - aim(s.from, bruno.eye).yaw)).toBeGreaterThan(15);
  });
  it("counts someone who walks out of its picture as hidden, however good the start", () => {
    const s = stand(wall, moments)!;
    expect(shows(wall, s, { ...ana, eye: { x: 60, y: 66.6, z: 0.5 } })).toBe(0);
  });
  it("looks from elsewhere after a cut", () => {
    const a = stand(wall, moments)!, b = stand(wall, moments, a)!;
    expect(Math.hypot(a.from.x - b.from.x, a.from.z - b.from.z)).toBeGreaterThan(1);
  });
});

describe("the film", () => {
  const parts = [{ from: 1000, until: 3000 }, { from: 9000, until: 10_000 }];
  it("holds the shots alone, with words where they are said in it", () => {
    expect(retime(parts, [{ from: 9500, until: 10_000, agent: "Ana", text: "hi" }])).toEqual([{ from: 2500, until: 3000, agent: "Ana", text: "hi" }]);
    expect(graph(parts)).toContain("trim=9.000:10.000");
    expect(subtitles([{ from: 2500, until: 3000, agent: "Ana", to: "Bruno", text: "hi {x}" }], "L")).toContain("0:00:02.50,0:00:03.00,Said,,0,0,0,,{\\b1}Ana to Bruno:{\\b0} hi x");
    expect(subtitles([{ from: 0, until: 500, agent: "Ana", does: "gives Bruno oak log" }], "L")).toContain("{\\i1}Ana gives Bruno oak log{\\i0}");
  });
  it("measures how long the picture waits for a whole frame, in what is kept of it", () => {
    const at = (t: number, black: number) => `frame:1 pts:1 pts_time:${t}\nlavfi.blackframe.pblack=${black}\n`;
    expect(longestTear([at(0.5, 90), at(1, 2), at(1.1, 40), at(1.2, 16), at(1.5, 5), at(2, 20), at(2.1, 0)].join(""), parts)).toBeCloseTo(400);
  });
  it("leaves out words nobody was near enough to hear", () => {
    const log = [does(0, "Ana", 1, { action: "say", text: "hello?" }), { ...ends(10, "Ana", 1), heard: [] }] as unknown as RunEvent[];
    expect(beatsOf(log, 15)).toEqual([]);
  });
});

describe("the record setting", () => {
  it("is off unless a scenario asks", () => {
    const base = { id: "x", description: "", world: "", agents: [{ name: "Ana", description: "" }], budget: { seconds: 10, stepsPerAgent: 1 } };
    expect(Scenario.parse(base).record).toBe(false);
    expect(Scenario.parse({ ...base, record: true }).record).toBe(true);
  });
});

describe("getting better at filming", () => {
  it("weighs a shot's view by its length, and tells a poorer film from a better one", () => {
    const was = score([{ from: 0, until: 3000, shown: 1 }, { from: 3000, until: 4000, shown: 0.6 }], 1);
    expect(was).toEqual({ seconds: 4, shots: 2, view: 90, leftOut: 1 });
    expect(worsened({ ...was, view: 80 }, was)).toBe("view 90 to 80 %");
    expect(worsened({ ...was, leftOut: 2 }, was)).toMatch(/left out/);
    expect(worsened({ ...was, view: 95, leftOut: 0 }, was)).toBeUndefined();
  });
  it("has code behind every lesson: what `Held by` names is still there", () => {
    const text = readFileSync("docs/filming-lessons.md", "utf8"), rows = text.slice(text.indexOf("## Lessons"), text.indexOf("## Not settled")).split("\n").filter((l) => l.startsWith("| ")).slice(1);
    const files = Object.fromEntries(["src/filming", "src/world/minecraft"].flatMap((d) => readdirSync(d).filter((f) => f.endsWith(".ts")).map((f) => [f, `${d}/${f}`])));
    expect(rows.length).toBeGreaterThan(10);
    for (const row of rows) {
      const [, name, file] = /`(\w+)` in `([\w.]+)` \|$/.exec(row) ?? [];
      expect(files[file], row).toBeDefined();
      expect(readFileSync(files[file], "utf8"), row).toMatch(new RegExp(`\\b${name}\\b`));
    }
  });
});
