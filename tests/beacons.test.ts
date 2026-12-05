import { describe, expect, it } from "vitest";
import { parseDecision } from "../src/agent/actions.js";
import {
  BEACON_DEFAULTS, Tag, TalkLedger, gaussian, loggerText, meanRssi, roomTags, scan, solidBlocksOnLine, toCsv, zoneOf,
} from "../src/world/beacons.js";

const quiet = { ...BEACON_DEFAULTS, noiseDb: 0 };
const person = (id: number, name: string, x: number, z = 0): Tag => ({ id, name, kind: "person", pos: { x, y: 65, z } });
const open = () => 0;

describe("digital beacons", () => {
  it("lose signal with distance: person contacts reach a few blocks, room contacts much further", () => {
    expect(meanRssi(quiet, 1, 0)).toBe(-60);
    const reach = (threshold: number) => { let d = 1; while (meanRssi(quiet, d, 0) >= threshold) d += 0.1; return d; };
    expect(reach(quiet.personThresholdDbm)).toBeGreaterThan(3);
    expect(reach(quiet.personThresholdDbm)).toBeLessThan(6);
    expect(reach(quiet.roomThresholdDbm)).toBeGreaterThan(15);
  });

  it("record both directions above the threshold, and nothing for someone far away", () => {
    const tags = [person(1, "Ana", 0), person(2, "Bruno", 2), person(3, "Carla", 40)];
    const { contacts } = scan(quiet, 7000, tags, open, () => 0);
    const pairs = contacts.map((c) => `${c.observer}>${c.observed}`).sort();
    expect(pairs).toEqual(["Ana>Bruno", "Bruno>Ana"]);
    expect(contacts[0]).toMatchObject({ t: 7000, kind: "person" });
    expect(contacts[0].rssi).toBeLessThan(-60);
  });

  it("are blocked by walls, as the radio passes walls poorly", () => {
    const tags = [person(1, "Ana", 0), person(2, "Bruno", 3)];
    expect(scan(quiet, 0, tags, open, () => 0).contacts).toHaveLength(2);
    expect(scan(quiet, 0, tags, () => 1, () => 0).contacts).toHaveLength(0);
  });

  it("let people hear room tags, but rooms do not listen", () => {
    const zones = [{ name: "hall", x1: -5, z1: -5, x2: 5, z2: 5 }];
    const rooms = roomTags(zones, () => 64);
    expect(rooms[0]).toMatchObject({ kind: "room", name: "room:hall", pos: { x: 0.5, y: 66, z: 0.5 } });
    const { contacts } = scan(quiet, 0, [person(1, "Ana", 10), ...rooms], open, () => 0, zones);
    expect(contacts.map((c) => `${c.observer}>${c.observed}`)).toEqual(["Ana>room:hall"]);
  });

  it("write the ground truth for every pair: distance, rooms, walls, talk", () => {
    const zones = [{ name: "hall", x1: -5, z1: -5, x2: 5, z2: 5 }];
    const { truth } = scan(quiet, 0, [person(1, "Ana", 0), person(2, "Bruno", 3), person(3, "Carla", 30)], () => 2, () => 0, zones, (a, b) => a === "Ana" && b === "Bruno");
    expect(truth).toHaveLength(3);
    expect(truth[0]).toMatchObject({ a: "Ana", b: "Bruno", distance: 3, sameZone: true, blocksBetween: 2, talked: true, zoneA: "hall" });
    expect(truth[2]).toMatchObject({ a: "Bruno", b: "Carla", sameZone: false, talked: false });
    expect(zoneOf(zones, { x: 30, y: 0, z: 0 })).toBeUndefined();
  });

  it("add seeded noise: the same seed gives the same readings", () => {
    const tags = [person(1, "Ana", 0), person(2, "Bruno", 2)];
    const a = scan(BEACON_DEFAULTS, 0, tags, open, gaussian(5)).contacts.map((c) => c.rssi);
    const b = scan(BEACON_DEFAULTS, 0, tags, open, gaussian(5)).contacts.map((c) => c.rssi);
    expect(a).toEqual(b);
    const g = gaussian(1), xs = Array.from({ length: 4000 }, g);
    const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
    expect(Math.abs(mean)).toBeLessThan(0.1);
  });

  it("count the solid blocks a line crosses, not the end points", () => {
    const wall = (x: number) => x === 5;
    expect(solidBlocksOnLine({ x: 0.5, y: 65.5, z: 0.5 }, { x: 9.5, y: 65.5, z: 0.5 }, (x) => wall(x))).toBe(1);
    expect(solidBlocksOnLine({ x: 0.5, y: 65.5, z: 0.5 }, { x: 4.5, y: 65.5, z: 0.5 }, (x) => wall(x))).toBe(0);
    expect(solidBlocksOnLine({ x: 0.5, y: 65.5, z: 0.5 }, { x: 0.5, y: 65.5, z: 0.5 }, () => true)).toBe(0);
  });

  it("count talk: whispers between the two, public talk only when near", () => {
    const talk = new TalkLedger(BEACON_DEFAULTS);
    const at = (x: number) => ({ x, y: 65, z: 0 });
    talk.spoke(1000, "Ana", "Bruno");
    talk.spoke(1000, "Carla", undefined, at(0));
    const pos = (n: string) => ({ Ana: at(0), Bruno: at(3), Carla: at(0), Dario: at(50) } as Record<string, { x: number; y: number; z: number }>)[n];
    expect(talk.talked(5000, "Bruno", "Ana", pos)).toBe(true);
    expect(talk.talked(5000, "Carla", "Ana", pos)).toBe(true);
    expect(talk.talked(5000, "Carla", "Dario", pos)).toBe(false);
    expect(talk.talked(30_000, "Ana", "Bruno", pos)).toBe(false); // outside the window
  });

  it("export the logger's text format: one readout per person tag", () => {
    const tags = [person(1, "Ana", 0), person(2, "Bruno", 2)];
    const { contacts } = scan(quiet, 7000, tags, open, () => 0);
    const text = loggerText(new Date(2026, 0, 2, 10, 0, 0), 60_000, tags, contacts, [{ t: 30_500, name: "Ana", id: 1 }]);
    const lines = text.trim().split("\n");
    expect(lines[0]).toBe("2026-01-02 10:01:00,ID: 1,Status: 0");
    expect(lines).toContain("2026-01-02 10:01:00,ID: 1,Current Timer: 60");
    expect(lines).toContain("2026-01-02 10:01:00,ID: 1,Self-report time: 30");
    expect(lines.some((l) => /^.*,ID: 1,ID2: 2, Timer: 7, RSSI: -\d+$/.test(l))).toBe(true);
    expect(lines.filter((l) => l.endsWith("Transfer complete. Disconnecting"))).toHaveLength(2);
  });

  it("write CSV with quoting", () => {
    expect(toCsv([{ a: 1, b: 'x,"y"' }], ["a", "b"])).toBe('a,b\n1,"x,""y"""\n');
  });

  it("offer the name-tag button only where a scenario names it", () => {
    expect(() => parseDecision('{"action":"press"}')).toThrow(/not possible here/);
    expect(parseDecision('{"action":"press"}', ["press", "wait"]).action).toEqual({ action: "press" });
  });
});
