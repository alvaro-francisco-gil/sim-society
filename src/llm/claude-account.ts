import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { simHome } from "../env.js";

/**
 * Which Claude subscription a test spends, and whether it may (AGENTS.md, "Hard stops"; Álvaro, 2026-12-29). A
 * subscription's week is a budget spent evenly: what lies unused at its reset is lost, so a test may take from one that is
 * far behind that pace, and the furthest behind goes first. The rule is Ghostaff's (`spareOf`, ghostaff-ai/app
 * apps/engine/src/spareCredit.ts), with a wider margin: people's own work comes before a village.
 */
export interface Window { used: number; resetsAt: number }
export interface Limits { fiveHour?: Window; week?: Window }

export const SPARE = {
  /** How far behind the week's even pace a subscription must be for a run to start, as a share of the week. */
  behind: 0.2,
  /** No run starts with the five-hour window this used, or the week. */
  fiveHour: 0.5, week: 0.85,
  /** And one that is going stops here, so that whoever works on the same subscription never meets its limit. */
  stopFiveHour: 0.8, stopWeek: 0.9,
} as const;
/** The only model a run may use without Álvaro's word for it. */
export const CHEAP = "haiku";
const WEEK_S = 7 * 24 * 3600;

/** What Claude Code reports of a subscription's limits beside each answer (a line of its stream-json); undefined for any other line. */
export function limitsOf(event: unknown): Limits | undefined {
  const e = event as { type?: string; rate_limit_info?: { unifiedWindows?: Record<string, { utilization?: number; resetsAt?: number }> } };
  if (e?.type !== "rate_limit_event") return undefined;
  const window = (k: string): Window | undefined => {
    const w = e.rate_limit_info?.unifiedWindows?.[k];
    return typeof w?.utilization === "number" && typeof w.resetsAt === "number" ? { used: w.utilization, resetsAt: w.resetsAt } : undefined;
  };
  return { fiveHour: window("five_hour"), week: window("seven_day") };
}

/** How far behind an even week it is (0.6: three fifths of the week lie unused that could have been spent by now). */
export function behindPace(week: Window, nowS: number): number { return 1 - (week.resetsAt - nowS) / WEEK_S - week.used; }

const pct = (n: number) => `${Math.round(n * 100)}%`;

/** Why a run may not start on this subscription now; undefined when it may. What is not known counts as no. */
export function noSpare(l: Limits | undefined, nowS: number): string | undefined {
  if (!l?.week || !l.fiveHour) return "its use could not be read";
  if (l.fiveHour.used >= SPARE.fiveHour) return `${pct(l.fiveHour.used)} of its five hours are used`;
  if (l.week.used >= SPARE.week) return `${pct(l.week.used)} of its week is used`;
  const behind = behindPace(l.week, nowS);
  return behind < SPARE.behind ? `it is ${pct(Math.abs(behind))} ${behind < 0 ? "ahead of" : "behind"} the week's pace, and a run needs ${pct(SPARE.behind)} behind` : undefined;
}

/** Why a run that is going must stop; undefined while it may go on. */
export function mustStop(l: Limits): string | undefined {
  if ((l.fiveHour?.used ?? 0) >= SPARE.stopFiveHour) return `${pct(l.fiveHour!.used)} of its five hours are used`;
  if ((l.week?.used ?? 0) >= SPARE.stopWeek) return `${pct(l.week!.used)} of its week is used`;
  return undefined;
}

export interface Account { name: string; token?: string }

/** The account furthest behind its pace among those that may be spent; an error that says why when none may. */
export function pickAccount(read: { account: Account; limits?: Limits }[], nowS: number): { account: Account; limits: Limits } {
  const looked = read.map((r) => ({ ...r, no: noSpare(r.limits, nowS) }));
  const free = looked.filter((r) => !r.no).sort((a, b) => behindPace(b.limits!.week!, nowS) - behindPace(a.limits!.week!, nowS))[0];
  if (!free) throw new Error(`no Claude subscription has use to spare: ${looked.map((r) => `${r.account.name}: ${r.no}`).join("; ") || "none is named"}`);
  return { account: free.account, limits: free.limits! };
}

/** An account of `cs` (agent-desk), by the token it keeps for it; "login" is whatever Claude Code is logged into. */
function account(name: string): Account {
  if (name === "login") return { name };
  const f = join(homedir(), ".config", "agent-desk", `${name}.json`);
  if (!/^[\w-]+$/.test(name) || !existsSync(f)) throw new Error(`there is no Claude account called ${name} on this machine (cs --accounts lists them)`);
  return { name, token: (JSON.parse(readFileSync(f, "utf8")) as { token: string }).token };
}

/** The environment Claude Code runs in: on the subscription, never an API key. */
export function claudeEnv(a?: Account): NodeJS.ProcessEnv {
  const env = { ...process.env };
  delete env.ANTHROPIC_API_KEY;
  if (a?.token) env.CLAUDE_CODE_OAUTH_TOKEN = a.token; else delete env.CLAUDE_CODE_OAUTH_TOKEN;
  return env;
}

/** Claude Code answering once and keeping nothing: no tools, no settings, no project. */
export const claudeArgs = (model: string, system: string) => [
  "-p", "--model", model, "--output-format", "stream-json", "--verbose", "--tools", "", "--setting-sources", "", "--strict-mcp-config",
  "--no-session-persistence", "--disable-slash-commands", "--system-prompt", system,
];

/** An empty working directory, so no AGENTS.md or project settings reach the agent. */
export function claudeCwd(): string { const d = join(simHome(), "claude-cwd"); mkdirSync(d, { recursive: true }); return d; }

export function eventsOf(out: string): unknown[] {
  return out.split("\n").flatMap((l) => { try { return [JSON.parse(l) as unknown]; } catch { return []; } });
}

/** One word asked of the cheapest model, for the limits that come with it. */
function readLimits(a: Account): Limits | undefined {
  const r = spawnSync("claude", claudeArgs(CHEAP, "Answer only: ok"), { cwd: claudeCwd(), env: claudeEnv(a), input: "ok", encoding: "utf8", timeout: 90_000 });
  return eventsOf(r.stdout ?? "").map(limitsOf).filter((l) => l).at(-1);
}

/** Looks at each account that may be spent and chooses; says what it chose. */
export function chooseAccount(names: readonly string[], model: string): Account {
  if (model !== CHEAP) throw new Error(`a run on Claude ${model} needs Álvaro's word first: set CLAUDE_ACCEPTED to the account they named (AGENTS.md, "Hard stops")`);
  const nowS = Date.now() / 1000, { account: a, limits } = pickAccount(names.map((n) => { const x = account(n); return { account: x, limits: readLimits(x) }; }), nowS);
  console.log(`Claude ${model} on ${a.name}: ${pct(limits.week!.used)} of the week used, ${pct(behindPace(limits.week!, nowS))} behind its pace; ${pct(limits.fiveHour!.used)} of the five hours`);
  return a;
}

/** Whether a research session may go on spending each of these accounts: undefined when it may, else why not. */
export function spareOf(names: readonly string[]): { name: string; no?: string }[] {
  const nowS = Date.now() / 1000;
  return names.map((name) => ({ name, no: noSpare(readLimits(account(name)), nowS) }));
}

/** The account a run was accepted for, whatever its use. */
export const acceptedAccount = (name: string): Account => account(name);
