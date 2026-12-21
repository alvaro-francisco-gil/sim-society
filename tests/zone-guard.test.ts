import { describe, expect, it } from "vitest";
import type { Zone } from "../src/world/beacons.js";
import { MAX_PUSHES, ZoneGuard } from "../src/sim/zone-guard.js";

// The teaching zone's classroom-1 and classroom-2 cells as the campus-life run of 2026-12-21 10:26 placed them. The
// raised back row at x = 10 (feet at y 66) is in none of them: a hole beside the rooms.
const teaching: Zone = {
  name: "teaching", x1: -24, z1: -43, x2: 9, z2: -17, y1: 65, y2: 79,
  boxes: [[4, 65, -43, 6, 73, -39], [8, 65, -39, 8, 73, -39], [3, 65, -38, 3, 73, -38], [5, 65, -38, 8, 73, -38], [3, 65, -37, 9, 73, -36],
    [3, 65, -35, 5, 73, -35], [7, 65, -35, 8, 73, -33], [3, 65, -34, 3, 73, -34], [5, 65, -34, 5, 73, -34], [7, 65, -22, 8, 73, -20],
    [3, 65, -21, 3, 73, -21], [5, 65, -21, 5, 73, -21], [3, 65, -20, 5, 73, -20], [3, 65, -19, 9, 73, -18], [3, 65, -17, 3, 73, -17], [6, 65, -17, 8, 73, -17]],
};

/** A guard over the teaching zone, open until close() is called, ticking a second at a time. */
function guard() {
  let closed = false, t = 0;
  const g = new ZoneGuard(() => (closed ? [teaching] : []));
  const at = (x: number, y: number, z: number) => { const s = g.step("POWERVARO", { x, y, z }, (t += 1000)); g.tick(); return s; };
  return { g, at, close: () => { closed = true; } };
}

describe("the zone guard", () => {
  it("replays the pinned case: from outside onto the back row, into classroom-1, pushed back to the same spot", () => {
    const s = guard();
    s.close(); // lunch, the teaching zone closed, the person far off
    expect(s.at(16, 66, -28)).toEqual({ kind: "ok", closedOn: [] });
    expect(s.at(10.05, 66.125, -29.278)).toMatchObject({ kind: "ok" }); // the back row: in no room's cells
    expect(s.at(10.157389, 66, -35.895989)).toMatchObject({ kind: "ok" });
    // Every step into the room went back to (10.157, 66, -35.896): in the run, once a second, until moved by hand.
    expect(s.at(9.967829, 66, -36.031694)).toMatchObject({ kind: "back", to: { x: 10.157389, y: 66, z: -35.895989 } });
    expect(s.at(8.220009, 65, -35.803228)).toMatchObject({ kind: "back", to: { x: 10.157389, y: 66, z: -35.895989 } });
    // Now it stops pushing: the person is to be moved to the period's room.
    expect(s.at(7.2, 65, -35.6)).toEqual({ kind: "pinned", zone: teaching, pushes: MAX_PUSHES });
  });

  it("lets whoever was at the room's edge as it closed walk the back row, through the room and out", () => {
    const s = guard();
    expect(s.at(7.03, 65.125, -18.78)).toMatchObject({ kind: "ok" }); // classroom-2, in the project period
    expect(s.at(10.703, 66.5, -20.507)).toMatchObject({ kind: "ok" }); // its doorway, on the back row
    s.close();
    expect(s.at(10.703, 66.5, -20.507)).toEqual({ kind: "ok", closedOn: [teaching] }); // told once
    for (const [x, y, z] of [[10.73, 66.5, -23.96], [9.6, 66.875, -31.29], [10.157, 66, -35.896], [9.97, 66, -36.03], [5.5, 65, -36.5], [3.5, 65, -36.5], [0.5, 65, -36.5]])
      expect(s.at(x, y, z)).toEqual({ kind: "ok", closedOn: [] });
    // Out and away: walking back in is refused.
    expect(s.at(-6, 65, -36.5)).toMatchObject({ kind: "ok" });
    expect(s.at(3.5, 65, -36.5)).toMatchObject({ kind: "back", to: { x: -6, y: 65, z: -36.5 } });
  });

  it("never pushes back to a spot that is itself refused", () => {
    const s = guard();
    s.close();
    s.g.placed("POWERVARO", { x: 20, y: 66, z: -28 }); // moved by the run, so it has a spot
    expect(s.at(20, 66, -28)).toMatchObject({ kind: "ok" });
    // The spot it would go back to is now inside, as when a period's zones change between two looks.
    (s.g as unknown as { last: Map<string, unknown> }).last.set("POWERVARO", { x: 5.5, y: 65, z: -36.5 });
    expect(s.at(4.5, 65, -36.5)).toMatchObject({ kind: "pinned", pushes: 1 });
  });

  it("counts pushes only within the window", () => {
    const g = new ZoneGuard(() => [teaching]);
    g.placed("P", { x: 20, y: 66, z: -28 });
    g.tick(); // closed before this look
    const step = (t: number) => g.step("P", { x: 4.5, y: 65, z: -36.5 }, t);
    expect(step(0).kind).toBe("back");
    expect(step(30_000).kind).toBe("back");
    expect(step(60_000).kind).toBe("back");
    expect(step(61_000).kind).toBe("back");
    expect(step(62_000).kind).toBe("pinned");
  });
});
