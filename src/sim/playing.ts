/**
 * Whether people are in a run on this machine now: SIM_HOME/playing holds the process of each such run. The game comes
 * first then: `pnpm mc:with` asks for more free RAM before it starts another server, and `pnpm gpu:status` says so.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { env, simHome } from "../env.js";

const dir = (home: string) => join(home, "playing");

/** Notes that people are in this process's run; returns what takes the note away. */
export function holdPlaying(home = simHome()): () => void {
  const note = join(dir(home), String(process.pid));
  mkdirSync(dir(home), { recursive: true });
  writeFileSync(note, "");
  return () => rmSync(note, { force: true });
}

/** The processes of the runs people are in; a note left by a dead run counts for nothing. */
export function playing(home = simHome()): number[] {
  return existsSync(dir(home)) ? readdirSync(dir(home)).filter((p) => existsSync(`/proc/${p}`)).map(Number) : [];
}

/** The programs using the most memory, in plain words. */
function biggest(): string {
  const read = (pid: string, file: string) => { try { return readFileSync(`/proc/${pid}/${file}`, "utf8"); } catch { return ""; } };
  return readdirSync("/proc").filter((p) => /^\d+$/.test(p))
    .map((p) => ({ name: read(p, "comm").trim(), mb: Number(/^VmRSS:\s+(\d+)/m.exec(read(p, "status"))?.[1] ?? 0) / 1024 }))
    .sort((a, b) => b.mb - a.mb).slice(0, 3).map((p) => `${p.name} ${(p.mb / 1024).toFixed(1)} GB`).join(", ");
}

/**
 * Refuses to open a game for people without the RAM for it: short of memory, the server stops for many seconds and people
 * are dropped, and Linux killed Docker and the desktop with other jobs beside it (2026-12-29).
 */
export function roomToPlay(meminfo = () => existsSync("/proc/meminfo") ? readFileSync("/proc/meminfo", "utf8") : ""): void {
  const need = Number(env("SIM_PEOPLE_RAM_MB", "6000")), free = Number(/^MemAvailable:\s+(\d+)/m.exec(meminfo())?.[1] ?? Infinity) / 1024;
  if (!Number.isFinite(need)) throw new Error("SIM_PEOPLE_RAM_MB is a number of MB");
  if (free < need) throw new Error(`too little memory for a game with people: ${Math.round(free)} MB free of the ${need} it wants (SIM_PEOPLE_RAM_MB). Using the most: ${biggest()}`);
}
