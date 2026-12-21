/**
 * Digital beacons: the simulated counterpart of BLE proximity name tags. Every person wears a tag;
 * fixed tags mark rooms. Every scan interval each tag hears the others, and keeps a contact record
 * (observer, observed, time, RSSI) only when the signal clears a threshold, as the real tags do.
 * Signal strength follows a log-distance path-loss model, loses a fixed amount per solid block on
 * the straight line between the two tags (the radio passes walls poorly), and carries seeded noise.
 *
 * What makes it worth having: alongside the records, the sensor writes the ground truth they stand
 * for (exact distance, same room, whether the two were talking), which no real deployment has. The
 * gap between what the tags record and what happened is measurable here.
 *
 * Pure: positions, rooms and the wall count come from the world; nothing here touches Minecraft.
 */

export interface BeaconConfig {
  /** Seconds between scans (the real tags sample each neighbour about once per 7 s). */
  scanSeconds: number;
  /** Signal at 1 block (1 m) from a tag, dBm. */
  rssiAt1m: number;
  /** Path-loss exponent: 2 in free space, about 3 indoors with bodies in the way. */
  pathLossExponent: number;
  /** Lost per solid block on the line between two tags, dB. */
  wallDb: number;
  /** Standard deviation of the noise on every reading, dB. */
  noiseDb: number;
  /** A person tag keeps a contact with another person only at or above this, dBm. */
  personThresholdDbm: number;
  /** A person tag keeps a contact with a room tag at or above this, dBm. */
  roomThresholdDbm: number;
  /** A message counts as talk between two agents for this long, s (ground truth only). */
  talkWindowSeconds: number;
  /** Public talk reaches agents within this many blocks, for the ground truth. */
  talkBlocks: number;
}

/** Defaults: about −80 dBm at 4–5 blocks, so person contacts are "a few metres", as on the real tags. */
export const BEACON_DEFAULTS: BeaconConfig = {
  scanSeconds: 7, rssiAt1m: -60, pathLossExponent: 3, wallDb: 12, noiseDb: 4,
  personThresholdDbm: -80, roomThresholdDbm: -100, talkWindowSeconds: 15, talkBlocks: 10,
};

export interface Vec { x: number; y: number; z: number }
export interface Tag { id: number; name: string; kind: "person" | "room"; pos: Vec }
/**
 * A named area in world coordinates: a box on the ground plan (x1..x2, z1..z2, whole blocks), within a
 * height range of a body's feet when y1 or y2 is given; or, with `boxes`, exactly those boxes
 * (`[x1, y1, z1, x2, y2, z2]`, a schematic's rooms), the rest then their bounds.
 */
export interface Zone {
  name: string; x1: number; z1: number; x2: number; z2: number;
  y1?: number; y2?: number;
  boxes?: [number, number, number, number, number, number][];
}

/** Whether a point is in a zone, by the block it is in. A height range or boxes need its y; without one it is not in boxes, and a range does not bind. */
export function zoneContains(z: Zone, p: { x: number; y?: number; z: number }): boolean {
  return zoneNear(z, p, 0);
}

/** Whether a point is in a zone or within `margin` blocks of it (each way, height too), by the block it is in. */
export function zoneNear(z: Zone, p: { x: number; y?: number; z: number }, margin: number): boolean {
  const x = Math.floor(p.x), zz = Math.floor(p.z), y = p.y === undefined ? undefined : Math.floor(p.y), m = margin;
  if (z.boxes) return y !== undefined && z.boxes.some(([x1, y1, z1, x2, y2, z2]) => x >= x1 - m && x <= x2 + m && y >= y1 - m && y <= y2 + m && zz >= z1 - m && zz <= z2 + m);
  if (x < Math.min(z.x1, z.x2) - m || x > Math.max(z.x1, z.x2) + m || zz < Math.min(z.z1, z.z2) - m || zz > Math.max(z.z1, z.z2) + m) return false;
  return y === undefined || ((z.y1 === undefined || y >= z.y1 - m) && (z.y2 === undefined || y <= z.y2 + m));
}

export interface ContactRecord { t: number; observer: string; observerId: number; observed: string; observedId: number; kind: "person" | "room"; rssi: number }
export interface TruthRecord { t: number; a: string; b: string; distance: number; sameZone: boolean; blocksBetween: number; talked: boolean; zoneA?: string; zoneB?: string }
export interface PressRecord { t: number; name: string; id: number }

/** Deterministic noise from the run's seed: mulberry32 with Box-Muller. */
export function gaussian(seed: number): () => number {
  let s = seed >>> 0;
  const u = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return () => Math.sqrt(-2 * Math.log(u() || 1e-12)) * Math.cos(2 * Math.PI * u());
}

export const distance = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** The signal one tag reads from another before noise. */
export function meanRssi(c: BeaconConfig, d: number, walls: number): number {
  return c.rssiAt1m - 10 * c.pathLossExponent * Math.log10(Math.max(d, 0.5)) - c.wallDb * walls;
}

export function zoneOf(zones: readonly Zone[], p: Vec): string | undefined {
  return zones.find((z) => zoneContains(z, p))?.name;
}

/** Room tags at the centre of each zone (of its largest box, for a zone of boxes), a block above the feet: on the given ground, or the zone's lowest feet height. */
export function roomTags(zones: readonly Zone[], groundY: (x: number, z: number) => number, firstId = 200): Tag[] {
  return zones.map((z, i) => {
    const size = (b: number[]) => (b[3] - b[0] + 1) * (b[5] - b[2] + 1);
    const b = z.boxes?.reduce((p, q) => (size(q) > size(p) ? q : p));
    const [x1, z1, x2, z2] = b ? [b[0], b[2], b[3], b[5]] : [z.x1, z.z1, z.x2, z.z2];
    const x = (x1 + x2) / 2 + 0.5, zz = (z1 + z2) / 2 + 0.5;
    const feet = b ? b[1] : z.y1 ?? groundY(Math.floor(x), Math.floor(zz)) + 1;
    return { id: firstId + i, name: `room:${z.name}`, kind: "room" as const, pos: { x, y: feet + 1, z: zz } };
  });
}

/** Who talked to whom recently: whispers name a listener; public talk reaches those nearby. */
export class TalkLedger {
  private said: { t: number; from: string; to?: string; pos?: Vec }[] = [];
  constructor(private c: BeaconConfig) {}
  spoke(t: number, from: string, to?: string, pos?: Vec) { this.said.push({ t, from, to, pos }); }
  talked(t: number, a: string, b: string, posOf: (n: string) => Vec | undefined): boolean {
    const since = t - this.c.talkWindowSeconds * 1000;
    this.said = this.said.filter((s) => s.t >= since - 60_000);
    return this.said.some((s) => {
      if (s.t < since || s.t > t) return false;
      if (s.to) return (s.from === a && s.to === b) || (s.from === b && s.to === a);
      if (s.from !== a && s.from !== b) return false;
      const other = posOf(s.from === a ? b : a);
      return !!s.pos && !!other && distance(s.pos, other) <= this.c.talkBlocks;
    });
  }
}

/**
 * One scan: every person tag listens to every other tag, persons and rooms. Rooms do not listen
 * (as on the real system, where fixed tags are heard by the people). Both directions are kept, so
 * A→B and B→A are separate, independently noisy readings.
 */
export function scan(
  c: BeaconConfig, t: number, tags: readonly Tag[], wallsBetween: (a: Vec, b: Vec) => number, noise: () => number,
  zones: readonly Zone[] = [], talked: (a: string, b: string) => boolean = () => false,
): { contacts: ContactRecord[]; truth: TruthRecord[] } {
  const contacts: ContactRecord[] = [], truth: TruthRecord[] = [];
  const people = tags.filter((g) => g.kind === "person");
  const walls = new Map<string, number>();
  const wallCount = (a: Tag, b: Tag) => {
    const k = a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`;
    if (!walls.has(k)) walls.set(k, wallsBetween(a.pos, b.pos));
    return walls.get(k)!;
  };
  for (const o of people) for (const other of tags) {
    if (other === o) continue;
    const d = distance(o.pos, other.pos), w = wallCount(o, other);
    const rssi = Math.round(meanRssi(c, d, w) + c.noiseDb * noise());
    const threshold = other.kind === "room" ? c.roomThresholdDbm : c.personThresholdDbm;
    if (rssi >= threshold) contacts.push({ t, observer: o.name, observerId: o.id, observed: other.name, observedId: other.id, kind: other.kind, rssi });
  }
  for (let i = 0; i < people.length; i++) for (let j = i + 1; j < people.length; j++) {
    const a = people[i], b = people[j];
    const za = zoneOf(zones, a.pos), zb = zoneOf(zones, b.pos);
    truth.push({
      t, a: a.name, b: b.name, distance: Math.round(distance(a.pos, b.pos) * 100) / 100,
      sameZone: !!za && za === zb, blocksBetween: wallCount(a, b), talked: talked(a.name, b.name),
      ...(za ? { zoneA: za } : {}), ...(zb ? { zoneB: zb } : {}),
    });
  }
  return { contacts, truth };
}

/** Whole blocks a straight line crosses that are solid, both ends excluded (a 3D DDA walk). */
export function solidBlocksOnLine(a: Vec, b: Vec, solid: (x: number, y: number, z: number) => boolean): number {
  const dir = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
  const cell = { x: Math.floor(a.x), y: Math.floor(a.y), z: Math.floor(a.z) };
  const end = { x: Math.floor(b.x), y: Math.floor(b.y), z: Math.floor(b.z) };
  const axes = ["x", "y", "z"] as const;
  const step = { x: Math.sign(dir.x), y: Math.sign(dir.y), z: Math.sign(dir.z) };
  const tMax = { x: Infinity, y: Infinity, z: Infinity }, tDelta = { x: Infinity, y: Infinity, z: Infinity };
  for (const k of axes) if (dir[k] !== 0) {
    const next = step[k] > 0 ? cell[k] + 1 : cell[k];
    tMax[k] = (next - a[k]) / dir[k];
    tDelta[k] = Math.abs(1 / dir[k]);
  }
  let n = 0;
  for (let guard = 0; guard < 512; guard++) {
    const k = tMax.x <= tMax.y && tMax.x <= tMax.z ? "x" : tMax.y <= tMax.z ? "y" : "z";
    if (tMax[k] > 1) break;
    cell[k] += step[k];
    tMax[k] += tDelta[k];
    if (cell.x === end.x && cell.y === end.y && cell.z === end.z) break;
    if (solid(cell.x, cell.y, cell.z)) n++;
  }
  return n;
}

const csvCell = (v: unknown) => { const s = v === undefined ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function toCsv(rows: readonly object[], columns: string[]): string {
  return [columns.join(","), ...rows.map((r) => columns.map((c) => csvCell((r as Record<string, unknown>)[c])).join(","))].join("\n") + "\n";
}

/**
 * The logger's text format for real tags, so analysis written for them reads a simulated run: one
 * readout per person tag at the end of the run, dated by the readout PC's clock, with times in tag
 * uptime seconds (every tag boots when the run starts).
 */
export function loggerText(startedAt: Date, endT: number, tags: readonly Tag[], contacts: readonly ContactRecord[], presses: readonly PressRecord[]): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const end = new Date(startedAt.getTime() + endT);
  const stamp = `${end.getFullYear()}-${pad(end.getMonth() + 1)}-${pad(end.getDate())} ${pad(end.getHours())}:${pad(end.getMinutes())}:${pad(end.getSeconds())}`;
  const uptime = Math.floor(endT / 1000);
  const lines: string[] = [];
  for (const tag of tags.filter((g) => g.kind === "person")) {
    const mine = contacts.filter((c) => c.observerId === tag.id);
    const line = (s: string) => lines.push(`${stamp},ID: ${tag.id},${s}`);
    line("Status: 0");
    line(`Current Timer: ${uptime}`);
    line(`Contact Count: ${mine.length}`);
    line("Voltage: 3000");
    for (const p of presses.filter((p) => p.id === tag.id)) line(`Self-report time: ${Math.floor(p.t / 1000)}`);
    for (const c of mine) line(`ID2: ${c.observedId}, Timer: ${Math.floor(c.t / 1000)}, RSSI: ${c.rssi}`);
    line("Transfer complete. Disconnecting");
  }
  return lines.join("\n") + "\n";
}
