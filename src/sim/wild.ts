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
  /** Whether Minecraft's monsters come out in the dark. */
  monsters: z.boolean().default(false),
  /** Food points a day one needs for sitting still. Minecraft spends food on effort alone, so eight people who only talked
   *  were as full at sunset as at dawn, and nothing made them look for food (2026-12-29). Of a bar of 20; a loaf gives 5. */
  appetite: z.number().int().min(1).max(30).optional(),
  /** Minutes an empty stomach takes to kill one in full health. Minecraft's 80 seconds are four turns of a mind: Rosa starved
   *  while asking for a loaf that lay three blocks away (haiku-3, day 13). Kept by the kit plugin (Food.java). */
  starving: z.number().int().min(2).max(100).optional(),
  /** Minutes one who has eaten, though not their fill, takes to mend from near death to full health. Minecraft mends only those
   *  with 18 food or more, which the appetite leaves nobody: Ines lived days at 4 health of 20 (haiku-3). Kept by the kit plugin. */
  mending: z.number().int().min(2).max(400).optional(),
  /** Days between two young of a pair of cows, sheep, pigs or chickens left to themselves. Minecraft's breed only when fed by hand,
   *  and without monsters none is born wild: what two villages hunted in eight days never came back (2026-12-30). Kept by the kit plugin (Herds.java). */
  herds: z.number().min(0.1).max(30).optional(),
  /** How many times as fast as in Minecraft what is planted grows. A day is a year here, and one watered wheat plant took three. */
  growth: z.number().int().min(1).max(20).default(1),
  /** Where people settle: each group arrives around its spot (blocks from the placement centre), beside a shelter with beds
   *  and food when `shelter`. Without groups, everyone arrives at the centre, with nothing built. */
  villages: z.array(z.object({ name: z.string().regex(/^[a-z0-9-]+$/), x: z.number().int().default(0), z: z.number().int().default(0), people: z.array(z.string()).min(1).max(16), shelter: z.boolean().default(true) })).default([]),
  /** Loaves in a shelter's chest for each who settles there. Eight kept a pair of villages for nine days, and hid all that time
   *  whether they could feed themselves (haiku-two-c, 2026-12-30). */
  loaves: z.number().int().min(0).max(64).default(8),
  /** Invented facts to be found out or taught (src/world/secrets.ts): how many, drawn from the run's seed; and who knows which
   *  as the world begins, by name. */
  secrets: z.object({ count: z.number().int().min(1).max(6), seed: z.number().int().default(0), known: z.record(z.string(), z.number().int().min(1)).default({}) }).optional(),
});
export type Wild = z.infer<typeof Wild>;

/** Actions only the open world has, and what a body must be able to do to live in it. */
export const WILD_ACTIONS: readonly ActionName[] = ["explore", "hunt", "plant", "build", "dig", "look", "sleep", "breed", "milk", "hit", "combine", "raise_child"];

/** What an open-world scenario may not be combined with, and what it needs. */
export function wildProblems(s: { wild?: Wild; actions?: readonly ActionName[]; spread?: unknown; agents: readonly { name: string }[]; humans: readonly string[] } & Record<string, unknown>): string[] {
  if (!s.wild) return (s.actions ?? []).filter((a) => WILD_ACTIONS.includes(a)).map((a) => `${a} belongs to the open world: the scenario needs wild`);
  const out = ["teach", "commons", "diffusion", "chain", "course", "battery", "days", "institution", "project", "exam", "hunger", "grounds", "buildings"]
    .filter((k) => s[k]).map((k) => `${k} is not combined with the open world yet`);
  if (!s.actions) out.push("an open-world scenario names its actions");
  if (!s.spread) out.push("an open-world scenario says where people arrive (spread)");
  const names = s.agents.map((a) => a.name), placed = s.wild.villages.flatMap((v) => v.people);
  if (s.wild.villages.length) {
    for (const n of placed) if (!names.includes(n)) out.push(`${n} settles in a village but is not one of the people`);
    if (new Set(placed).size !== placed.length) out.push("someone settles in two villages");
    if (names.some((n) => !placed.includes(n))) out.push(`${names.filter((n) => !placed.includes(n)).join(", ")} settle nowhere`);
  }
  for (const [n, k] of Object.entries(s.wild.secrets?.known ?? {})) if (!names.includes(n) || k > s.wild.secrets!.count) out.push(`${n} cannot know secret ${k}`);
  if (s.actions?.includes("combine") && !s.wild.secrets) out.push("combine needs secrets to find");
  return out;
}

/** Nature's settings: hunger that can kill (it stops short of it below hard), days and weather that pass, and no monsters but
 *  where a scenario wants them. Without them Minecraft lets no animal be born wild either: `herds` does. */
const NATURE: Readonly<Record<string, string>> = {
  doMobSpawning: "false", doDaylightCycle: "true", doWeatherCycle: "true", doInsomnia: "false", doPatrolSpawning: "false", doTraderSpawning: "false",
  naturalRegeneration: "true", keepInventory: "false", playersSleepingPercentage: "100", showDeathMessages: "true",
};

/**
 * Sets nature going; returns what puts the server back as it was. A world that goes on is not made peaceful first, not for a
 * moment: that fills every food bar, and in haiku-3 each sunrise fed those a night had left hungry, for twelve days (2026-12-29).
 */
export function setNature(rcon: (c: string) => string, log: RunLog, { monsters = false, starving, mending, herds, growth = 1, goesOn = false }: Partial<Pick<Wild, "monsters" | "starving" | "mending" | "herds" | "growth">> & { goesOn?: boolean } = {}): () => void {
  const back: string[] = ["difficulty peaceful"];
  const run = (c: string) => log.event({ type: "setup", command: c, output: rcon(c) });
  for (const [rule, value] of Object.entries({ ...NATURE, doMobSpawning: String(monsters), randomTickSpeed: String(RANDOM_TICKS * growth) })) {
    const was = /: (\S+)\s*$/.exec(rcon(`gamerule ${rule}`))?.[1];
    if (was !== undefined && was !== value) back.push(`gamerule ${rule} ${was}`);
    run(`gamerule ${rule} ${value}`);
  }
  // The monsters of an easier hour: none is left by peaceful, and none spawns after it.
  if (!goesOn) run("difficulty peaceful");
  run("difficulty hard");
  const paces = { starving: starving && secondsAPoint(starving), mending: mending && secondsAPoint(mending), herds: herds && Math.round(herds * DAY_TICKS) };
  for (const [what, pace] of Object.entries(paces)) {
    if (!pace) continue;
    const c = `simkit ${what} ${pace}`, out = rcon(c).trim();
    log.event({ type: "setup", command: c, output: out });
    back.push(`simkit ${what} -`);
    if (out !== "ok") { for (const b of back) rcon(b); throw new Error(`${what} at a scenario's pace needs the kit plugin (pnpm mc:up builds it): ${out}`); }
  }
  return () => { for (const c of back) rcon(c); };
}

/** Minecraft's own pace of growing things (the gamerule randomTickSpeed). */
const RANDOM_TICKS = 3;

/** How many seconds each of the 20 points of health takes, of so many minutes for them all. */
const secondsAPoint = (minutes: number): number => minutes * 3;

/** The hunger effect takes a tenth of a point of exhaustion a second, and four make a food point: how long it lasts of each
 *  minute of a day of 20, for so many points a day. */
export const appetiteSeconds = (points: number): number => points * 2;

/** The share of those in bed that skips a night: every agent alive, and none of the people playing, who may stay up. */
export const sleepingShare = (agents: number, people: number): number => agents ? Math.floor((100 * agents) / (agents + people)) : 100;

/** Marks a person as having arrived in this world: kept with them in the saved world, so they arrive once. */
export const ARRIVED = "sim-arrived";

/**
 * People playing in the open world come and go as they like: each is looked for every few seconds, and one here for the
 * first time arrives at `door` with nothing, and comes back there after a death. Theirs is not final, as an agent's is.
 */
export function welcomePeople(o: {
  online: () => string[]; agentsAlive: () => number; door: () => { x: number; y: number; z: number };
  rcon: (c: string) => string; log: RunLog; every: (ms: number, f: () => void) => () => void;
  came?: (name: string) => void; left?: (name: string) => void; looked?: (online: string[]) => void;
}): () => void {
  let share: number | undefined, here = new Set<string>();
  const look = () => {
    const online = o.online();
    o.looked?.(online);
    for (const p of here) if (!online.includes(p)) o.left?.(p);
    for (const p of online.filter((n) => !here.has(n))) {
      o.came?.(p);
      const known = o.rcon(`tag ${p} list`).includes(ARRIVED);
      if (!known) {
        const { x, y, z } = o.door(), at = `${Math.floor(x)} ${Math.floor(y)} ${Math.floor(z)}`;
        for (const c of [`gamemode survival ${p}`, `clear ${p}`, `tp ${p} ${at}`, `spawnpoint ${p} ${at}`, `tag ${p} add ${ARRIVED}`]) o.log.event({ type: "setup", command: c, output: o.rcon(c) });
      }
      o.log.event({ type: "world", wild: known ? "back" : "arrives", agent: p, human: true });
      o.rcon(`tellraw ${p} ${JSON.stringify({ text: "[World] This is an open world: gather, build and eat to live. The people here hear you when you are near; just type in chat. If you die, you come back by the shelter.", color: "gold" })}`);
    }
    here = new Set(online);
    const now = sleepingShare(o.agentsAlive(), online.length);
    if (now !== share) { o.rcon(`gamerule playersSleepingPercentage ${now}`); share = now; }
  };
  look();
  const stop = o.every(2000, look);
  return () => { stop(); o.rcon(`gamerule playersSleepingPercentage ${NATURE.playersSleepingPercentage}`); };
}

/** One body as the days are kept: what the server tells of it. */
export interface Living { name: string; health(): number; food(): number; onDeath(f: (cause: string) => void): void; quit(): void }

/**
 * Keeps the days and the dead. A day is counted from the world's own first sunrise, so a world gone on with goes on counting.
 * Each sunrise is logged with who is alive and how they fare, and `morning` does what it brings. One who dies is logged with
 * the cause, leaves the run (`removed`) for good, and leaves the server: it would wait for them to lie down before it skips
 * a night. When the days are over, or nobody is left, everyone stops.
 * Where people play too, `fell` takes a death that is not final: nobody is removed. `sunrise` comes before all else a new day
 * brings, the last one included; `enough` ends the days at a sunrise before the last; `save` keeps what was lived so far.
 * time: Minecraft's ticks since its first sunrise, which jump when a night is slept through.
 */
export function keepDays(w: Pick<Wild, "days">, o: {
  people: readonly Living[]; removed: Set<string>; time: () => number; log: RunLog; every: (ms: number, f: () => void) => () => void;
  morning?: (day: number) => void; died?: (name: string, day: number, cause: string) => string | void;
  fell?: (name: string, day: number, cause: string) => void; sunrise?: () => void; enough?: () => boolean; save?: (day: number) => void;
}): { stop(): void; day(): number } {
  const alive = new Map(o.people.map((p) => [p.name, p]));
  const today = () => Math.floor(o.time() / DAY_TICKS) + 1;
  const first = today(), last = first + w.days - 1;
  let day = first, over = false;
  const state = () => Object.fromEntries([...alive].map(([n, p]) => [n, { health: Math.round(p.health()), food: p.food() }]));
  for (const p of o.people) p.onDeath((said) => {
    if (o.fell) { if (!over) { o.log.event({ type: "world", wild: "fell", agent: p.name, day, cause: said }); o.fell(p.name, day, said); } return; }
    if (!alive.delete(p.name)) return;
    o.removed.add(p.name);
    const cause = o.died?.(p.name, day, said) || said;
    o.log.event({ type: "world", wild: "death", agent: p.name, day, cause });
    p.quit();
  });
  o.log.event({ type: "world", wild: "day", day, people: state() });
  o.morning?.(day);
  const stop = o.every(1000, () => {
    if (over || today() <= day) return;
    day = today();
    o.sunrise?.();
    if (day <= last && !o.enough?.()) { o.log.event({ type: "world", wild: "day", day, people: state() }); o.save?.(day); o.morning?.(day); return; }
    over = true;
    o.log.event({ type: "world", wild: "over", day: day - 1, days: day - first, people: state() });
    for (const n of alive.keys()) o.removed.add(n);
  });
  return { stop, day: () => day };
}
