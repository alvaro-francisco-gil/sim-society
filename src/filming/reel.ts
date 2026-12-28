/** A tape read as a scene: where each person was and faced at any moment, and which cells are solid. */
import registryOf from "prismarine-registry";
import chunkOf from "prismarine-chunk";
import { Vec3 } from "vec3";
import { type Subject, type World } from "./camera.js";
import { VERSION, read } from "./packets.js";
import { CAMERA, type Frame } from "./tape.js";

const EYE = 1.62;
interface Pose { t: number; x: number; y: number; z: number; yaw: number }
interface Column { load(data: Buffer): void; getBlockStateId(p: Vec3): number; setBlockStateId(p: Vec3, id: number): void }

export class Reel implements World {
  private poses = new Map<string, Pose[]>();
  private columns = new Map<string, Column>();
  private solids = new Set<number>();
  private airs = new Set<number>();
  readonly names: string[];
  readonly length: number;

  constructor(readonly frames: readonly Frame[]) {
    const registry = (registryOf as unknown as (v: string) => any)(VERSION), Chunk = (chunkOf as unknown as (r: unknown) => new (o: object) => Column)(registry);
    for (const n of ["air", "cave_air", "void_air", "light"]) for (let b = registry.blocksByName[n], s = b.minStateId; s <= b.maxStateId; s++) this.airs.add(s);
    for (const b of registry.blocksArray) if (b.boundingBox === "block" && !b.name.endsWith("carpet")) for (let s = b.minStateId; s <= b.maxStateId; s++) this.solids.add(s);
    const who = new Map<string, string>(), body = new Map<number, string>(), at = new Map<string, Pose>();
    const move = (id: number, t: number, f: (p: Pose) => Partial<Pose>) => {
      const name = body.get(id), last = name && at.get(name);
      if (!name || !last) return;
      const p = { ...last, ...f(last), t };
      at.set(name, p); this.poses.get(name)!.push(p);
    };
    const deg = (b: number) => (b * 360) / 256;
    for (const { t, phase, name, bytes } of frames) {
      if (phase !== "play") continue;
      if (name === "player_info") { for (const d of read(phase, bytes).data) if (d.player?.name) who.set(d.uuid, d.player.name); }
      else if (name === "spawn_entity") {
        const p = read(phase, bytes), n = who.get(p.objectUUID);
        if (!n || n === CAMERA) continue;
        body.set(p.entityId, n);
        const pose = { t, x: p.x, y: p.y, z: p.z, yaw: deg(p.headPitch) };
        at.set(n, pose); this.poses.set(n, [...(this.poses.get(n) ?? []), pose]);
      } else if (name === "rel_entity_move" || name === "entity_move_look") { const p = read(phase, bytes); move(p.entityId, t, (l) => ({ x: l.x + p.dX / 4096, y: l.y + p.dY / 4096, z: l.z + p.dZ / 4096 })); }
      else if (name === "entity_teleport") { const p = read(phase, bytes); move(p.entityId, t, () => ({ x: p.x, y: p.y, z: p.z })); }
      else if (name === "entity_head_rotation") { const p = read(phase, bytes); move(p.entityId, t, () => ({ yaw: deg(p.headYaw) })); }
      else if (name === "map_chunk") {
        const p = read(phase, bytes), c = new Chunk({ minY: -64, worldHeight: 384 });
        c.load(p.chunkData);
        this.columns.set(`${p.x},${p.z}`, c);
      } else if (name === "block_change") { const p = read(phase, bytes); this.set(p.location.x, p.location.y, p.location.z, p.type); }
      else if (name === "multi_block_change") {
        // Each record: the state, then x, z and y within the 16-block section, four bits each.
        const { chunkCoordinates: c, records } = read(phase, bytes);
        for (const r of (records as (number | bigint)[]).map(Number)) this.set(c.x * 16 + ((r >> 8) & 15), c.y * 16 + (r & 15), c.z * 16 + ((r >> 4) & 15), Math.floor(r / 4096));
      }
    }
    this.names = [...this.poses.keys()].sort();
    this.length = frames.at(-1)?.t ?? 0;
  }

  private column(x: number, z: number): Column | undefined { return this.columns.get(`${x >> 4},${z >> 4}`); }
  private set(x: number, y: number, z: number, state: number): void { this.column(x, z)?.setBlockStateId(new Vec3(x & 15, y, z & 15), state); }

  /** A place the tape does not hold counts as solid: no camera stands in it or looks through it. */
  solid(x: number, y: number, z: number): boolean {
    const c = this.column(x, z);
    return !c || this.solids.has(c.getBlockStateId(new Vec3(x & 15, y, z & 15)));
  }

  filled(x: number, y: number, z: number): boolean { const c = this.column(x, z); return !c || !this.airs.has(c.getBlockStateId(new Vec3(x & 15, y, z & 15))); }

  /** Where someone was then, as a camera sees them; nothing before the tape first has them. */
  at(name: string, t: number): Subject | undefined {
    const log = this.poses.get(name);
    if (!log || log[0].t > t) return undefined;
    let lo = 0, hi = log.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (log[m].t <= t) lo = m; else hi = m - 1; }
    const p = log[lo];
    return { name, eye: { x: p.x, y: p.y + EYE, z: p.z }, yaw: p.yaw };
  }
}
