/**
 * Whether people are in a run on this machine now: SIM_HOME/playing holds the process of each such run. The game comes
 * first then: `pnpm mc:with` asks for more free RAM before it starts another server, and `pnpm gpu:status` says so.
 */
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { simHome } from "../env.js";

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
