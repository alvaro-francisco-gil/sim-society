/**
 * How smooth the game is for people on a Switch, noted through the run so that lag can be told apart afterwards: the way to
 * the Switch (there and back, what waits to be sent) and the server's own ticks, which fall behind beyond 50 ms each.
 */
import { readFileSync } from "node:fs";
import type { Connection } from "../world/minecraft/gateway.js";
import type { RunLog } from "./log.js";

export interface Smoothness { tickMs?: { average: number; worst: number }; connections: Connection[];
  /** The share of the last ten seconds, in %, that something on this PC waited for memory. */
  shortOfMemory?: number }

/** Paper's `mspt`: the average and the longest tick of the last ten seconds. */
export function parseTicks(out: string): Smoothness["tickMs"] {
  const spans = [...out.replace(/\u001b\[[0-9;]*m|§./g, "").matchAll(/([\d.]+)\/([\d.]+)\/([\d.]+)/g)];
  return spans.length < 2 ? undefined : { average: Number(spans[1][1]), worst: Number(spans[1][3]) };
}

/** Linux's `/proc/pressure/memory`; undefined where there is none. */
export function memoryWait(read = () => readFileSync("/proc/pressure/memory", "utf8")): number | undefined {
  try { return Number(/^some avg10=([\d.]+)/m.exec(read())![1]); } catch { return undefined; }
}

/** A tick this long is felt: what one does in the game waits for it. */
const FREEZE_MS = 500;

const middle = (ns: number[]): number => [...ns].sort((a, b) => a - b)[Math.floor(ns.length / 2)];

/** A line for each person, and one for the server, in plain words. */
export function smoothnessWords(seen: readonly Smoothness[]): string[] {
  const by = new Map<string, Connection[]>();
  for (const c of seen.flatMap((s) => s.connections)) by.set(c.player, [...by.get(c.player) ?? [], c]);
  const ticks = seen.flatMap((s) => s.tickMs ?? []);
  // Each look covers the ten seconds since the last one.
  const froze = ticks.map((t) => t.worst).filter((ms) => ms >= FREEZE_MS);
  const short = Math.max(0, ...seen.map((s) => s.shortOfMemory ?? 0));
  return [
    ...[...by].map(([p, cs]) => `${p}: ${middle(cs.map((c) => c.ms))} ms there and back as a rule, ${Math.max(...cs.map((c) => c.ms))} at worst; up to ${Math.round(Math.max(...cs.map((c) => c.queuedBytes)) / 1024)} KiB waiting to be sent; ${cs.at(-1)!.timeouts} timeouts`),
    ...(froze.length ? [`the server froze ${froze.length === 1 ? "once" : `${froze.length} times`}, for up to ${(Math.max(...froze) / 1000).toFixed(1)} s: what it was doing is in its log (over 2 s) and gc.log`] : []),
    ...(short >= 20 ? [`this PC ran short of memory: up to ${Math.round(short)}% of the time something waited for it, and the game with it`] : []),
    ...(ticks.length ? [`the server: ${middle(ticks.map((t) => t.average))} ms a tick as a rule, ${Math.max(...ticks.map((t) => t.worst))} at worst (it keeps up below 50)`] : []),
  ];
}

/** Looks every so often until stopped; returns the lines above, which it also logs. A look that fails is logged, and the game goes on. */
export function watchSmoothness(o: {
  connections: () => Promise<Connection[]>; rcon: (c: string) => string; log: RunLog; every: (ms: number, f: () => void) => () => void;
}): () => string[] {
  const seen: Smoothness[] = [];
  let busy = false;
  const look = async () => {
    if (busy) return;
    busy = true;
    try {
      const now = { tickMs: parseTicks(o.rcon("mspt")), connections: await o.connections(), shortOfMemory: memoryWait() };
      seen.push(now);
      o.log.event({ type: "smoothness", ...now });
    } catch (e) {
      o.log.event({ type: "error", where: "smoothness", message: (e as Error).message });
    } finally { busy = false; }
  };
  const stop = o.every(10_000, () => void look());
  return () => { stop(); return smoothnessWords(seen); };
}
