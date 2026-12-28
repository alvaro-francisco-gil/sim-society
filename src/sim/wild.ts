/**
 * The open world (docs/wild.md): people on natural land, left to themselves, under Minecraft's own hunger, nights and
 * weather. We decide nature and nothing else: how long the run lasts in Minecraft days, no monsters, and that a death is
 * final. What each does is theirs. Minecraft only: the text twin has no land.
 */
import { z } from "zod";
import type { ActionName } from "../agent/actions.js";
import { DAY_TICKS } from "../world/wild.js";
import type { RunLog } from "./log.js";

export const Wild = z.object({
  /** The run ends at sunrise after this many Minecraft days, or as budget.seconds are spent. A day lasts 20 minutes, about 11 when everyone sleeps. */
  days: z.number().int().min(1).max(100),
});
export type Wild = z.infer<typeof Wild>;

/** Actions only the open world has, and what a body must be able to do to live in it. */
export const WILD_ACTIONS: readonly ActionName[] = ["explore", "hunt", "plant", "build", "dig", "sleep"];

/** What an open-world scenario may not be combined with, and what it needs. */
export function wildProblems(s: { wild?: Wild; actions?: readonly ActionName[]; spread?: unknown; humans: readonly string[] } & Record<string, unknown>): string[] {
  if (!s.wild) return (s.actions ?? []).filter((a) => WILD_ACTIONS.includes(a)).map((a) => `${a} belongs to the open world: the scenario needs wild`);
  const out = ["teach", "commons", "diffusion", "chain", "course", "battery", "days", "institution", "project", "exam", "hunger", "grounds", "buildings"]
    .filter((k) => s[k]).map((k) => `${k} is not combined with the open world yet`);
  if (!s.actions) out.push("an open-world scenario names its actions");
  if (!s.spread) out.push("an open-world scenario says where people arrive (spread)");
  if (s.humans.length) out.push("people do not join the open world yet");
  return out;
}

/** Nature's settings: hunger that can kill (it stops short of it below hard), days and weather that pass, and no monsters. */
const NATURE: Readonly<Record<string, string>> = {
  doMobSpawning: "false", doDaylightCycle: "true", doWeatherCycle: "true", doInsomnia: "false", doPatrolSpawning: "false", doTraderSpawning: "false",
  naturalRegeneration: "true", keepInventory: "false", playersSleepingPercentage: "100", showDeathMessages: "true",
};

/** Sets nature going; returns what puts the server back as it was. */
export function setNature(rcon: (c: string) => string, log: RunLog): () => void {
  const back: string[] = ["difficulty peaceful"];
  const run = (c: string) => log.event({ type: "setup", command: c, output: rcon(c) });
  for (const [rule, value] of Object.entries(NATURE)) {
    const was = /: (\S+)\s*$/.exec(rcon(`gamerule ${rule}`))?.[1];
    if (was !== undefined && was !== value) back.push(`gamerule ${rule} ${was}`);
    run(`gamerule ${rule} ${value}`);
  }
  // The monsters of an easier hour: none is left by peaceful, and none spawns after it.
  run("difficulty peaceful");
  run("difficulty hard");
  return () => { for (const c of back) rcon(c); };
}

/** One body as the days are kept: what the server tells of it. */
export interface Living { name: string; health(): number; food(): number; onDeath(f: (cause: string) => void): void; quit(): void }

/**
 * Keeps the days and the dead. Each sunrise is logged with who is alive and how they fare; one who dies is logged with the
 * cause and leaves the run (`removed`) for good; when the days are over, or nobody is left, everyone stops.
 * time: Minecraft's ticks since its first sunrise, which jump when a night is slept through. The dead leave the server:
 * it would wait for them to lie down before it skips a night.
 */
export function keepDays(w: Wild, o: { people: readonly Living[]; removed: Set<string>; time: () => number; log: RunLog; every: (ms: number, f: () => void) => () => void }): () => void {
  const alive = new Map(o.people.map((p) => [p.name, p]));
  const start = Math.floor(o.time() / DAY_TICKS);
  let day = 1;
  const state = () => Object.fromEntries([...alive].map(([n, p]) => [n, { health: Math.round(p.health()), food: p.food() }]));
  o.log.event({ type: "world", wild: "day", day, people: state() });
  for (const p of o.people) p.onDeath((cause) => {
    if (!alive.delete(p.name)) return;
    o.removed.add(p.name);
    o.log.event({ type: "world", wild: "death", agent: p.name, day, cause });
    p.quit();
  });
  return o.every(1000, () => {
    const now = Math.floor(o.time() / DAY_TICKS) - start + 1;
    if (now <= day || day > w.days) return;
    day = now;
    if (day <= w.days) { o.log.event({ type: "world", wild: "day", day, people: state() }); return; }
    o.log.event({ type: "world", wild: "over", days: w.days, people: state() });
    for (const n of alive.keys()) o.removed.add(n);
  });
}
