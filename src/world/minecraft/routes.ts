/**
 * Walking routes to a schematic building's named rooms, worked out once from the schematic file with no server:
 * for every spot a body can stand on, how far its walk to each room is, under the movement rules a body walks by
 * (walkingOnly). A body's walk to a room then searches with that distance as its guide and goes almost straight
 * there, instead of searching the floors and stairs by straight-line distance (nine bodies searching at once ran
 * out of time on the way upstairs, 2026-12-20). Cached in SIM_HOME/routes by the build's sha256 (docs/buildings.md,
 * "Walking routes").
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import pathfinderPkg from "mineflayer-pathfinder";
import prismarineBlock from "prismarine-block";
import prismarineRegistry from "prismarine-registry";
import { Vec3 } from "vec3";
import { simHome } from "../../env.js";
import type { PlacedBuilding, PlacedSchematic } from "../buildings.js";
import { type Schematic, forWalking } from "../schematic.js";
import { walkingOnly } from "./body.js";
import { forServer } from "./buildings.js";

const { Movements, goals } = pathfinderPkg;
const Move = createRequire(import.meta.url)("mineflayer-pathfinder/lib/move") as new (x: number, y: number, z: number, remainingBlocks: number, cost: number) => Pt & { hash: string; cost: number };

/** Bumped when the way routes are worked out changes, so no cached routes of the old way are read. */
export const ROUTES_VERSION = 2;

/** A walk that ends within this of a room's entry has arrived (go_to's GoalNear). */
const RANGE = 1;
/** Added to the guide's distance where it knows none (a spot off the building's walkable ground): the search
 *  prefers any spot it knows the way from. */
const UNKNOWN = 1000;

interface Pt { x: number; y: number; z: number }

/** Routes in the schematic's own coordinates: the spots a body stands on and each target's walking distance from them. */
export interface RouteTable {
  /** The spots, x y z flat. */
  spots: Int16Array;
  /** The targets (room entries), and for each the walking cost from every spot (Infinity: no way there). */
  targets: { at: Pt; cost: Float32Array }[];
}

/**
 * A stand-in for a bot over a schematic's blocks, as the server holds them once built (forServer, forWalking): what
 * mineflayer-pathfinder's Movements reads. Outside the schematic nothing is known, so nothing there is walkable.
 */
export function schematicBot(s: Schematic, version: string) {
  const registry = prismarineRegistry(version);
  const Block = prismarineBlock(registry);
  const server = forServer(s, version).schematic;
  const states = server.palette.map((state) => Block.fromString(`minecraft:${forWalking(state)}`, 0).stateId);
  const bot = {
    registry, version,
    entity: { position: new Vec3(0, 0, 0), onGround: true, effects: {} },
    entities: {}, inventory: { items: () => [] }, game: { minY: -64 },
    pathfinder: { bestHarvestTool: () => null },
    blockAt(p: Vec3) {
      const x = Math.floor(p.x), y = Math.floor(p.y), z = Math.floor(p.z);
      if (x < 0 || z < 0 || y < 0 || x >= s.width || z >= s.length) return null;
      const b = Block.fromStateId(y >= s.height ? states[server.palette.indexOf("air")] ?? 0 : states[s.blocks[x + z * s.width + y * s.width * s.length]], 0);
      b.position = new Vec3(x, y, z);
      return b;
    },
  };
  return bot;
}

/**
 * Every spot a body can reach walking from the targets, and each target's walking cost from each of them: the
 * walkable ground found forward from the targets, then each target's costs backward over it (Dijkstra).
 */
export function routeTable(s: Schematic, version: string, targets: readonly Pt[]): RouteTable {
  const bot = schematicBot(s, version);
  const moves = walkingOnly(new Movements(bot as never));
  moves.allowEntityDetection = false;
  const index = new Map<string, number>(), spots: Pt[] = [];
  const from: number[] = [], to: number[] = [], cost: number[] = [];
  const add = (m: Pt & { hash: string }) => {
    let i = index.get(m.hash);
    if (i === undefined) { i = spots.length; index.set(m.hash, i); spots.push({ x: m.x, y: m.y, z: m.z }); }
    return i;
  };
  for (const t of targets) add(new Move(t.x, t.y, t.z, 0, 0));
  for (let i = 0; i < spots.length; i++) {
    const p = spots[i];
    for (const n of moves.getNeighbors(new Move(p.x, p.y, p.z, 0, 0) as never) as (Pt & { hash: string; cost: number })[]) {
      from.push(i); to.push(add(n)); cost.push(n.cost);
    }
  }
  // Backward edges: for each spot, the spots one move leads into it from.
  const n = spots.length, into: number[][] = Array.from({ length: n }, () => []);
  for (let e = 0; e < from.length; e++) into[to[e]].push(e);
  const table = targets.map((t) => {
    const d = new Float64Array(n).fill(Infinity), goal = new goals.GoalNear(t.x, t.y, t.z, RANGE);
    const heap = new MinHeap();
    spots.forEach((p, i) => { if (goal.isEnd(p as never)) { d[i] = 0; heap.push(i, 0); } });
    for (let top = heap.pop(); top; top = heap.pop()) {
      const [i, di] = top;
      if (di > d[i]) continue;
      for (const e of into[i]) {
        const j = from[e], dj = di + cost[e];
        if (dj < d[j]) { d[j] = dj; heap.push(j, dj); }
      }
    }
    return { at: { x: t.x, y: t.y, z: t.z }, cost: Float32Array.from(d) };
  });
  const flat = new Int16Array(n * 3);
  spots.forEach((p, i) => flat.set([p.x, p.y, p.z], i * 3));
  return { spots: flat, targets: table };
}

/** Spots a walk can get into but not back out of to any room (a pit, a drop off a ledge): the build's traps. */
export function deadEnds(table: RouteTable): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < table.spots.length / 3; i++)
    if (table.targets.every((t) => !Number.isFinite(t.cost[i]))) out.push({ x: table.spots[i * 3], y: table.spots[i * 3 + 1], z: table.spots[i * 3 + 2] });
  return out;
}

class MinHeap {
  private a: [number, number][] = [];
  push(i: number, d: number): void {
    const a = this.a;
    a.push([i, d]);
    for (let k = a.length - 1; k > 0;) {
      const up = (k - 1) >> 1;
      if (a[up][1] <= a[k][1]) break;
      [a[up], a[k]] = [a[k], a[up]];
      k = up;
    }
  }
  pop(): [number, number] | undefined {
    const a = this.a, top = a[0], last = a.pop();
    if (!a.length || !last) return top;
    a[0] = last;
    for (let k = 0; ;) {
      const l = 2 * k + 1, r = l + 1;
      let m = k;
      if (l < a.length && a[l][1] < a[m][1]) m = l;
      if (r < a.length && a[r][1] < a[m][1]) m = r;
      if (m === k) break;
      [a[m], a[k]] = [a[k], a[m]];
      k = m;
    }
    return top;
  }
}

/** The cache's name for one building's routes: the build, the server version, the targets and the way they are worked out. */
export function routesKey(sha256: string, version: string, targets: readonly Pt[]): string {
  return createHash("sha256").update(JSON.stringify({ v: ROUTES_VERSION, sha256, version, targets })).digest("hex");
}

const routesDir = () => join(simHome(), "routes");

/** A building's routes from the cache in SIM_HOME/routes, or worked out and cached. */
export function cachedRouteTable(sha256: string, s: Schematic, version: string, targets: readonly Pt[], dir = routesDir()): { table: RouteTable; cached: boolean; ms: number } {
  const t0 = Date.now(), file = join(dir, `${routesKey(sha256, version, targets)}.json`);
  if (existsSync(file)) {
    const j = JSON.parse(readFileSync(file, "utf8")) as { spots: string; targets: { at: Pt; cost: string }[] };
    const bytes = (b64: string) => { const b = Buffer.from(b64, "base64"); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
    return { table: { spots: new Int16Array(bytes(j.spots)), targets: j.targets.map((t) => ({ at: t.at, cost: new Float32Array(bytes(t.cost)) })) }, cached: true, ms: Date.now() - t0 };
  }
  const table = routeTable(s, version, targets);
  mkdirSync(dir, { recursive: true });
  const b64 = (a: Int16Array | Float32Array) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString("base64");
  writeFileSync(file, JSON.stringify({ version: ROUTES_VERSION, sha256, mcVersion: version, spots: b64(table.spots), targets: table.targets.map((t) => ({ at: t.at, cost: b64(t.cost) })) }));
  return { table, cached: false, ms: Date.now() - t0 };
}

type GoalNear = InstanceType<typeof goals.GoalNear>;

/** Where a body walks to, in world coordinates: a room's entry gets the guided goal; anywhere else, none. */
export interface Routes {
  goal(x: number, y: number, z: number, range: number): GoalNear | undefined;
}

/** One building's route table at its place in the world. */
export function placedRoutes(table: RouteTable, offset: Pt): Routes {
  const at = new Map<string, number>();
  for (let i = 0; i < table.spots.length / 3; i++) at.set(`${table.spots[i * 3]},${table.spots[i * 3 + 1]},${table.spots[i * 3 + 2]}`, i);
  const local = (p: Pt) => at.get(`${Math.floor(p.x) - offset.x},${Math.floor(p.y) - offset.y},${Math.floor(p.z) - offset.z}`);
  const target = (x: number, y: number, z: number) =>
    table.targets.find((t) => t.at.x + offset.x === Math.floor(x) && t.at.y + offset.y === Math.floor(y) && t.at.z + offset.z === Math.floor(z));
  return {
    goal(x, y, z, range) {
      const t = range === RANGE ? target(x, y, z) : undefined;
      return t && new RouteGoal(x, y, z, range, (p) => { const i = local(p); return i === undefined ? Infinity : t.cost[i]; });
    },
  };
}

/** GoalNear whose search is guided by the walking cost to it where the routes know it. */
export class RouteGoal extends goals.GoalNear {
  constructor(x: number, y: number, z: number, range: number, private cost: (p: Pt) => number) { super(x, y, z, range); }
  heuristic(node: Pt): number {
    const c = this.cost(node);
    return Number.isFinite(c) ? c : super.heuristic(node as never) + UNKNOWN;
  }
}

/** Routes for every schematic building of a run with named rooms, at their places: worked out once per build, then cached. */
export function routesFor(buildings: readonly PlacedBuilding[], version: string, note: (line: string) => void = () => {}): Routes | undefined {
  const each = buildings.filter((b): b is PlacedSchematic => b.kind === "schematic" && b.rooms.some((r) => r.name)).map((b) => {
    const offset = { x: b.x1, y: b.floorY - b.ground, z: b.z1 };
    const targets = b.rooms.filter((r) => r.name).map((r) => ({ x: r.entry.x - offset.x, y: r.entry.y - offset.y, z: r.entry.z - offset.z }));
    const { table, cached, ms } = cachedRouteTable(b.sha256, b.schematic, version, targets);
    const traps = deadEnds(table).map((p) => `${p.x + offset.x} ${p.y + offset.y} ${p.z + offset.z}`);
    note(`routes ${b.name}: ${table.targets.length} rooms over ${table.spots.length / 3} spots, ${cached ? "from the cache" : "worked out"} in ${ms} ms; ` +
      `${traps.length} spots with no way back to a room${traps.length ? ` (${traps.slice(0, 5).join(", ")}${traps.length > 5 ? ", ..." : ""})` : ""}`);
    return placedRoutes(table, offset);
  });
  if (!each.length) return undefined;
  return {
    goal: (x, y, z, range) => each.map((r) => r.goal(x, y, z, range)).find(Boolean),
  };
}
