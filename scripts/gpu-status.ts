/**
 * `pnpm gpu:status`: who is using this machine's shared pieces, for a person deciding whether to
 * start a job. It shows who holds (and who waits for) SIM_HOME's gpu.lock and server.lock, with
 * their command lines and child processes; what is on the GPU; whether vLLM is serving and which
 * model and adapters; and the RAM free. Reads /proc, nvidia-smi and the vLLM API: no root needed.
 * The lock convention is in AGENTS.md ("Sharing the machine").
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { playing } from "../src/sim/playing.js";

export interface LockEntry { pid: number; inode: number; waiting: boolean }

/**
 * The flock entries of /proc/locks; `waiting` marks a process blocked on the lock (the `->` lines).
 * Matched to a file by inode alone: on btrfs the device /proc/locks names is not the one stat gives.
 */
export function parseLocks(text: string): LockEntry[] {
  const out: LockEntry[] = [];
  for (const line of text.split("\n")) {
    const m = /^\d+:\s+(->\s+)?FLOCK\s+\S+\s+\S+\s+(\d+)\s+[0-9a-f]+:[0-9a-f]+:(\d+)/.exec(line);
    if (m) out.push({ waiting: !!m[1], pid: Number(m[2]), inode: Number(m[3]) });
  }
  return out;
}

/** The port a `vllm serve` command line listens on, or undefined if it is not one. */
export function vllmPort(argv: string[]): number | undefined {
  const at = argv.findIndex((a, i) => a === "serve" && /(^|\/)vllm$/.test(argv[i - 1] ?? ""));
  if (at < 0) return undefined;
  const p = argv.findIndex((a) => a === "--port" || a.startsWith("--port="));
  if (p < 0) return 8000;
  return Number(argv[p].includes("=") ? argv[p].split("=")[1] : argv[p + 1]);
}

/** One line per model a vLLM server offers: the base model, and each LoRA adapter with its base. */
export function describeModels(body: { data?: { id: string; root?: string; parent?: string | null }[] }): string[] {
  return (body.data ?? []).map((m) => (m.parent ? `adapter ${m.id} (on ${m.parent})` : `model ${m.id}`));
}

const argvOf = (pid: number): string[] => {
  try { return readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0").filter(Boolean); } catch { return []; }
};
const short = (s: string, n = 150) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
const cmd = (pid: number) => short(argvOf(pid).join(" ") || "(gone or not readable)");

function pids(): number[] {
  return readdirSync("/proc").filter((d) => /^\d+$/.test(d)).map(Number);
}

function children(): Map<number, number[]> {
  const kids = new Map<number, number[]>();
  for (const pid of pids()) {
    try {
      const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
      const ppid = Number(stat.slice(stat.lastIndexOf(")") + 2).split(" ")[1]);
      kids.set(ppid, [...(kids.get(ppid) ?? []), pid]);
    } catch { /* the process ended while we looked */ }
  }
  return kids;
}

function tree(pid: number, kids: Map<number, number[]>, depth = 1, max = 12): string[] {
  const lines: string[] = [];
  for (const k of kids.get(pid) ?? []) {
    if (lines.length >= max) { lines.push(`${"  ".repeat(depth + 1)}…`); break; }
    lines.push(`${"  ".repeat(depth + 1)}└ ${k}  ${cmd(k)}`, ...tree(k, kids, depth + 1, max - lines.length - 1));
  }
  return lines;
}

/** A lock for each research server there has been (src/world/minecraft/which.ts). */
function serverLocks(home: string): [string, string][] {
  const more = existsSync(home) ? readdirSync(home).filter((f) => /^server-\d\.lock$/.test(f)).sort() : [];
  return [["server.lock", "the Minecraft research server"], ...more.map((f): [string, string] => [f, `research server ${f.replace(/\D/g, "")}`])];
}

function locks(home: string, kids: Map<number, number[]>): string[] {
  const entries = parseLocks(readFileSync("/proc/locks", "utf8"));
  const out: string[] = [];
  for (const [name, what] of [["gpu.lock", "anything that loads a model on the GPU"], ...serverLocks(home)]) {
    const path = join(home, name);
    if (!existsSync(path)) { out.push(`${name} (${what}): free (no file yet)`); continue; }
    const ino = statSync(path).ino;
    const on = entries.filter((e) => e.inode === ino);
    const held = on.filter((e) => !e.waiting), waiting = on.filter((e) => e.waiting);
    out.push(`${name} (${what}): ${held.length ? "HELD" : "free"}${waiting.length ? `, ${waiting.length} waiting` : ""}`);
    for (const e of held) out.push(`  held by ${e.pid}  ${cmd(e.pid)}`, ...tree(e.pid, kids));
    for (const e of waiting) out.push(`  waiting ${e.pid}  ${cmd(e.pid)}`);
  }
  return out;
}

function gpu(): string[] {
  const q = (args: string[]) => execFileSync("nvidia-smi", args, { encoding: "utf8", timeout: 10_000 }).trim();
  try {
    const out = q(["--query-gpu=name,memory.used,memory.total,utilization.gpu", "--format=csv,noheader,nounits"]).split("\n").map((l) => {
      const [name, used, total, util] = l.split(", ");
      return `${name}: ${used} of ${total} MiB used, ${util}% busy`;
    });
    const apps = q(["--query-compute-apps=pid,used_memory", "--format=csv,noheader,nounits"]).split("\n").filter(Boolean);
    if (!apps.length) out.push("  no compute processes (the desktop's own use is not listed)");
    for (const a of apps) {
      const [pid, mem] = a.split(", ");
      out.push(`  ${pid}  ${mem} MiB  ${cmd(Number(pid))}`);
    }
    return out;
  } catch (e) {
    return [`nvidia-smi failed: ${(e as Error).message.split("\n")[0]}`];
  }
}

async function vllm(): Promise<string[]> {
  const servers = new Map<number, number | undefined>();
  for (const pid of pids()) {
    const port = vllmPort(argvOf(pid));
    if (port !== undefined && !servers.has(port)) servers.set(port, pid);
  }
  const base = process.env.LLM_BASE_URL ?? "http://127.0.0.1:8000/v1";
  const urls = new Map<string, number | undefined>([...servers].map(([port, pid]) => [`http://127.0.0.1:${port}/v1`, pid]));
  if (!urls.has(base)) urls.set(base, undefined);
  const out: string[] = [];
  for (const [url, pid] of urls) {
    try {
      const r = await fetch(`${url}/models`, { signal: AbortSignal.timeout(3000) });
      const models = describeModels(await r.json() as Parameters<typeof describeModels>[0]);
      out.push(`${url}: serving${pid ? ` (process ${pid})` : ""}`, ...models.map((m) => `  ${m}`));
    } catch {
      out.push(`${url}: ${pid ? `process ${pid} is up but not answering yet (loading?)` : "not serving"}`);
    }
  }
  return out;
}

function ram(): string[] {
  const m = Object.fromEntries(readFileSync("/proc/meminfo", "utf8").trim().split("\n").map((l) => {
    const [k, v] = l.split(/:\s+/);
    return [k, Number.parseInt(v) / 2 ** 20];
  }));
  const g = (x: number) => `${x.toFixed(1)} GB`;
  return [`${g(m.MemAvailable)} available of ${g(m.MemTotal)}; swap ${g(m.SwapTotal - m.SwapFree)} used of ${g(m.SwapTotal)}`];
}

async function main(): Promise<void> {
  const home = (process.env.SIM_HOME ?? "~/.cache/sim-society").replace(/^~(?=\/|$)/, homedir());
  const kids = children();
  const section = (title: string, lines: string[]) => console.log(`${title}\n${lines.map((l) => `  ${l}`).join("\n")}\n`);
  const people = playing(home);
  if (people.length) section("People are playing: their game comes first", people.map((p) => `${p}  ${cmd(p)}`));
  section(`Locks (${home})`, locks(home, kids));
  section("GPU", gpu());
  section("vLLM", await vllm());
  section("RAM", ram());
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) main();
