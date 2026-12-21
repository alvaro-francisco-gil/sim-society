/**
 * Hunger: Minecraft's food bar, drained by the clock and filled by eating, as Minecraft eats (docs/institutions.md,
 * "Hunger"). The bar drops `drain` as each period of the timetable starts (a night drains nothing: everyone sleeps), so
 * a student who skips lunch is hungry by the afternoon and very hungry the next morning. Whoever walks into the meal
 * period's room during that period is handed the meal (`dish`: food items, into the inventory), once, with nothing to
 * type; a shop item with `food` hands that food item (src/sim/economy.ts). Food is eaten the Minecraft way: a person
 * holds it and keeps the right button down, an agent's `eat` consumes it, and the bar rises by Minecraft's own value
 * (src/world/food.ts). Food not eaten stays in the inventory. At or below `hungryAt` one is hungry and walks slowly
 * (Slowness I in Minecraft, HUNGRY_SPEED in the text twin); at 0 nothing worse happens.
 *
 * The world holds the bars (FoodBars): in Minecraft the plugin keeps each where it is but for eating and the drain
 * (the research server is peaceful, which would refill it), and reports what people eat; agents' bodies eat themselves.
 * The engine keeps a copy of each level, from the world's answers, to log, slow and tell.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { FOOD_POINTS, FULL, foodIn } from "../world/food.js";
import type { RunEvent, RunLog } from "./log.js";
import type { ActionResult } from "./run.js";

export const Hunger = z.object({
  /** How much the food bar drops as each period starts. */
  drain: z.number().int().min(0).max(20).default(3),
  /** The period the meal is served in, in that period's room. */
  meal: z.string().default("lunch"),
  /** What the meal is: food items handed to each one, by item. Two steaks fill a bar that lunch found at 5. */
  dish: z.record(z.string(), z.number().int().min(1).max(8)).default({ cooked_beef: 2 }),
  /** At or below this, one is hungry and walks slowly (vanilla stops sprinting at 6). */
  hungryAt: z.number().int().min(0).max(19).default(6),
  /** The food bar as the run starts. */
  start: z.number().int().min(0).max(20).default(20),
});
export type Hunger = z.infer<typeof Hunger>;

/** At or above this the bar reads "full"; between it and hungryAt, "peckish". */
const FULL_FROM = 15;
/** How fast a hungry body walks in the text twin: Slowness I takes 15% off. */
export const HUNGRY_SPEED = 0.85;

/** What a hunger setting needs from the rest of its scenario. */
export function hungerProblems(h: Hunger, o: { timetable: { name: string; room?: string }[]; shop?: { item: string; food?: string }[] }): string[] {
  const out: string[] = [];
  const p = o.timetable.find((x) => x.name === h.meal);
  if (!p) out.push(`the meal is served in period ${h.meal}, which is not in the timetable`);
  else if (!p.room) out.push(`period ${h.meal} has no room to serve the meal in`);
  const known = () => Object.keys(FOOD_POINTS).join(", ");
  if (!Object.keys(h.dish).length) out.push("the meal has no food in it");
  for (const item of Object.keys(h.dish)) if (FOOD_POINTS[item] === undefined) out.push(`the meal's ${item} is not a food this engine knows (${known()})`);
  for (const s of o.shop ?? []) if (s.food && FOOD_POINTS[s.food] === undefined) out.push(`shop item ${s.item} hands ${s.food}, which is not a food this engine knows (${known()})`);
  return out;
}

/** The world's side of hunger: the bars themselves, and food into inventories. */
export interface FoodBars {
  /** Puts one's bar at a level and keeps it there but for eating and drains; undefined lets it go (the run is over). */
  hold(name: string, level: number | undefined): void;
  /** Lowers one's bar by n; returns the bar after, as the world has it (undefined: the world could not say). */
  drain(name: string, n: number): number | undefined;
  /** Puts food in one's inventory; resolves once it is there. */
  give(name: string, items: Record<string, number>): void | Promise<void>;
  /** One walks slowly, or not. */
  slow(name: string, slow: boolean): void;
}

const levelWords = (n: number, hungryAt: number) => (n <= hungryAt ? "hungry" : n >= FULL_FROM ? "full" : "peckish");
export const listFood = (items: Record<string, number>): string => Object.entries(items).map(([i, n]) => `${n} ${i}`).join(" and ");

/** Every food bar while a run lasts: the drain, the meal handed out, the snacks, what was eaten, how long each was hungry. */
export class HungerRules {
  private levels = new Map<string, number>();
  private slowed = new Map<string, boolean>();
  /** Who has been handed this meal period's meal. */
  private served = new Set<string>();
  private mealOn = false;
  private meals = new Map<string, number>();
  private snacks = new Map<string, number>();
  private eaten = new Map<string, Record<string, number>>();
  /** Since when each hungry one has been hungry, and how long each was hungry before. */
  private since = new Map<string, number>();
  private hungryMs = new Map<string, number>();
  private mealPeriods = 0;

  /** room: where the meal is served. snackFood: the food item each shop item hands over. */
  constructor(readonly h: Hunger, readonly room: string, readonly names: readonly string[], private log: RunLog, private bars: FoodBars,
    private snackFood: Record<string, string> = {}, private now: () => number = () => 0) {
    for (const n of names) { bars.hold(n, h.start); this.set(n, h.start); }
    log.listen((ev) => this.onEvent(ev));
  }

  level(name: string): number { return this.levels.get(name) ?? this.h.start; }
  hungry(name: string): boolean { return this.level(name) <= this.h.hungryAt; }
  words(name: string): string { return levelWords(this.level(name), this.h.hungryAt); }
  /** The meal's food items, in the order they are eaten. */
  get dishItems(): string[] { return Object.keys(this.h.dish); }

  private set(name: string, level: number): void {
    const to = Math.max(0, Math.min(FULL, level));
    this.levels.set(name, to);
    const hungry = to <= this.h.hungryAt, t = this.now();
    if (hungry && !this.since.has(name)) this.since.set(name, t);
    if (!hungry && this.since.has(name)) { this.hungryMs.set(name, (this.hungryMs.get(name) ?? 0) + t - this.since.get(name)!); this.since.delete(name); }
    if (this.slowed.get(name) !== hungry) { this.slowed.set(name, hungry); this.bars.slow(name, hungry); }
  }

  private onEvent(ev: RunEvent): void {
    if (ev.type === "institution" && ev.kind === "period") {
      this.mealOn = ev.name === this.h.meal;
      if (this.mealOn) { this.served.clear(); this.mealPeriods++; }
      for (const n of this.names) this.set(n, this.bars.drain(n, this.h.drain) ?? this.level(n) - this.h.drain);
      this.log.event({ type: "world", hunger: "drain", period: ev.name, drain: this.h.drain, levels: Object.fromEntries(this.names.map((n) => [n, this.level(n)])) });
      return;
    }
    const food = ev.type === "world" && ev.economy === "buy" ? this.snackFood[String(ev.item)] : undefined;
    if (food && this.levels.has(String(ev.agent))) {
      const who = String(ev.agent);
      this.snacks.set(who, (this.snacks.get(who) ?? 0) + 1);
      this.log.event({ type: "world", hunger: "snack", agent: who, item: ev.item, food });
      void this.bars.give(who, { [food]: 1 });
    }
  }

  /** Is the meal there for this one now, standing in this room (a named room, or undefined outdoors)? */
  canTake(name: string, room: string | undefined): boolean { return this.mealOn && room === this.room && !this.served.has(name); }

  /** The meal into one's inventory: in the meal period's room, during it, once. room: where they stand. */
  async take(name: string, room: string | undefined): Promise<ActionResult> {
    if (!this.mealOn) return { ok: false, message: `meals are served in the ${this.room} at ${this.h.meal}, and it is not ${this.h.meal} now` };
    if (room !== this.room) return { ok: false, message: `the meal is served in the ${this.room}: go there first (go_to_room ${this.room})` };
    if (this.served.has(name)) return { ok: false, message: `you already had your meal this ${this.h.meal}` };
    this.served.add(name);
    this.meals.set(name, (this.meals.get(name) ?? 0) + 1);
    this.log.event({ type: "world", hunger: "meal", agent: name, room, items: this.h.dish });
    await this.bars.give(name, this.h.dish);
    return { ok: true, message: `you were handed your meal in the ${this.room}: ${listFood(this.h.dish)}, in your inventory` };
  }

  /** One ate a food item; level: their bar after, as the world has it. */
  ate(name: string, item: string, level: number): void {
    const r = this.eaten.get(name) ?? {};
    r[item] = (r[item] ?? 0) + 1;
    this.eaten.set(name, r);
    this.set(name, level);
    this.log.event({ type: "world", hunger: "ate", agent: name, item, level: this.level(name) });
  }

  /** An agent's Hunger line: the bar in words, what it costs, where to eat, and the food it holds. */
  line(name: string, room: string | undefined, inventory: Record<string, number> = {}): string {
    const n = this.level(name), where = `the ${this.room} at ${this.h.meal}`;
    const head = this.hungry(name)
      ? `You are hungry (food ${n}/${FULL}): you walk slowly. Eat at ${where}.`
      : `${this.words(name)} (food ${n}/${FULL}); you eat at ${where}.`;
    const held = foodIn(inventory), first = this.dishItems.find((i) => held[i]) ?? Object.keys(held)[0];
    const tail = first
      ? n < FULL ? `You hold food (${listFood(held)}): eat it now, {"action":"eat","item":"${first}"}.` : `You hold food (${listFood(held)}) for when you are hungry.`
      : this.mealOn && this.served.has(name) ? `You had your meal this ${this.h.meal}.` : undefined;
    return tail ? `${head} ${tail}` : head;
  }

  /** What one is told as the meal period starts. */
  brief(): string {
    return `${this.h.meal[0].toUpperCase()}${this.h.meal.slice(1)} is served in the ${this.room}: walk in and you are handed your free meal (${listFood(this.h.dish)}). Then eat it: {"action":"eat","item":"${this.dishItems[0]}"}, once for each. Skip it and you go hungry, and hungry you walk slowly.`;
  }

  /** Every bar let go, hunger.json written: meals handed and food eaten per person, snacks, minutes hungry. */
  end(dir: string): void {
    const t = this.now();
    for (const [n, s] of this.since) this.hungryMs.set(n, (this.hungryMs.get(n) ?? 0) + t - s);
    this.since.clear();
    for (const n of this.names) { this.bars.hold(n, undefined); if (this.slowed.get(n)) this.bars.slow(n, false); }
    const per = (m: Map<string, number>) => Object.fromEntries(this.names.map((n) => [n, m.get(n) ?? 0]));
    writeFileSync(join(dir, "hunger.json"), JSON.stringify({
      ...this.h, room: this.room, mealPeriods: this.mealPeriods, meals: per(this.meals), snacks: per(this.snacks),
      eaten: Object.fromEntries(this.names.map((n) => [n, this.eaten.get(n) ?? {}])),
      hungryMinutes: Object.fromEntries(this.names.map((n) => [n, Math.round(((this.hungryMs.get(n) ?? 0) / 60_000) * 10) / 10])),
      levels: Object.fromEntries(this.names.map((n) => [n, this.level(n)])),
    }, null, 2) + "\n");
  }
}
