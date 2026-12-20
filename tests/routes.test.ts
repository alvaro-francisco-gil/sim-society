import { mkdtempSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pathfinderPkg from "mineflayer-pathfinder";
import { describe, expect, it } from "vitest";
import { walkingOnly } from "../src/world/minecraft/body.js";
import { cachedRouteTable, deadEnds, placedRoutes, RouteGoal, routeTable, routesKey, schematicBot } from "../src/world/minecraft/routes.js";
import { parseSchematic } from "../src/world/schematic.js";
import { makeSchem } from "./schem-fixture.js";

const require = createRequire(import.meta.url);
const Move = require("mineflayer-pathfinder/lib/move");
const AStar = require("mineflayer-pathfinder/lib/astar");

/**
 * A floor of stone (feet at 3), a stone staircase up x 2-5 to a platform (feet at 7) from x 6 on, and a pit two
 * deep at x 0, z 4: a body drops in and cannot climb out.
 */
const SIZE = { width: 12, height: 12, length: 5 };
const block = (x: number, y: number, z: number): string => {
  if (y <= 2) return x === 0 && z === 4 && y >= 1 ? "air" : "stone";
  if (x >= 2 && x <= 5 && y <= x) return "stone";
  if (x >= 6 && y <= 6) return "stone";
  return "air";
};
const schematic = parseSchematic(makeSchem(3, SIZE, block));
const DOWN = { x: 0, y: 3, z: 1 }, UP = { x: 10, y: 7, z: 2 };

function search(goal: InstanceType<typeof pathfinderPkg.goals.GoalNear>, from: { x: number; y: number; z: number }) {
  const moves = walkingOnly(new pathfinderPkg.Movements(schematicBot(schematic, "1.21.1") as never));
  const s = new AStar(new Move(from.x, from.y, from.z, 0, 0), moves, goal, 60_000, 60_000);
  let r = s.compute();
  while (r.status === "partial") r = s.compute();
  return r as { status: string; cost: number; visitedNodes: number };
}

describe("walking routes worked out from a schematic", () => {
  const table = routeTable(schematic, "1.21.1", [DOWN, UP]);
  const spot = (p: { x: number; y: number; z: number }) => {
    for (let i = 0; i < table.spots.length / 3; i++) if (table.spots[i * 3] === p.x && table.spots[i * 3 + 1] === p.y && table.spots[i * 3 + 2] === p.z) return i;
    return -1;
  };

  it("knows the walk between the floors both ways, at the cost the body's own search finds", () => {
    const up = table.targets[1].cost[spot(DOWN)], down = table.targets[0].cost[spot(UP)];
    expect(Number.isFinite(up) && Number.isFinite(down)).toBe(true);
    expect(up).toBeCloseTo(search(new pathfinderPkg.goals.GoalNear(UP.x, UP.y, UP.z, 1), DOWN).cost, 3);
    expect(down).toBeCloseTo(search(new pathfinderPkg.goals.GoalNear(DOWN.x, DOWN.y, DOWN.z, 1), UP).cost, 3);
  });

  it("finds the pit: a spot with no way back to any room", () => {
    expect(deadEnds(table)).toContainEqual({ x: 0, y: 1, z: 4 });
    expect(deadEnds(table).some((p) => p.y === 3 || p.y === 7)).toBe(false);
  });

  it("guides a body's search: the same walk, searching fewer spots", () => {
    const routes = placedRoutes(table, { x: 0, y: 0, z: 0 });
    const guided = routes.goal(UP.x + 0.5, UP.y, UP.z + 0.5, 1)!;
    expect(guided).toBeInstanceOf(RouteGoal);
    const plain = search(new pathfinderPkg.goals.GoalNear(UP.x, UP.y, UP.z, 1), DOWN), routed = search(guided, DOWN);
    expect(routed.status).toBe("success");
    expect(routed.cost).toBeCloseTo(plain.cost, 3);
    expect(routed.visitedNodes).toBeLessThan(plain.visitedNodes);
  });

  it("is placed with its building: a room's entry in world coordinates gets the guide, any other spot none", () => {
    const routes = placedRoutes(table, { x: 100, y: 60, z: -20 });
    const g = routes.goal(110, 67, -18, 1)!;
    expect(g.heuristic({ x: 100, y: 63, z: -19 } as never)).toBeCloseTo(table.targets[1].cost[spot(DOWN)], 3);
    expect(routes.goal(10, 7, 2, 1)).toBeUndefined();
    expect(routes.goal(110, 67, -18, 2)).toBeUndefined();
  });

  it("is cached by the build, the server version and the rooms", () => {
    const dir = mkdtempSync(join(tmpdir(), "sim-routes-"));
    const first = cachedRouteTable("abc", schematic, "1.21.1", [DOWN, UP], dir);
    const again = cachedRouteTable("abc", schematic, "1.21.1", [DOWN, UP], dir);
    expect([first.cached, again.cached]).toEqual([false, true]);
    expect(Array.from(again.table.spots)).toEqual(Array.from(first.table.spots));
    expect(Array.from(again.table.targets[1].cost)).toEqual(Array.from(first.table.targets[1].cost));
    expect(routesKey("abc", "1.21.1", [DOWN, UP])).not.toBe(routesKey("abc", "1.20.4", [DOWN, UP]));
    expect(routesKey("abc", "1.21.1", [DOWN, UP])).not.toBe(routesKey("abd", "1.21.1", [DOWN, UP]));
  });
});

describe("walking never cuts a corner", () => {
  const steps = (pillar: boolean) => {
    const s = parseSchematic(makeSchem(3, { width: 4, height: 4, length: 4 }, (x, y, z) => y === 0 || (pillar && x === 1 && z === 1 && y <= 2) ? "stone" : "air"));
    const moves = walkingOnly(new pathfinderPkg.Movements(schematicBot(s, "1.21.1") as never));
    return (moves.getNeighbors(new Move(1, 1, 2, 0, 0)) as { x: number; z: number }[]).map((n) => `${n.x},${n.z}`);
  };
  it("steps diagonally past nothing, and not past a pillar beside the step (a doorway's side)", () => {
    expect(steps(false)).toContain("0,1");
    expect(steps(true)).not.toContain("0,1");
    expect(steps(true)).toContain("0,2");
  });
});
