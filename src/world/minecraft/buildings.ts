import minecraftData from "minecraft-data";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { Box, Cell, fillCommands, mergeCells, plannedCells } from "../buildings.js";
import { type Schematic, blockName } from "../schematic.js";

/**
 * A schematic as this server version takes it: a block id it does not know becomes air, a state it does
 * not know is dropped from the block (`grass` was renamed `short_grass` in 1.20.3). `dropped` counts the
 * cells changed, by the state the file named. Properties are put in alphabetical order, as blockState
 * reads them, so a block the world already has is not counted as a change.
 */
export function forServer(s: Schematic, version: string): { schematic: Schematic; dropped: Record<string, number> } {
  const known = minecraftData(version).blocksByName;
  const changed = new Set<number>();
  const palette = s.palette.map((state, i) => {
    const def = known[blockName(state)];
    if (!def) { changed.add(i); return "air"; }
    const props = /\[(.*)\]$/.exec(state)?.[1].split(",") ?? [];
    const kept = props.filter((p) => {
      const [k, v] = p.split("="), st = def.states?.find((q) => q.name === k);
      return !!st && (st.type === "bool" ? v === "true" || v === "false" : !st.values || st.values.includes(v));
    }).sort();
    if (kept.length < props.length) changed.add(i);
    return kept.length ? `${def.name}[${kept.join(",")}]` : def.name;
  });
  const dropped: Record<string, number> = {};
  if (changed.size) for (const b of s.blocks) if (changed.has(b)) dropped[s.palette[b]] = (dropped[s.palette[b]] ?? 0) + 1;
  return { schematic: { ...s, palette }, dropped };
}

/** A block as fill writes it: its id and its state, properties in alphabetical order, e.g. "grass_block[snowy=false]". */
export function blockState(bot: Bot, x: number, y: number, z: number): string {
  const b = bot.blockAt(new Vec3(x, y, z));
  if (!b) throw new Error(`the block at ${x} ${y} ${z} is not loaded: a building must stay near the agents`);
  const props = Object.entries(b.getProperties()).map(([k, v]) => `${k}=${String(v)}`).sort();
  return props.length ? `${b.name}[${props.join(",")}]` : b.name;
}

/** Waits for the land under the boxes to reach the bot, which takes longer than a placement's pause on a busy PC; what is still
 *  missing after `ms` is for blockState to name. */
export async function landLoaded(boxes: readonly Box[], bot: Pick<Bot, "blockAt">, ms = 30_000): Promise<void> {
  const chunks = new Map<string, Vec3>();
  for (const b of boxes) for (let x = b.x1; ; x = Math.min(x + 16, b.x2)) {
    for (let z = b.z1; ; z = Math.min(z + 16, b.z2)) {
      chunks.set(`${x >> 4} ${z >> 4}`, new Vec3(x, b.y1, z));
      if (z >= b.z2) break;
    }
    if (x >= b.x2) break;
  }
  const until = Date.now() + ms;
  while ([...chunks.values()].some((v) => !bot.blockAt(v)) && Date.now() < until) await new Promise((r) => setTimeout(r, 250));
}

/**
 * Builds the boxes (a building's plan, a zone's fence) with fill commands and returns the commands that
 * put back every block they changed, read from the world before building (block entities such as a
 * chest's contents excepted). `planned` hears those commands before the first block changes, so a build that is killed can
 * be put back.
 */
export async function raiseBoxes(boxes: readonly Box[], bot: Bot, rcon: (cmd: string) => string, planned: (undo: string[]) => void = () => {}): Promise<{ built: string[]; undo: string[] }> {
  await landLoaded(boxes, bot);
  const before: Cell[] = [];
  let n = 0;
  for (const c of plannedCells(boxes).values()) {
    const was = blockState(bot, c.x, c.y, c.z);
    if (was !== c.block) before.push({ ...c, block: was });
    if (++n % 5000 === 0) await yieldToClients();
  }
  // First every changed cell to air, then what stood there from the bottom up: grass put back under
  // a block of the build turns to dirt, and a plant put back before its ground falls off.
  const undo = [
    ...mergeCells(before.map((c) => ({ ...c, block: "air" }))).flatMap(fillCommands),
    ...mergeCells(before.filter((c) => c.block !== "air")).sort((a, b) => a.y1 - b.y1).flatMap(fillCommands),
    "kill @e[type=item]",
  ];
  planned(undo);
  const built: string[] = [];
  for (const [i, cmd] of [...boxes.flatMap(fillCommands), "kill @e[type=item]"].entries()) {
    if (i % YIELD_EVERY === YIELD_EVERY - 1) await yieldToClients();
    const out = rcon(cmd);
    if (FAILED.test(out)) {
      for (const u of undo) rcon(u);
      throw new Error(`${cmd}: ${out}`);
    }
    built.push(out);
  }
  return { built, undo };
}

/**
 * Each RCON command blocks the event loop until the server answers, and every body of a run shares it: a
 * campus build of thousands of fills on a slow server starved the bots' keepalives until the server dropped
 * three of them ("Timed out", 2026-12-20). The build lets their sockets run every few commands.
 */
const YIELD_EVERY = 16;
const yieldToClients = () => new Promise<void>((r) => setImmediate(r));

/** What the server answers a fill it did not carry out. */
const FAILED = /not loaded|Unknown|Incorrect|Too many|Expected/;
/** How long the chunks under an undo get to load. */
const LOAD_MS = 30_000;

/**
 * Runs raiseBoxes' undo with the chunks under it held loaded, so it works with nobody near (after the
 * agents left, or after a run was killed); fails if any command fails, naming the first.
 */
export function putBack(undo: readonly string[], rcon: (cmd: string) => string): void {
  const fills = undo.flatMap((c) => { const m = /^fill (-?\d+) -?\d+ (-?\d+) (-?\d+) -?\d+ (-?\d+) /.exec(c); return m ? [m.slice(1).map(Number)] : []; });
  const [x1, z1, x2, z2] = fills.reduce((a, f) => [Math.min(a[0], f[0]), Math.min(a[1], f[1]), Math.max(a[2], f[2]), Math.max(a[3], f[3])], [Infinity, Infinity, -Infinity, -Infinity]);
  const run = () => {
    const failed = undo.filter((c) => FAILED.test(rcon(c)));
    if (failed.length) throw new Error(`${failed.length} of ${undo.length} commands putting the blocks back failed, the first: ${failed[0]}`);
  };
  if (fills.length) withLoaded({ x1, z1, x2, z2 }, rcon, run); else run();
}

/** Runs `fn` with the chunks of an area held loaded (forceload), so its commands work with nobody near; released after. */
export function withLoaded<T>(a: { x1: number; z1: number; x2: number; z2: number }, rcon: (cmd: string) => string, fn: () => T): T {
  const area = `${a.x1} ${a.z1} ${a.x2} ${a.z2}`;
  rcon(`forceload add ${area}`);
  try {
    const t0 = Date.now(), pause = new Int32Array(new SharedArrayBuffer(4));
    for (let cx = Math.floor(a.x1 / 16); cx <= Math.floor(a.x2 / 16); cx++) for (let cz = Math.floor(a.z1 / 16); cz <= Math.floor(a.z2 / 16); cz++)
      while (!/passed/.test(rcon(`execute if loaded ${cx * 16} 0 ${cz * 16}`))) {
        if (Date.now() - t0 > LOAD_MS) throw new Error(`the chunk at ${cx * 16} ${cz * 16} did not load in ${LOAD_MS / 1000} s`);
        Atomics.wait(pause, 0, 0, 200);
      }
    return fn();
  } finally {
    rcon(`forceload remove ${area}`);
  }
}
