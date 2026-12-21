/**
 * Hunger: Minecraft's food bar, drained by the clock and filled by a meal (docs/institutions.md, "Hunger"). The bar
 * drops `drain` as each period of the timetable starts (a night drains nothing: everyone sleeps), so a student who
 * skips lunch is hungry by the afternoon and very hungry the next morning. In the meal period's room, during that
 * period, each one may take one free meal (the `eat` action; a person's "Take a meal" in the book, or `!eat`), which
 * fills the bar; a shop item with `food` tops it up anywhere (src/sim/economy.ts). At or below `hungryAt` one is
 * hungry and walks slowly (Slowness I in Minecraft, HUNGRY_SPEED in the text twin); at 0 nothing worse happens.
 *
 * The engine holds every level, the same in both settings, and tells the world each change (`Feed`): in Minecraft
 * the plugin holds the food bar there (`simkit food`), so people see it over their hotbar and agents read it.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { RunEvent, RunLog } from "./log.js";
import type { ActionResult } from "./run.js";

export const Hunger = z.object({
  /** How much the food bar drops as each period starts. */
  drain: z.number().int().min(0).max(20).default(3),
  /** The period the meal is served in, in that period's room. */
  meal: z.string().default("lunch"),
  /** At or below this, one is hungry and walks slowly (vanilla stops sprinting at 6). */
  hungryAt: z.number().int().min(0).max(19).default(6),
  /** The food bar as the run starts. */
  start: z.number().int().min(0).max(20).default(20),
});
export type Hunger = z.infer<typeof Hunger>;

export const FULL = 20;
/** At or above this the bar reads "full"; between it and hungryAt, "peckish". */
const FULL_FROM = 15;
/** How fast a hungry body walks in the text twin: Slowness I takes 15% off. */
export const HUNGRY_SPEED = 0.85;
/** Eating takes a moment, as it does in Minecraft (1.6 s). */
export const EAT_MS = 1600;

/** What a hunger setting needs from the rest of its scenario. */
export function hungerProblems(h: Hunger, o: { timetable: { name: string; room?: string }[] }): string[] {
  const p = o.timetable.find((x) => x.name === h.meal);
  if (!p) return [`the meal is served in period ${h.meal}, which is not in the timetable`];
  return p.room ? [] : [`period ${h.meal} has no room to serve the meal in`];
}

/** Tells the world a food bar changed: level and whether one is hungry now; level undefined lets it go (the run is over). */
export type Feed = (name: string, level: number | undefined, hungry: boolean) => void;

const levelWords = (n: number, hungryAt: number) => (n <= hungryAt ? "hungry" : n >= FULL_FROM ? "full" : "peckish");

/** Every food bar while a run lasts: the drain, the meal, the snack, and how long each was hungry. */
export class HungerRules {
  private levels = new Map<string, number>();
  /** Who has had this meal period's meal. */
  private ate = new Set<string>();
  private mealOn = false;
  private meals = new Map<string, number>();
  private snacks = new Map<string, number>();
  /** Since when each hungry one has been hungry, and how long each was hungry before. */
  private since = new Map<string, number>();
  private hungryMs = new Map<string, number>();
  private mealPeriods = 0;

  /** room: where the meal is served. food: what eating a shop item adds, by item. */
  constructor(readonly h: Hunger, readonly room: string, readonly names: readonly string[], private log: RunLog, private feed: Feed,
    private food: Record<string, number> = {}, private now: () => number = () => 0) {
    for (const n of names) this.set(n, h.start);
    log.listen((ev) => this.onEvent(ev));
  }

  level(name: string): number { return this.levels.get(name) ?? this.h.start; }
  hungry(name: string): boolean { return this.level(name) <= this.h.hungryAt; }
  words(name: string): string { return levelWords(this.level(name), this.h.hungryAt); }

  private set(name: string, level: number): void {
    const was = this.levels.get(name), to = Math.max(0, Math.min(FULL, level));
    if (was === to) return;
    this.levels.set(name, to);
    const hungry = to <= this.h.hungryAt, t = this.now();
    if (hungry && !this.since.has(name)) this.since.set(name, t);
    if (!hungry && this.since.has(name)) { this.hungryMs.set(name, (this.hungryMs.get(name) ?? 0) + t - this.since.get(name)!); this.since.delete(name); }
    this.feed(name, to, hungry);
  }

  private onEvent(ev: RunEvent): void {
    if (ev.type === "institution" && ev.kind === "period") {
      this.mealOn = ev.name === this.h.meal;
      if (this.mealOn) { this.ate.clear(); this.mealPeriods++; }
      for (const n of this.names) this.set(n, this.level(n) - this.h.drain);
      this.log.event({ type: "world", hunger: "drain", period: ev.name, drain: this.h.drain, levels: Object.fromEntries(this.names.map((n) => [n, this.level(n)])) });
      return;
    }
    if (ev.type === "world" && ev.economy === "buy" && this.food[String(ev.item)] && this.levels.has(String(ev.agent))) {
      const who = String(ev.agent);
      this.set(who, this.level(who) + this.food[String(ev.item)]);
      this.snacks.set(who, (this.snacks.get(who) ?? 0) + 1);
      this.log.event({ type: "world", hunger: "snack", agent: who, item: ev.item, level: this.level(who) });
    }
  }

  /** May this one take the meal now, standing in this room (a named room, or undefined outdoors)? */
  canEat(name: string, room: string | undefined): boolean { return this.mealOn && room === this.room && !this.ate.has(name); }

  /** The free meal: in the meal period's room, during it, once. room: where the eater stands. */
  eat(name: string, room: string | undefined): ActionResult {
    if (!this.mealOn) return { ok: false, message: `meals are served in the ${this.room} at ${this.h.meal}, and it is not ${this.h.meal} now` };
    if (room !== this.room) return { ok: false, message: `the meal is served in the ${this.room}: go there first (go_to_room ${this.room})` };
    if (this.ate.has(name)) return { ok: false, message: `you already had your meal this ${this.h.meal}` };
    this.ate.add(name);
    this.set(name, FULL);
    this.meals.set(name, (this.meals.get(name) ?? 0) + 1);
    this.log.event({ type: "world", hunger: "meal", agent: name, room, level: FULL });
    return { ok: true, message: `you ate your meal in the ${this.room}; your food bar is full (${FULL}/${FULL})` };
  }

  /** An agent's Hunger line: the bar in words, what it costs, where to eat; at the meal, that it is ready. */
  line(name: string, room: string | undefined): string {
    const n = this.level(name), where = `the ${this.room} at ${this.h.meal}`;
    const head = this.hungry(name)
      ? `You are hungry (food ${n}/${FULL}): you walk slowly. Eat at ${where}.`
      : `${this.words(name)} (food ${n}/${FULL}); you eat at ${where}.`;
    if (this.canEat(name, room)) return `${head} Your meal is ready here: {"action":"eat","item":"meal"}.`;
    if (this.mealOn && this.ate.has(name)) return `${head} You had your meal this ${this.h.meal}.`;
    return head;
  }

  /** What one is told as the meal period starts. */
  brief(): string {
    return `${this.h.meal[0].toUpperCase()}${this.h.meal.slice(1)} is served in the ${this.room}: once there, eat your free meal ({"action":"eat","item":"meal"}), which fills your food bar. Skip it and you go hungry, and hungry you walk slowly.`;
  }

  /** Every bar let go, hunger.json written: meals and snacks per person, minutes hungry, and the meal periods. */
  end(dir: string): void {
    const t = this.now();
    for (const [n, s] of this.since) this.hungryMs.set(n, (this.hungryMs.get(n) ?? 0) + t - s);
    this.since.clear();
    for (const n of this.names) this.feed(n, undefined, false);
    const per = (m: Map<string, number>) => Object.fromEntries(this.names.map((n) => [n, m.get(n) ?? 0]));
    writeFileSync(join(dir, "hunger.json"), JSON.stringify({
      ...this.h, room: this.room, mealPeriods: this.mealPeriods, meals: per(this.meals), snacks: per(this.snacks),
      hungryMinutes: Object.fromEntries(this.names.map((n) => [n, Math.round(((this.hungryMs.get(n) ?? 0) / 60_000) * 10) / 10])),
      levels: Object.fromEntries(this.names.map((n) => [n, this.level(n)])),
    }, null, 2) + "\n");
  }
}
