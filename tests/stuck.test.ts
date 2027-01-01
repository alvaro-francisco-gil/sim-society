import { describe, expect, it } from "vitest";
import type { Action } from "../src/agent/actions.js";
import { StuckWatch, type Tried } from "../src/sim/stuck.js";

const MIN = 60_000;
const tried = (agent: string, action: Action, message: string, at: [number, number, number], minute: number, ok = false): Tried => ({ agent, action, ok, message, at: { x: at[0], y: at[1], z: at[2] }, t: minute * MIN });
const home: Action = { action: "go_to", x: 0, y: 64, z: 0 };
const saw = (tries: Tried[]) => { const w = new StuckWatch(); return tries.map((t) => w.saw(t)).find(Boolean)?.fault; };

describe("who the world holds fast", () => {
  it("is named, and starts afresh once freed", () => {
    const w = new StuckWatch(), walk = (i: number) => w.saw(tried("Pau", home, "you could not reach 0 64 0", [-5, 68, 1], i));
    const faults = Array.from({ length: 6 }, (_, i) => walk(i));
    expect(faults.at(-1)?.who).toBe("Pau");
    w.freed("Pau");
    expect(walk(6)).toBeUndefined();
  });
  it("is seen after six walks that led nowhere, whatever else was done between", () => {
    const tries = Array.from({ length: 6 }, (_, i) => [tried("Nuria", home, "you could not reach 0 64 0; you stopped 9 blocks away (out of time)", [148, 66, 0], i), tried("Nuria", { action: "eat", item: "bread" }, "you ate bread", [148, 66, 0], i + 0.5, true)]).flat();
    expect(saw(tries)).toMatch(/^Nuria cannot get away from 148 66 0: 6 tries in 5 min/);
  });
  it("is not one who got away between, nor one refused for another reason", () => {
    expect(saw(Array.from({ length: 12 }, (_, i) => tried("Pau", home, i % 4 === 3 ? "you reached 0 64 0" : "you could not reach 0 64 0", [i % 4 === 3 ? 20 : 0, 64, 0], i, i % 4 === 3)))).toBeUndefined();
    expect(saw(Array.from({ length: 12 }, (_, i) => tried("Pau", { action: "hunt", animal: "cow" }, "there is no cow in sight", [0, 64, 0], i)))).toBeUndefined();
  });
  it("is one whom nobody reaches, whoever tries, and from wherever", () => {
    const give = (i: number) => tried(i % 2 ? "Rosa" : "Nuria", { action: "give", player: "Joan", item: "bread", count: 1 }, "you could not get within reach of Joan", [i * 20, 64, 0], i / 2);
    expect(saw(Array.from({ length: 10 }, (_, i) => give(i)))).toMatch(/^nobody gets to Joan: 10 tries by Nuria and Rosa/);
    const handed = tried("Rosa", { action: "give", player: "Joan", item: "bread", count: 1 }, "you handed 1 bread to Joan", [100, 64, 0], 2.2, true);
    expect(saw([...Array.from({ length: 5 }, (_, i) => give(i)), handed, ...Array.from({ length: 9 }, (_, i) => give(i + 5))])).toBeUndefined();
  });
});
