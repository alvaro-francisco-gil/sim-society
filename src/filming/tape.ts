/**
 * A tape of a Minecraft run (the scenario's `record`; docs/videos.md, "Footage"): everything the server tells a
 * spectator who stands still over the scene, byte for byte, with the time of each packet. Nothing is drawn while the
 * run goes on, so it costs a connection and a file; where cameras stand is chosen afterwards (reel.ts, film.ts).
 */
import { closeSync, existsSync, openSync, readFileSync, writeSync } from "node:fs";
import { join } from "node:path";
import { constants, createGzip, gunzipSync } from "node:zlib";
import protocol from "minecraft-protocol";
import { type Phase, VERSION, nameOf } from "./packets.js";

export const CAMERA = "Camera";
export const TAPE_FILE = "tape.gz";
export interface Frame { t: number; phase: Phase; name: string; bytes: Buffer }

/** Of no use to a viewer, or answered by whoever plays the tape. */
const SKIP = new Set(["keep_alive", "ping", "kick_disconnect", "disconnect", "transfer", "add_resource_pack", "remove_resource_pack", "declare_commands", "advancements"]);
const HEAD = 13, FLUSH_MS = 5000;

export function encode(t: number, phase: Phase, bytes: Buffer): Buffer {
  const head = Buffer.alloc(HEAD);
  head.writeUInt32LE(bytes.length, 0); head.writeDoubleLE(t, 4); head.writeUInt8(phase === "play" ? 1 : 0, 12);
  return Buffer.concat([head, bytes]);
}

export function decode(b: Buffer): Frame[] {
  const out: Frame[] = [];
  // The last packet of a tape whose run was killed may be cut short: it is left out.
  for (let i = 0; i + HEAD <= b.length;) {
    const n = b.readUInt32LE(i), end = i + HEAD + n;
    if (end > b.length) break;
    const phase: Phase = b.readUInt8(i + 12) ? "play" : "configuration", bytes = b.subarray(i + HEAD, end);
    out.push({ t: b.readDoubleLE(i + 4), phase, name: nameOf(phase, bytes), bytes });
    i = end;
  }
  return out;
}

export function readTape(dir: string): Frame[] {
  const file = join(dir, TAPE_FILE);
  if (!existsSync(file)) throw new Error(`${dir} has no ${TAPE_FILE}: the run was not recorded (--set record=true, in Minecraft)`);
  return decode(gunzipSync(readFileSync(file), { finishFlush: constants.Z_SYNC_FLUSH }));
}

export interface Taping { packets(): number; stop(): Promise<void> }
interface Wire { decompressor: NodeJS.ReadableStream | null; on(e: string, f: (...a: any[]) => void): void; once(e: string, f: (...a: any[]) => void): void; write(name: string, params: object): void; end(why?: string): void }

/** Joins as a spectator at `at` and tapes until stopped. Rejects when it cannot begin; `lost` hears of a tape that broke off later. */
export async function startTape(o: { dir: string; port: number; t0: number; at: { x: number; y: number; z: number }; rcon: (c: string) => string; lost: (why: string) => void }): Promise<Taping> {
  const fd = openSync(join(o.dir, TAPE_FILE), "w"), zip = createGzip();
  zip.on("data", (b: Buffer) => { writeSync(fd, b); });
  const client = (protocol as unknown as { createClient(o: object): Wire }).createClient({ host: "127.0.0.1", port: o.port, username: CAMERA, version: VERSION, auth: "offline", hideErrors: true });
  let phase: Phase | "login" = "login", packets = 0, chunks = 0, ended = false, joined = false;
  // Taken before the library reads them: a packet it cannot parse is on the tape all the same.
  const take = (b: Buffer) => {
    if (ended) return;
    if (phase === "login") { phase = "configuration"; return; } // the first is the login's own answer
    const name = nameOf(phase, b), was = phase;
    if (name === "finish_configuration" && phase === "configuration") { phase = "play"; return; }
    if (name === "map_chunk") chunks++;
    if (SKIP.has(name)) return;
    packets++;
    zip.write(encode(Date.now() - o.t0, was, Buffer.from(b)));
  };
  client.once("compress", () => client.decompressor!.on("data", take));
  client.on("chunk_batch_finished", () => client.write("chunk_batch_received", { chunksPerTick: 25 }));
  client.on("position", (p: { teleportId: number }) => client.write("teleport_confirm", { teleportId: p.teleportId }));
  client.on("error", () => {}); // a packet the library cannot read; a broken connection ends it, below
  const pulse = setInterval(() => zip.flush(constants.Z_SYNC_FLUSH), FLUSH_MS);
  const finish = () => new Promise<void>((done) => { clearInterval(pulse); zip.once("end", () => { closeSync(fd); done(); }); zip.end(); });
  try {
    await new Promise<void>((ok, no) => {
      const timer = setTimeout(() => no(new Error("the recorder could not join in 30 s")), 30_000);
      client.once("end", (why: string) => { clearTimeout(timer); no(new Error(`the recorder could not join: ${why}`)); });
      client.once("login", () => { clearTimeout(timer); ok(); });
    });
    joined = true;
    client.on("end", (why: string) => { if (ended) return; ended = true; void finish(); o.lost(why); });
    for (const c of [`gamemode spectator ${CAMERA}`, `tp ${CAMERA} ${o.at.x} ${o.at.y} ${o.at.z}`]) o.rcon(c);
    // The scene has arrived when no more of it comes.
    for (let seen = -1, still = 0, i = 0; still < 3 && i < 60; i++) { await new Promise((r) => setTimeout(r, 500)); still = chunks > 0 && chunks === seen ? still + 1 : 0; seen = chunks; }
    if (!chunks) throw new Error("the server showed the recorder nothing");
  } catch (e) {
    ended = true;
    client.end();
    await finish();
    throw e;
  }
  return { packets: () => packets, stop: async () => { if (ended || !joined) return; ended = true; client.end(); await finish(); } };
}
