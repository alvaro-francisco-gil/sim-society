/**
 * Institutions: rules on zones, time and roles (docs/institutions.md). A scenario's `institution`
 * is a set of switches, each off unless named:
 *
 * - roles: assigned by name, read from a population trait, or chosen by each agent at the start;
 * - actions by role, for the whole run or per period;
 * - who may speak to whom: flat (anyone), hierarchical (only the lead role speaks to all; the others
 *   whisper to the lead), or a whitelist of the roles each role may address;
 * - a timetable of named periods, each announced by the World, with its own actions, speech rule,
 *   open zones (a closed zone refuses anyone walking into it) and brief.
 *
 * A refused action costs the agent its turn and is told to it; every refusal is logged with the
 * rule that refused it, and institution.json counts them. The judge does not read any of it.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { ACTION_NAMES, Action, ActionName, OPT_IN } from "../agent/actions.js";
import { type Zone, zoneContains } from "../world/beacons.js";
import { nameWords } from "../world/buildings.js";
import { type Days, night } from "./days.js";
import type { Phase } from "./run.js";

const RoleName = z.string().regex(/^[a-z0-9_-]+$/);
const ActionList = z.array(z.enum(ACTION_NAMES as [ActionName, ...ActionName[]])).min(1);
/** By role; "*" for every role not named. */
const ByRole = <T extends z.ZodType>(t: T) => z.record(z.string(), t);

export const Speech = z.union([
  z.enum(["flat", "hierarchical"]),
  z.object({ whitelist: z.record(RoleName, z.array(z.string())) }),
]);
export type Speech = z.infer<typeof Speech>;

export const Period = z.object({
  name: z.string().regex(/^[a-z0-9-]+$/),
  seconds: z.number().min(5),
  /** The actions on offer in this period, by role. Absent: the institution's, else the scenario's. */
  actions: ByRole(ActionList).optional(),
  /** The zones open in this period; the others refuse entry. Absent: all open. */
  open: z.array(z.string()).optional(),
  /** Who may speak to whom in this period. Absent: the institution's. */
  speech: Speech.optional(),
  /** What each role is told for this period, by role. */
  brief: ByRole(z.string()).optional(),
  /** What the World says as the period starts; absent, a plain account of the period's rules. */
  announce: z.string().optional(),
  /** Where the period is held: a named room of the scenario's schematic buildings. People's kit points their
   *  compass there and names it in the period's title (src/sim/kit.ts); agents are told by the brief. */
  room: z.string().optional(),
  /** Rooms one may choose to spend the period in, with what each offers ("a shelf of books with every quest's
   *  recipe"): the presentation day's tour shows them too (src/sim/presentation.ts). */
  places: z.record(z.string(), z.string()).optional(),
});
export type Period = z.infer<typeof Period>;

export const Institution = z.object({
  roles: z.object({
    /** Roles by agent name. */
    assigned: z.record(z.string(), RoleName).default({}),
    /** A population trait whose drawn value is the agent's role. */
    trait: z.string().optional(),
    /** Asked of every agent without a role yet, before the run starts. */
    chosen: z.object({ question: z.string(), options: z.array(RoleName).min(2) }).optional(),
    /** The role of an agent given none. */
    default: RoleName.default("member"),
    /** What each role is told, every step, by role. */
    describe: z.record(RoleName, z.string()).default({}),
  }).default({ assigned: {}, default: "member", describe: {} }),
  /** The role a hierarchy answers to. */
  lead: RoleName.default("teacher"),
  /** What each role wears, as leather armour dyed these colours (0xRRGGBB), so people tell the teacher at a glance:
   *  put on as the run starts and taken off as it ends, in Minecraft only. An agent's inventory never lists armour. */
  outfits: z.record(RoleName, z.object({
    head: z.number().int().min(0).max(0xffffff).optional(),
    chest: z.number().int().min(0).max(0xffffff).optional(),
    legs: z.number().int().min(0).max(0xffffff).optional(),
    feet: z.number().int().min(0).max(0xffffff).optional(),
  })).default({}),
  /** A role's skin: a 64x64 picture in SIM_HOME/skins, worn by those `roles.assigned` the role, as people see them
   *  (Minecraft only, with the kit's pack: src/world/minecraft/skins.ts). */
  skins: z.record(RoleName, z.string().regex(/^[A-Za-z0-9._-]+\.png$/)).default({}),
  /** Who may speak to whom, outside any period that sets its own. */
  speech: Speech.default("flat"),
  /** The actions on offer by role, outside any period that sets its own. */
  actions: ByRole(ActionList).optional(),
  /** Named periods, in order; the run's phases (with days, each day's). None: the rules hold the whole run. */
  timetable: z.array(Period).default([]),
  /** Run the timetable again from the top until the budget is spent. */
  repeat: z.boolean().default(false),
  /** The passing bell: this many seconds before a period ends, the next is announced, its zones open
   *  beside the current ones, and agents see it in their Timetable line. 0: no bell, no Timetable line. */
  passing: z.number().int().min(0).default(0),
  /** Roles whose agents are in the period's room as it starts, moved there at once ("*": every role). None: each walks,
   *  or does not. People are never moved. */
  convene: z.array(z.union([RoleName, z.literal("*")])).default([]),
});
export type Institution = z.infer<typeof Institution>;
export type Outfit = Institution["outfits"][string];

/** What an institution needs from the rest of its scenario. */
export function institutionProblems(i: Institution, o: { agents: string[]; humans?: string[]; zones: string[]; phased: boolean; days?: boolean; budgetSeconds: number; rooms?: () => string[] }): string[] {
  const out: string[] = [];
  for (const p of i.timetable) if (i.passing && i.passing >= p.seconds) out.push(`the passing bell (${i.passing} s) rings before period ${p.name} (${p.seconds} s) begins`);
  for (const p of i.timetable) if (p.room && !o.rooms?.().includes(p.room)) out.push(`period ${p.name} is held in ${p.room}, which is not a named room of the scenario's schematic buildings`);
  for (const p of i.timetable) for (const r of Object.keys(p.places ?? {})) if (!o.rooms?.().includes(r)) out.push(`period ${p.name} offers ${r}, which is not a named room of the scenario's schematic buildings`);
  for (const n of Object.keys(i.roles.assigned)) if (!o.agents.includes(n) && !o.humans?.includes(n)) out.push(`role assigned to ${n}, who is neither an agent nor a person in the run`);
  for (const p of i.timetable) for (const z of p.open ?? []) if (!o.zones.includes(z)) out.push(`period ${p.name} opens ${z}, which is not a zone`);
  if (i.convene.length && !i.timetable.some((p) => p.room)) out.push("convene moves agents to the period's room: it needs a period with a room");
  if (!i.roles.trait) {
    const known = new Set(["*", i.roles.default, ...Object.values(i.roles.assigned), ...(i.roles.chosen?.options ?? [])]);
    for (const r of i.convene) if (!known.has(r)) out.push(`convene names the role ${r}, which nobody has`);
  }
  if (i.timetable.length && o.phased) out.push("a timetable is the run's phases: it is not combined with teach-skill, diffusion, a chain or a course");
  if (new Set(i.timetable.map((p) => p.name)).size !== i.timetable.length) out.push("two periods share a name");
  const total = i.timetable.reduce((n, p) => n + p.seconds, 0);
  // With days the timetable is one day, and daysProblems checks the days against the budget.
  if (!i.repeat && !o.days && total > o.budgetSeconds) out.push(`the timetable lasts ${total} s, more than the budget's ${o.budgetSeconds} s`);
  return out;
}

/** A refusal: what the agent is told, and which rule said no. */
export interface Refusal { rule: "actions" | "speech" | "zone"; message: string }

export type LogFn = (e: Record<string, unknown>) => void;

/** The institution while a run lasts: roles, the current period, and the checks. */
export class InstitutionRules {
  readonly roles = new Map<string, string>();
  period?: Period;
  /** The period the passing bell announced: its zones are open beside the current period's until it starts. */
  next?: Period;
  private refusals: Record<string, Record<string, number>> = {};
  private periods: { name: string; t: number }[] = [];
  /** Actions the run adds to every list (an economy's pay and buy): never refused by role. */
  alwaysOffered: readonly ActionName[] = [];
  /** Where a walk into a named room ends (go_to_room), when the world has named rooms. */
  roomEntry?: (room: string) => { x: number; y: number; z: number } | undefined;

  /** zones: the scenario's zones in world coordinates. */
  constructor(readonly inst: Institution, private zones: Zone[], private log: LogFn, private now: () => number = () => 0) {}

  roleOf(agent: string): string { return this.roles.get(agent) ?? this.inst.roles.default; }

  /** The lead role with the names of who holds it, as speech rules tell it: "the teacher (Tomas)". Models
   *  whispered to "teacher", the role, when told only the role (campus-life with Qwen3-4B, 2026-12-19). */
  private leadWords(): string {
    const who = [...this.roles].filter(([, r]) => r === this.inst.lead).map(([n]) => n);
    return `the ${this.inst.lead}${who.length ? ` (${who.join(", ")})` : ""}`;
  }

  /** Roles from the scenario: assigned, else the population trait. Returns who still has none. */
  presetRoles(agents: { name: string; profile?: Record<string, string> }[]): string[] {
    const r = this.inst.roles, left: string[] = [];
    for (const a of agents) {
      const role = r.assigned[a.name] ?? (r.trait ? a.profile?.[r.trait] : undefined);
      if (role) this.roles.set(a.name, role); else left.push(a.name);
    }
    return left;
  }

  /** The actions on offer for an agent now; undefined leaves the scenario's. */
  actionsFor(agent: string): readonly ActionName[] | undefined {
    const role = this.roleOf(agent), p = this.period?.actions, i = this.inst.actions;
    return p?.[role] ?? p?.["*"] ?? i?.[role] ?? i?.["*"];
  }

  speech(): Speech { return this.period?.speech ?? this.inst.speech; }

  /** What the agent is told about the institution: its role, the role's description, the period. */
  briefFor(agent: string): string {
    const role = this.roleOf(agent);
    const lines = [`Your role: ${role}.`];
    const d = this.inst.roles.describe[role];
    if (d) lines.push(d);
    const sp = this.speech();
    if (sp === "hierarchical") lines.push(role === this.inst.lead
      ? `As the ${this.inst.lead}, you may speak to everyone.`
      : `Only the ${this.inst.lead} speaks to everyone; you may whisper to ${this.leadWords()} only.`);
    else if (typeof sp === "object") {
      const may = sp.whitelist[role] ?? [];
      lines.push(may.includes("all") ? "You may speak to everyone." : may.length ? `You may whisper only to: ${may.join(", ")}.` : "You may not speak to anyone now.");
    }
    if (this.period) {
      lines.push(`Now: ${this.period.name}.${this.period.open ? ` Open places: ${this.period.open.join(", ") || "none"}.` : ""}`);
      const b = this.period.brief?.[role] ?? this.period.brief?.["*"];
      if (b) lines.push(b);
    }
    return lines.join(" ");
  }

  /** Starts a period: the rules change, and it is logged. */
  startPeriod(p: Period): void {
    this.period = p;
    this.next = undefined;
    this.periods.push({ name: p.name, t: this.now() });
    this.log({ type: "institution", kind: "period", name: p.name, seconds: p.seconds, open: p.open, speech: p.speech ?? this.inst.speech });
  }

  /** What the World says as a period starts. */
  announcement(p: Period): string {
    if (p.announce) return p.announce;
    const sp = p.speech ?? this.inst.speech;
    const parts = [`Now: ${p.name}, for ${p.seconds} seconds.`];
    if (p.open) parts.push(p.open.length ? `Open: ${p.open.join(", ")}; every other place is closed.` : "Every place is closed.");
    if (sp === "hierarchical") parts.push(`Only the ${this.inst.lead} speaks to everyone.`);
    else if (sp === "flat") parts.push("Anyone may speak to anyone.");
    return parts.join(" ");
  }

  /** The room this agent is moved to as the current period starts, if its role is convened. */
  convenedTo(name: string): string | undefined {
    return this.inst.convene.some((r) => r === "*" || r === this.roleOf(name)) ? this.period?.room : undefined;
  }

  /** The passing bell rings for the next period: logged, and its zones open with the current ones. Returns what the World says. */
  bell(next: Period, seconds: number): string {
    this.next = next;
    this.log({ type: "institution", kind: "bell", next: next.name, seconds, open: next.open });
    return `The bell rings: ${next.name} starts in ${seconds} seconds${next.room ? `, in ${nameWords(next.room)}` : ""}.`;
  }

  /** The Timetable line of an observation: the period now, where, and what comes next. endsAt and now in ms. */
  scheduleLine(now: number, endsAt: number, next?: Period): string | undefined {
    const p = this.period;
    if (!p) return undefined;
    const where = (q: Period) => `${q.name}${q.room ? ` in ${nameWords(q.room)}` : ""}`;
    const left = Math.max(0, Math.round((endsAt - now) / 1000));
    if (this.next) return `the bell has rung: ${where(this.next)} starts in ${left} s`;
    return `now ${where(p)}, ${left} s left${next ? `; next: ${where(next)}` : ""}`;
  }

  /** The zones closed now: open in neither this period nor, once the bell rang, the next. */
  closedZones(): Zone[] {
    const now = this.period?.open, then = this.next ? this.next.open : [];
    if (!now || !then) return [];
    const open = [...now, ...then];
    return this.zones.filter((z) => !open.includes(z.name));
  }

  /** Why a place may not be entered now, or undefined when it is open. except: closed zones this one may still be in (one they stand in). */
  zoneRefusal(p: { x: number; y?: number; z: number }, except: readonly string[] = []): Refusal | undefined {
    const closed = this.closedZones().find((z) => !except.includes(z.name) && zoneContains(z, p));
    return closed && this.closedRefusal(closed);
  }

  /** The refusal of walking into a closed zone. */
  closedRefusal(z: Zone): Refusal {
    return { rule: "zone", message: `${z.name} is closed now${this.period ? ` (${this.period.name})` : ""}; you cannot go in` };
  }

  /** Why an action is refused, or undefined when the rules allow it. where: an agent's position. */
  check(agent: string, a: Action, where: (name: string) => { x: number; y?: number; z: number } | undefined): Refusal | undefined {
    const role = this.roleOf(agent);
    const allowed = this.actionsFor(agent);
    // Walking into a room by its name is a go_to: offered, and refused, as one.
    const name = a.action === "go_to_room" ? "go_to" : a.action;
    if (allowed && !allowed.includes(name) && !this.alwaysOffered.includes(name))
      return { rule: "actions", message: `${this.period ? `during ${this.period.name}, ` : ""}a ${role} may not ${a.action}` };
    const sp = this.speech();
    if (a.action === "say" && sp !== "flat") {
      if (sp === "hierarchical" ? role !== this.inst.lead : !(sp.whitelist[role] ?? []).includes("all"))
        return { rule: "speech", message: sp === "hierarchical"
          ? `only the ${this.inst.lead} speaks to everyone now; nobody heard you. You may whisper to ${this.leadWords()}`
          : "you may not speak to everyone now; nobody heard you" };
    }
    if (a.action === "whisper" && sp !== "flat") {
      const to = this.roleOf(a.player);
      const ok = sp === "hierarchical" ? role === this.inst.lead || to === this.inst.lead
        : (sp.whitelist[role] ?? []).some((r) => r === "all" || r === to);
      if (!ok) return { rule: "speech", message: `a ${role} may not speak to a ${to} now; ${a.player} did not hear you${sp === "hierarchical" ? `. You may whisper to ${this.leadWords()}` : ""}` };
    }
    const dest = a.action === "go_to" ? { x: a.x, y: a.y, z: a.z } : a.action === "go_to_room" ? this.roomEntry?.(a.room)
      : a.action === "go_to_player" || a.action === "give" ? where(a.player) : undefined;
    // Inside a closed zone, moving within it or out is never refused: only walking in from outside is.
    const from = dest && where(agent);
    return dest && this.zoneRefusal(dest, from ? this.zones.filter((z) => zoneContains(z, from)).map((z) => z.name) : []);
  }

  /** Logs a refusal and counts it. */
  refused(agent: string, a: Action, r: Refusal, extra: Record<string, unknown> = {}): void {
    const per = (this.refusals[agent] ??= {});
    per[r.rule] = (per[r.rule] ?? 0) + 1;
    this.log({ type: "institution", kind: "refused", agent, rule: r.rule, action: a.action, period: this.period?.name, message: r.message, ...extra });
  }

  /** institution.json: roles, periods as they started, refusals by agent and rule. */
  write(dir: string): void {
    const total = Object.values(this.refusals).reduce((n, per) => n + Object.values(per).reduce((m, k) => m + k, 0), 0);
    writeFileSync(join(dir, "institution.json"), JSON.stringify({
      roles: Object.fromEntries(this.roles), lead: this.inst.lead, periods: this.periods, refusals: this.refusals, refusedTotal: total,
    }, null, 2));
  }
}

/**
 * The timetable as the run's phases: each period sets the rules, then the World announces it. With
 * days, each day runs the timetable once (its periods named `<period>-<day>`, the first opening with
 * the day) and a night falls between days, as withDays puts it (src/sim/days.ts).
 */
export function timetablePhases(rules: InstitutionRules, agents: string[], budgetSeconds: number, scenarioActions?: readonly ActionName[], days?: Days): Phase[] | undefined {
  const tt = rules.inst.timetable;
  if (!tt.length) return undefined;
  const passing = rules.inst.passing;
  // The bell rings for the next period of the same day (or round): the night moves everyone itself.
  const period = (p: Period, name: string, o: { keepMemory: boolean; opening?: string; next?: Period }): Phase => ({
    name, seconds: p.seconds, agents, keepMemory: o.keepMemory,
    ...(passing ? { schedule: (now: number, endsAt: number) => rules.scheduleLine(now, endsAt, o.next) } : {}),
    ...(passing && o.next ? { bell: { seconds: passing, ring: () => rules.bell(o.next!, passing) } } : {}),
    before: async () => rules.startPeriod(p),
    opening: [o.opening, rules.announcement(p)].filter(Boolean).join(" "),
    brief: (a) => rules.briefFor(a),
    // A period without its own actions goes back to the scenario's (setPhase keeps the last otherwise).
    actions: (a) => rules.actionsFor(a) ?? scenarioActions ?? ACTION_NAMES.filter((n) => !OPT_IN.includes(n)),
  });
  const out: Phase[] = [];
  if (days) {
    for (let day = 1; day <= days.count; day++) {
      tt.forEach((p, i) => out.push(period(p, `${p.name}-${day}`, { next: tt[i + 1], ...(i ? { keepMemory: true }
        : { keepMemory: day > 1 ? days.keepMemory : true, opening: `Day ${day} of ${days.count} begins.` }) })));
      if (day < days.count) out.push(night(day, days.count));
    }
    return out;
  }
  let total = 0;
  for (let round = 1; total < budgetSeconds && (round === 1 || rules.inst.repeat); round++) {
    for (const [i, p] of tt.entries()) {
      if (total >= budgetSeconds) break;
      const next = tt[i + 1] ?? (rules.inst.repeat ? tt[0] : undefined);
      out.push(period(p, rules.inst.repeat ? `${p.name}-${round}` : p.name, { keepMemory: true, next: total + p.seconds < budgetSeconds ? next : undefined }));
      total += p.seconds;
    }
  }
  return out;
}
