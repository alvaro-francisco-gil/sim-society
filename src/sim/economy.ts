/**
 * Incentives and an economy: a currency each agent holds, earned by rules the engine applies to what
 * the world grades (a test laid on a pad, a student's gain, a phase taken part in), paid between agents
 * with `pay`, and spent at the World's shop with `buy`. Every payout is computed from the run's own
 * events, never from what an agent says. Engine-side, so it is the same in Minecraft and the text twin.
 * Docs: docs/economy.md.
 */
import { existsSync, readFileSync } from "node:fs";
import { z } from "zod";
import { scoreTest } from "../judge/metrics.js";
import type { RunEvent, RunLog } from "./log.js";
import type { ActionResult } from "./run.js";

const names = z.array(z.string()).min(1).optional();

/** What earns the currency. agents: who it applies to (all agents when absent). */
export const EarnRule = z.discriminatedUnion("kind", [
  /** A wage for taking part in a phase: amount per phase, or perMinute of the phase's length.
   *  Paid as the phase starts. phases: which (all but exams when absent); a run without phases is one. */
  z.object({ kind: z.literal("wage"), agents: names, phases: names, amount: z.number().int().min(0).default(0), perMinute: z.number().int().min(0).default(0) }),
  /** For a test laid on a pad (the teach task's pre/post tests, a diffusion's test): perSlot for each
   *  slot right, or only for each slot above what guessing gets (aboveChance); exact for a whole
   *  pattern right. tests: which ("pre", "post", "diffusion"); all when absent. */
  z.object({
    kind: z.literal("test"), agents: names, tests: z.array(z.enum(["pre", "post", "diffusion"])).optional(),
    perSlot: z.number().int().min(0).default(0), aboveChance: z.boolean().default(false), exact: z.number().int().min(0).default(0),
  }),
  /** For a teacher: perSlot for every slot a student gained from pre- to post-test (losses count
   *  nothing), summed over the students. agents: the teachers paid (the task's teacher when absent). */
  z.object({ kind: z.literal("gain"), agents: names, perSlot: z.number().int().min(1) }),
  /** For a team project done (src/sim/project.ts): amount to every member of the team, each quest it finishes. */
  z.object({ kind: z.literal("project"), agents: names, amount: z.number().int().min(1) }),
]);
export type EarnRule = z.infer<typeof EarnRule>;

export const Economy = z.object({
  /** The currency's name, as agents see it. */
  currency: z.string().regex(/^[a-z ]{2,20}$/).default("coins"),
  /** What each agent holds at the start: one amount for all, or per agent (others start at 0). */
  start: z.union([z.number().int().min(0), z.record(z.string(), z.number().int().min(0))]).default(0),
  earn: z.array(EarnRule).default([]),
  /** The pay action: agents hand currency to each other. Within radius blocks (any distance when absent). */
  pay: z.object({ radius: z.number().positive().optional() }).optional(),
  /** What the World sells with the buy action. text goes into the buyer's notebook (or is told in
   *  the reply when it has none); "{skill}" stands for the run's skill in words (teach or diffusion). */
  shop: z.array(z.object({
    item: z.string().regex(/^[a-z][a-z-]{1,24}$/), price: z.number().int().min(1), text: z.string().min(1),
    /** Each agent may buy it this many times (once when absent). */
    limit: z.number().int().min(1).default(1),
    /** With hunger, the food item it hands the buyer, eaten as Minecraft eats (src/sim/hunger.ts). */
    food: z.string().regex(/^[a-z_]{2,30}$/).optional(),
  })).default([]),
});
export type Economy = z.infer<typeof Economy>;

/** Checks an economy against its scenario; returns the problems. */
export function economyProblems(e: Economy, agents: string[], ctx: { teach?: boolean; teacher?: string; diffusion?: boolean; phases?: boolean; project?: boolean }): string[] {
  const out: string[] = [];
  const known = (list: string[] | undefined, what: string) => { for (const n of list ?? []) if (!agents.includes(n)) out.push(`${what}: ${n} is not one of the players`); };
  if (typeof e.start === "object") known(Object.keys(e.start), "start");
  for (const r of e.earn) {
    known(r.agents, `earn ${r.kind}`);
    if (r.kind === "gain" && !ctx.teach) out.push("earn gain needs a teach-skill task (pre- and post-tests)");
    if (r.kind === "gain" && !r.agents && !ctx.teacher) out.push("earn gain without agents pays the task's teacher, and this task has none");
    if (r.kind === "test" && !ctx.teach && !ctx.diffusion) out.push("earn test needs a teach-skill task or a diffusion (a test on a pad)");
    if (r.kind === "project" && !ctx.project) out.push("earn project needs a team project (the scenario's project)");
    if (r.kind === "wage" && r.amount === 0 && r.perMinute === 0) out.push("earn wage pays nothing: set amount or perMinute");
    if (r.kind === "test" && r.perSlot === 0 && r.exact === 0) out.push("earn test pays nothing: set perSlot or exact");
  }
  if (new Set(e.shop.map((s) => s.item)).size !== e.shop.length) out.push("two shop items share a name");
  if (e.shop.some((s) => s.text.includes("{skill}")) && !ctx.teach && !ctx.diffusion) out.push("{skill} in a shop item needs a teach-skill task or a diffusion");
  return out;
}

/** The actions an economy adds to whatever a scenario or phase offers. */
export function economyActions(e: Economy): ("pay" | "buy")[] {
  return [...(e.pay ? ["pay" as const] : []), ...(e.shop.length ? ["buy" as const] : [])];
}

interface Grade { pattern: string[]; kinds: number; rule?: string; teacher?: string; students?: string[] }

/**
 * Holds every agent's balance and applies the rules. It listens to the run's log, so a payout follows
 * the event the world wrote (a test read off a pad), and writes its own events: `economy: "earn"`,
 * `"pay"`, `"buy"`, `"start"` and `"end"`, each with the balances it changed.
 */
export class Bank {
  private balances = new Map<string, number>();
  /** What each agent has not yet been told: paid by someone, earned for a test. */
  private news = new Map<string, string[]>();
  private bought = new Map<string, number>();
  private grade?: Grade;
  private pre = new Map<string, number>();
  private flows = { earned: 0, paid: 0, bought: 0 };

  constructor(readonly e: Economy, readonly agents: string[], private log: RunLog) {
    for (const a of agents) this.balances.set(a, typeof e.start === "number" ? e.start : (e.start[a] ?? 0));
    // A task writes its setup (the pattern graded against) before the run's loops start: read it back.
    if (existsSync(log.eventsPath))
      for (const line of readFileSync(log.eventsPath, "utf8").split("\n")) if (line.trim()) this.onEvent(JSON.parse(line) as RunEvent);
    log.event({ type: "world", economy: "start", currency: e.currency, balances: this.all() });
    log.listen((ev) => this.onEvent(ev));
  }

  balance(agent: string): number { return this.balances.get(agent) ?? 0; }
  all(): Record<string, number> { return Object.fromEntries(this.agents.map((a) => [a, this.balance(a)])); }
  /** As plain data, for a checkpoint. */
  state(): unknown { return { balances: this.all(), bought: Object.fromEntries(this.bought), pre: Object.fromEntries(this.pre) }; }

  /** The line an agent sees each step: what it holds, what it was paid since, what the World sells. */
  view(agent: string): string {
    const news = this.news.get(agent) ?? [];
    this.news.delete(agent);
    const shop = this.e.shop.length
      ? ` The World sells: ${this.e.shop.map((s) => `${s.item} for ${s.price}`).join(", ")} (buy action).`
      : "";
    return `You have ${this.balance(agent)} ${this.e.currency}.${news.length ? ` ${news.join(" ")}` : ""}${shop}`;
  }

  private credit(agent: string, amount: number, why: string, extra: Record<string, unknown>): void {
    if (amount <= 0 || !this.balances.has(agent)) return;
    this.balances.set(agent, this.balance(agent) + amount);
    this.flows.earned += amount;
    (this.news.get(agent) ?? this.news.set(agent, []).get(agent)!).push(`You earned ${amount} ${this.e.currency} ${why}.`);
    this.log.event({ type: "world", economy: "earn", agent, amount, why, ...extra, balance: this.balance(agent) });
  }

  private applies = (r: { agents?: string[] }, a: string) => !r.agents || r.agents.includes(a);

  private onEvent(ev: RunEvent): void {
    if (ev.type === "phase" && !ev.night) {
      const phase = String(ev.name), on = (ev.agents as string[]) ?? [];
      for (const r of this.e.earn) if (r.kind === "wage" && (r.phases ? r.phases.includes(phase) : !ev.exam))
        for (const a of on) if (this.applies(r, a)) this.credit(a, r.amount + Math.floor((r.perMinute * Number(ev.seconds)) / 60), `for taking part in ${phase}`, { rule: "wage", phase });
      return;
    }
    if (ev.type !== "world") return;
    if (ev.project === "done" && Array.isArray(ev.members)) {
      for (const r of this.e.earn) if (r.kind === "project")
        for (const a of ev.members as string[]) if (this.applies(r, a)) this.credit(a, r.amount, `because ${ev.team} showed its ${String(ev.make ?? "work").replace(/_/g, " ")} to ${ev.to}`, { rule: "project", team: ev.team, quest: ev.quest });
      return;
    }
    if ((ev.teach === "setup" || ev.diffusion === "setup") && Array.isArray(ev.pattern)) {
      this.grade = {
        pattern: ev.pattern as string[], kinds: Number(ev.kinds), rule: ev.rule as string | undefined,
        teacher: ev.teacher as string | undefined, students: ev.students as string[] | undefined,
      };
      return;
    }
    const test = ev.teach === "test" ? String(ev.test) : ev.diffusion === "test" ? "diffusion" : undefined;
    if (!test || !this.grade || !ev.agent || !Array.isArray(ev.pad)) return;
    const agent = String(ev.agent);
    const s = scoreTest(this.grade.pattern, ev.pad as string[]);
    const chanceSlots = this.grade.pattern.length / this.grade.kinds;
    for (const r of this.e.earn) {
      if (r.kind !== "test" || !this.applies(r, agent) || (r.tests && !r.tests.includes(test as "pre"))) continue;
      const slots = r.aboveChance ? Math.max(0, Math.floor(s.right - chanceSlots)) : s.right;
      const amount = slots * r.perSlot + (s.exact ? r.exact : 0);
      this.credit(agent, amount, `for your ${test === "diffusion" ? "" : `${test}-`}test (${s.right} of ${this.grade.pattern.length} slots right)`, { rule: "test", test, right: s.right });
    }
    if (test === "pre") this.pre.set(agent, s.right);
    if (test === "post" && this.pre.has(agent)) {
      const gained = Math.max(0, s.right - this.pre.get(agent)!);
      for (const r of this.e.earn) if (r.kind === "gain")
        for (const t of r.agents ?? (this.grade.teacher ? [this.grade.teacher] : []))
          this.credit(t, gained * r.perSlot, `because ${agent} gained ${gained} slot${gained === 1 ? "" : "s"} from pre- to post-test`, { rule: "gain", student: agent, gained });
    }
  }

  /** The pay action. nearby: who the payer can see, with distances (its last observation). */
  pay(from: string, to: string, amount: number, nearby: { name: string; distance: number }[]): ActionResult {
    if (!this.e.pay) return { ok: false, message: "paying is not possible here" };
    if (to === from) return { ok: false, message: "you cannot pay yourself" };
    if (!this.balances.has(to)) return { ok: false, message: `there is nobody called ${to} to pay` };
    const r = this.e.pay.radius;
    if (r !== undefined && !nearby.some((p) => p.name === to && p.distance <= r))
      return { ok: false, message: `${to} is not close enough: you must be within ${r} blocks to pay` };
    if (amount > this.balance(from)) return { ok: false, message: `you have only ${this.balance(from)} ${this.e.currency}` };
    this.balances.set(from, this.balance(from) - amount);
    this.balances.set(to, this.balance(to) + amount);
    this.flows.paid += amount;
    (this.news.get(to) ?? this.news.set(to, []).get(to)!).push(`${from} paid you ${amount} ${this.e.currency}.`);
    this.log.event({ type: "world", economy: "pay", agent: from, to, amount, balances: { [from]: this.balance(from), [to]: this.balance(to) } });
    return { ok: true, message: `you paid ${to} ${amount} ${this.e.currency}; you have ${this.balance(from)} left` };
  }

  /** The buy action: returns the result, and the text bought (for the notebook). */
  buy(agent: string, item: string): ActionResult & { text?: string } {
    const s = this.e.shop.find((x) => x.item === item);
    if (!s) return { ok: false, message: this.e.shop.length ? `the World does not sell ${item}; it sells ${this.e.shop.map((x) => x.item).join(", ")}` : "nothing is for sale here" };
    const key = `${agent}|${item}`, n = this.bought.get(key) ?? 0;
    if (n >= s.limit) return { ok: false, message: `you already bought ${item}${s.limit > 1 ? ` ${s.limit} times` : ""}; it cannot be bought again` };
    if (this.balance(agent) < s.price) return { ok: false, message: `${item} costs ${s.price} ${this.e.currency}; you have ${this.balance(agent)}` };
    const text = s.text.replace(/\{skill\}/g, this.grade?.rule ?? this.grade?.pattern.map((b, i) => `slot ${i + 1} ${b}`).join(", ") ?? "(nothing to tell)");
    this.balances.set(agent, this.balance(agent) - s.price);
    this.bought.set(key, n + 1);
    this.flows.bought++;
    this.log.event({ type: "world", economy: "buy", agent, item, price: s.price, balance: this.balance(agent) });
    return { ok: true, message: `you bought ${item} for ${s.price} ${this.e.currency}`, text };
  }

  /** Written at the end of a run: economy.json and an event, read by the runs page and the replay. */
  end(): EconomySummary & Flows {
    const sum = { ...summarise(this.e.currency, this.all()), ...this.flows };
    this.log.event({ type: "world", economy: "end", ...sum });
    this.log.writeJson("economy.json", sum);
    return sum;
  }
}

export interface EconomySummary { currency: string; balances: Record<string, number>; total: number; gini: number }
/** What moved during the run: earned from the rules, paid between agents, items bought. */
export interface Flows { earned: number; paid: number; bought: number }

function summarise(currency: string, balances: Record<string, number>): EconomySummary {
  const xs = Object.values(balances), n = xs.length, total = xs.reduce((a, b) => a + b, 0);
  let diff = 0;
  for (const a of xs) for (const b of xs) diff += Math.abs(a - b);
  return { currency, balances, total, gini: n < 2 || total === 0 ? 0 : Math.round((diff / (2 * n * total)) * 1000) / 1000 };
}

/** Earnings, payments and purchases read back from a run's events (for the runs page and analyses). */
export function economyFromEvents(events: RunEvent[]): (EconomySummary & Flows) | undefined {
  const start = events.find((e) => e.type === "world" && e.economy === "start");
  if (!start) return undefined;
  const end = events.find((e) => e.type === "world" && e.economy === "end");
  const of = (k: string) => events.filter((e) => e.type === "world" && e.economy === k);
  const sumOf = (k: string, f: string) => of(k).reduce((a, e) => a + Number(e[f] ?? 0), 0);
  const balances = (end?.balances as Record<string, number>) ?? (start.balances as Record<string, number>);
  return { ...summarise(String(start.currency), balances), earned: sumOf("earn", "amount"), paid: sumOf("pay", "amount"), bought: of("buy").length };
}
