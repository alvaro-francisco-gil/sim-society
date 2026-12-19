/**
 * Sponge schematics (`.schem`, versions 2 and 3): a downloaded build read into a block grid, kept in
 * SIM_HOME/schematics and never in the repo (docs/buildings.md, "Schematic buildings"). Block states
 * are kept whole; block entities' contents (chest items, sign text) are not read.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { gunzipSync } from "node:zlib";
import { simHome } from "../env.js";

type Nbt = number | bigint | string | Buffer | Int32Array | Nbt[] | { [k: string]: Nbt };

/** Named binary tag, big-endian, as Minecraft writes it; the root compound's payload. */
export function readNbt(raw: Buffer): Record<string, Nbt> {
  const b = raw[0] === 0x1f && raw[1] === 0x8b ? gunzipSync(raw) : raw;
  let i = 0;
  const str = () => { const n = b.readUInt16BE(i); i += 2; const s = b.toString("utf8", i, i + n); i += n; return s; };
  const payload = (t: number): Nbt => {
    switch (t) {
      case 1: return b.readInt8(i++);
      case 2: i += 2; return b.readInt16BE(i - 2);
      case 3: i += 4; return b.readInt32BE(i - 4);
      case 4: i += 8; return b.readBigInt64BE(i - 8);
      case 5: i += 4; return b.readFloatBE(i - 4);
      case 6: i += 8; return b.readDoubleBE(i - 8);
      case 7: { const n = b.readInt32BE(i); i += 4 + n; return b.subarray(i - n, i); }
      case 8: return str();
      case 9: { const et = b.readInt8(i), n = b.readInt32BE(i + 1); i += 5; return Array.from({ length: n }, () => payload(et)); }
      case 10: {
        const o: Record<string, Nbt> = {};
        for (let ct = b.readInt8(i++); ct !== 0; ct = b.readInt8(i++)) o[str()] = payload(ct);
        return o;
      }
      case 11: { const n = b.readInt32BE(i); i += 4; const a = new Int32Array(n); for (let k = 0; k < n; k++, i += 4) a[k] = b.readInt32BE(i); return a; }
      case 12: { const n = b.readInt32BE(i); i += 4 + 8 * n; return b.subarray(i - 8 * n, i); }
      default: throw new Error(`not NBT: tag type ${t} at byte ${i}`);
    }
  };
  const t = b.readInt8(i++);
  if (t !== 10) throw new Error("not NBT: the root is not a compound");
  str();
  return payload(10) as Record<string, Nbt>;
}

export interface Schematic {
  width: number; height: number; length: number;
  /** Block states without the `minecraft:` namespace, e.g. `oak_stairs[facing=east,half=bottom,...]`. */
  palette: string[];
  /** Palette index of each cell, at x + z * width + y * width * length. */
  blocks: Uint32Array;
}

/** A Sponge schematic, version 2 (palette and varint data at the root) or 3 (under Schematic.Blocks). */
export function parseSchematic(raw: Buffer): Schematic {
  let root = readNbt(raw) as Record<string, Nbt>;
  if (root.Schematic) root = root.Schematic as Record<string, Nbt>;
  const blocksTag = root.Blocks as Record<string, Nbt> | undefined;
  const pal = (blocksTag?.Palette ?? root.Palette) as Record<string, number> | undefined;
  const data = (blocksTag?.Data ?? root.BlockData) as Buffer | undefined;
  if (!pal || !data) throw new Error(`not a Sponge schematic (version ${String(root.Version)}): no block palette or data`);
  const [width, height, length] = [root.Width, root.Height, root.Length].map((v) => Number(v) & 0xffff);
  const palette: string[] = [];
  for (const [k, v] of Object.entries(pal)) palette[v] = k.replace(/^minecraft:/, "");
  for (let k = 0; k < palette.length; k++) palette[k] ??= "air";
  const n = width * height * length, blocks = new Uint32Array(n);
  let v = 0, shift = 0, at = 0;
  for (let k = 0; k < data.length && at < n; k++) {
    v |= (data[k] & 0x7f) << shift;
    if (data[k] & 0x80) { shift += 7; continue; }
    blocks[at++] = v;
    v = 0; shift = 0;
  }
  if (at < n) throw new Error(`schematic data holds ${at} blocks, not ${n}`);
  return { width, height, length, palette, blocks };
}

export const schematicsDir = (): string => join(simHome(), "schematics");

const loaded = new Map<string, { schematic: Schematic; sha256: string }>();

/** A schematic by its name in SIM_HOME/schematics (or a path), and its file's sha256: a run names the exact build. */
export function loadSchematic(file: string): { schematic: Schematic; sha256: string } {
  const path = resolve(schematicsDir(), file);
  const cached = loaded.get(path);
  if (cached) return cached;
  const raw = readFileSync(path);
  const out = { schematic: parseSchematic(raw), sha256: createHash("sha256").update(raw).digest("hex") };
  loaded.set(path, out);
  return out;
}

/** A block state's id alone: `oak_door[half=upper]` → `oak_door`. */
export const blockName = (state: string): string => state.split("[")[0];

export const isAir = (name: string): boolean => name === "air" || name === "cave_air" || name === "void_air";

const PASSABLE = ["carpet", "torch", "sign", "button", "lever", "pressure_plate", "flower", "grass", "fern", "sapling",
  "rail", "vine", "lichen", "banner", "string", "tripwire", "redstone_wire", "coral_fan", "candle", "dandelion", "poppy",
  "orchid", "allium", "bluet", "tulip", "daisy", "cornflower", "lily_of", "rose", "bush", "wheat", "carrots", "potatoes",
  "beetroots", "seagrass", "kelp", "head", "skull", "frame", "petals", "ladder", "cobweb", "snow"];

/** Something a body walks through: air, a torch, a carpet, a plant (a door is neither passable nor solid). */
export function isPassable(name: string): boolean {
  if (isAir(name) || name === "light") return true;
  if (name.includes("lantern") || name.includes("lamp") || name.endsWith("_block")) return false;
  return PASSABLE.some((k) => name.includes(k));
}

export const isDoor = (name: string): boolean => (name.endsWith("_door") && !name.includes("trapdoor")) || name.endsWith("fence_gate");

/**
 * A block as a schematic building places it: doors and fence gates left out, so a doorway is an opening.
 * Walks neither open doors nor pass open ones: Mineflayer's movement stalls in the doorway of an open door,
 * a hand's breadth from its panel, and a door closes again when someone steps off a pressure plate beside
 * it or when it was saved powered with no redstone left to power it (the campus, 2026-12-19).
 */
export const forWalking = (state: string): string => isDoor(blockName(state)) ? "air" : state;
