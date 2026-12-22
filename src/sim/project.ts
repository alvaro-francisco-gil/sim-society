/**
 * A team project: the jigsaw classroom (Aronson's), so students need each other (docs/institutions.md, "A team
 * project"), as a ladder of quests, each harder than the last. The students (people first, then agents in the
 * scenario's order) are dealt into teams, one per room. A team's first quest is dealt as the project's period first
 * starts: each member one piece in turn (items, or the recipe), so no member can finish alone. The holder of the
 * maker's piece makes the quest's item from what the others bring, in the quest's steps (crafts and smelts:
 * src/world/recipes.ts). A quest marked `ask` has no recipe in any piece: only the teacher and the books on a `shelf`
 * know it. A team learns it when someone of the `showTo` role tells a member, a say or whisper the member hears that
 * names the item's ingredients (tellsRecipe), or when a member reads it on the shelf (study). A team finishes a quest when one of it holds the
 * item near someone of that role: a `world` event `project: "done"`, which an economy's `project` rule pays every
 * member for (src/sim/economy.ts), and its next quest is dealt at once. The project's period is the teams' working
 * time each day; a quest goes on from one day to the next. Every agent sees its team, its quest, who holds what and
 * what to do next in a Project line (dealt "whole", every member holds every piece and the recipe: a control in which
 * nobody needs anyone); the teacher sees every team's quest and every recipe; people see it on the kit
 * (src/sim/people.ts).
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { FUEL, gridWords, inputsFor, RECIPES } from "../world/recipes.js";
import { type PlacedPatch, fieldGuide, gatherWords } from "../world/grounds.js";
import type { RunEvent, RunLog } from "./log.js";

const Item = z.string().regex(/^[a-z_]+$/, "a Minecraft item id, e.g. stone_pickaxe");

export const Piece = z.object({
  /** What its holder is said to hold when it is no items ("the recipe"). */
  name: z.string().min(1),
  /** The items its holder is handed when the quest is dealt. */
  items: z.record(Item, z.number().int().min(1).max(64)).default({}),
  /** Its holder makes the item: the others bring their pieces to them. Exactly one piece is the maker's. */
  maker: z.boolean().default(false),
});
export type Piece = z.infer<typeof Piece>;

export const Quest = z.object({
  /** The item in words, with its article: "a stone pickaxe". */
  name: z.string().min(1),
  /** The item a team makes and shows. */
  make: Item,
  /** What the maker makes, in order, each from what the pieces and the steps before give; the last is `make`. */
  steps: z.array(z.object({ item: Item, count: z.number().int().min(1).max(64) })).min(1),
  /** Only the teacher (and the shelf) knows the recipe: the team must be told or read it. Otherwise the maker's piece is the recipe. */
  ask: z.boolean().default(false),
  pieces: z.array(Piece).min(2),
});
export type Quest = z.infer<typeof Quest>;

export const Project = z.object({
  /** The quests, easiest first: a team climbs them one by one. */
  quests: z.array(Quest).min(1),
  /** The timetable period teams work in, each in its room; the first quest is dealt as it first starts. */
  period: z.string(),
  /** How a quest is dealt: "split", a piece to each member in turn, so they need each other; or "whole", every piece and the
   *  recipe to every member (a quest only the teacher knows included), so nobody needs anyone. The quests, the teams and
   *  what a finished quest pays are the same. */
  dealing: z.enum(["split", "whole"]).default("split"),
  /** One named room per team: as many teams as rooms. */
  rooms: z.array(z.string()).min(1),
  /** The role dealt into teams. */
  role: z.string().default("student"),
  /** The role a finished item is shown to, who knows every recipe. */
  showTo: z.string().default("teacher"),
  /** How near someone of that role the item must be held, in blocks. */
  showRadius: z.number().positive().default(6),
  /** A named room with a shelf of books: every quest's recipe and, with grounds, a field guide to where each material is. A member
   *  who studies there reads their team's quest and the next one, and the guide. */
  shelf: z.string().optional(),
});
export type Project = z.infer<typeof Project>;

/** Runs a quest's steps on the items its pieces hand out: what goes wrong, or nothing when the item gets made. */
export function questProblems(q: Quest): string[] {
  const inv: Record<string, number> = {};
  for (const p of q.pieces) for (const [i, n] of Object.entries(p.items)) inv[i] = (inv[i] ?? 0) + n;
  if (q.steps.at(-1)!.item !== q.make) return [`${q.name}: its last step makes ${q.steps.at(-1)!.item}, not ${q.make}`];
  for (const s of q.steps) {
    const need = inputsFor(s.item, s.count);
    if (!need) return [`${q.name}: no recipe for ${s.item} (src/world/recipes.ts)`];
    for (const [i, n] of Object.entries(need.from)) {
      if ((inv[i] ?? 0) < n) return [`${q.name}: making ${s.count} ${s.item} takes ${n} ${i}, and the team has ${inv[i] ?? 0} by then`];
      inv[i] -= n;
    }
    inv[s.item] = (inv[s.item] ?? 0) + need.times * RECIPES[s.item].makes;
  }
  return [];
}

/** What a project needs from the rest of its scenario. */
export function projectProblems(p: Project, o: { periods: string[]; rooms: () => string[] }): string[] {
  const out: string[] = [];
  if (!o.periods.includes(p.period)) out.push(`the project is worked on in period ${p.period}, which is not in the timetable`);
  for (const r of p.rooms) if (!o.rooms().includes(r)) out.push(`team room ${r} is not a named room of the scenario's schematic buildings`);
  if (new Set(p.rooms).size !== p.rooms.length) out.push("two teams share a room");
  if (p.shelf && !o.rooms().includes(p.shelf)) out.push(`the shelf of recipes is in ${p.shelf}, which is not a named room of the scenario's schematic buildings`);
  for (const q of p.quests) {
    if (q.pieces.filter((x) => x.maker).length !== 1) out.push(`${q.name}: exactly one piece is the maker's`);
    out.push(...questProblems(q));
  }
  return out;
}

/** Does any quest need a furnace? (each team room then gets one beside its crafting table.) */
export const needsFurnace = (p: Project): boolean => p.quests.some((q) => q.steps.some((s) => RECIPES[s.item]?.at === "furnace"));

export interface Team { name: string; room: string; members: string[] }

/** Teams of near-equal size, filled in order, one per room while each team has two members at least: alone, a
 *  member would hold every piece. Rooms left over have no team. */
export function formTeams(members: readonly string[], rooms: readonly string[]): Team[] {
  const n = Math.max(1, Math.min(rooms.length, Math.floor(members.length / 2))), size = Math.ceil(members.length / n);
  return rooms.slice(0, n).map((room, i) => ({ name: `team ${i + 1}`, room, members: members.slice(i * size, (i + 1) * size) })).filter((t) => t.members.length);
}

/** Which member holds piece k of quest q (0 first): each quest every piece moves on to the next member. */
export const holderOf = (k: number, q: number, members: readonly string[]): string => members[(k + q) % members.length];

/** Hands items to a body or a person: `give` added, `take` taken away first (as many as held, at most the number; Infinity: all). */
export type Hand = (name: string, give: Record<string, number>, take: Record<string, number>) => void;
/** Every one of these items. */
const all = (items: readonly string[]): Record<string, number> => Object.fromEntries(items.map((i) => [i, Infinity]));

const words = (item: string) => item.replace(/_/g, " ");
const count = (n: number, item: string) => `${n} ${item}`;
/** "a", "a and b", "a, b and c". */
const listed = (xs: readonly string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

/** One step of a quest in words: "craft 8 oak_planks from 2 oak_log", "smelt 3 raw_iron into 3 iron_ingot at the furnace, 1 coal as fuel". */
function stepWords(s: { item: string; count: number }): string {
  const r = RECIPES[s.item], need = inputsFor(s.item, s.count)!, made = need.times * r.makes;
  const from = Object.entries(need.from).filter(([i]) => !(r.at === "furnace" && i === FUEL.item));
  if (r.at === "furnace") return `smelt ${listed(from.map(([i, n]) => count(n, i)))} into ${count(made, s.item)} at the furnace, ${count(need.from[FUEL.item], FUEL.item)} as fuel`;
  return `craft ${count(made, s.item)} from ${listed(from.map(([i, n]) => count(n, i)))}${r.at === "crafting_table" ? " at a crafting table" : ""}`;
}

/** A quest's recipe, every step in order. */
export const recipeWords = (q: Quest): string => `${q.name} (${q.make}): ${q.steps.map(stepWords).join("; then ")}.`;

/** A word as it is said: its stem, with or without a plural ending. */
const said = (word: string) => new RegExp(`\\b${word.replace(/s$/, "")}(s|es)?\\b`);

/**
 * Does this line tell how to make a quest's item? It names every ingredient of the last step (a lantern: iron nuggets
 * and a torch), by the last word of each item ("8 iron nuggets", "a torch"), in any case, with or without underscores.
 */
export function tellsRecipe(q: Quest, text: string): boolean {
  const t = text.toLowerCase().replace(/_/g, " ");
  return Object.keys(RECIPES[q.make]?.from ?? {}).every((item) => said(item.split("_").at(-1)!).test(t));
}

/**
 * How many of each step's item a maker holding `mine` still makes (times, by step), and every item that takes, worked
 * back from the quest's item (what is held counts; a furnace's fuel too).
 */
function demandOf(q: Quest, mine: Record<string, number>): { times: number[]; demand: Record<string, number> } {
  const demand: Record<string, number> = { [q.make]: 1 }, times: number[] = [];
  for (let i = q.steps.length - 1; i >= 0; i--) {
    const r = RECIPES[q.steps[i].item];
    times[i] = Math.ceil(Math.max(0, (demand[q.steps[i].item] ?? 0) - (mine[q.steps[i].item] ?? 0)) / r.makes);
    for (const [item, n] of Object.entries(r.from)) demand[item] = (demand[item] ?? 0) + times[i] * n;
    if (r.at === "furnace" && times[i]) demand[FUEL.item] = (demand[FUEL.item] ?? 0) + Math.ceil(times[i] / FUEL.smelts);
  }
  return { times, demand };
}

/** Where a team is on the ladder: its quest (0 first; quests.length once it climbed them all), whether its first
 *  quest was dealt, and how it learned the recipe of a quest only the teacher knows ("Tomas told your team the recipe"), if it did. */
interface Climb { quest: number; dealt: boolean; learned?: string;
  /** The quests whose recipe a member read on the shelf (0 first), and who read each: one read ahead is known when it is dealt. */
  read: Map<number, string>;
  /** The quests started over, each with its period (and, dealt whole, who did): once per quest each period. */
  restarted: Set<string> }

/** The project while a run lasts: teams, each one's quest and pieces, what each holds, and the quests finished. */
export class ProjectRules {
  teams: Team[] = [];
  private climb = new Map<string, Climb>();
  /** Which pieces each holds of their team's quest, by index. */
  private pieces = new Map<string, number[]>();
  /** What each holds, as last seen. */
  private held = new Map<string, Record<string, number>>();
  private finished: { team: string; quest: number; make: string; by: string; to: string; t: number }[] = [];

  constructor(readonly p: Project, private log: RunLog, private hand: Hand, private roleOf: (name: string) => string, private now: () => number = () => 0) {
    log.listen((ev) => this.onEvent(ev));
  }

  /** The teams, from everyone in the run (people first, as they are dealt first): those of the project's role. */
  form(everyone: readonly string[]): void {
    this.teams = formTeams(everyone.filter((n) => this.roleOf(n) === this.p.role), this.p.rooms);
    for (const t of this.teams) this.climb.set(t.name, { quest: 0, dealt: false, read: new Map(), restarted: new Set() });
    this.log.event({ type: "world", project: "teams", quests: this.p.quests.map((q) => q.make), teams: this.teams });
  }

  /** Every member holds every piece and the recipe. */
  private get whole(): boolean { return this.p.dealing === "whole"; }

  /** Does a team know its quest's recipe? */
  private knows(t: Team, q: Quest): boolean { return !q.ask || this.whole || !!this.climb.get(t.name)!.learned; }

  teamOf(name: string): Team | undefined { return this.teams.find((t) => t.members.includes(name)); }

  /** Is the project's period on now? (a period's name, without the day). */
  isPeriod(name: string | undefined): boolean { return name === this.p.period; }

  /** The quest a team is on, or undefined once it climbed them all. */
  questOf(t: Team): Quest | undefined { return this.p.quests[this.climb.get(t.name)?.quest ?? 0]; }

  /** "Quest 3 of 7: a shield", or that the team climbed them all; undefined before its first quest is dealt. */
  questWords(t: Team): string | undefined {
    const c = this.climb.get(t.name), n = this.p.quests.length;
    if (!c?.dealt) return undefined;
    return c.quest >= n ? `All ${n} quests done` : `Quest ${c.quest + 1} of ${n}: ${this.p.quests[c.quest].name}`;
  }

  /** Every item of a team's quest a member may hold: its pieces' items and what its steps make. */
  questItems(t: Team): string[] {
    const q = this.questOf(t);
    return q ? [...new Set([...q.pieces.flatMap((x) => Object.keys(x.items)), ...q.steps.map((s) => s.item)])] : [];
  }

  /** The grounds' patches, where a missing piece is gathered and which the shelf's field guide describes (src/world/grounds.ts). */
  grounds: PlacedPatch[] = [];
  /** Who read the field guide: they see it in their Project line from then on. */
  private guided = new Set<string>();
  /** How many periods have started: a quest is started over once each. */
  private periodNo = 0;

  /** What someone of the showTo role is saying, until its result says who heard it. */
  private speaking = new Map<string, { action: "say" | "whisper"; player?: string; text: string }>();

  private onEvent(ev: RunEvent): void {
    if (ev.type === "institution" && ev.kind === "period") this.periodNo++;
    if (ev.type === "institution" && ev.kind === "period" && ev.name === this.p.period)
      for (const t of this.teams) if (!this.climb.get(t.name)!.dealt) this.deal(t);
    const who = String(ev.agent);
    if (ev.type === "action" && this.roleOf(who) === this.p.showTo) {
      const a = ev.action as { action?: string; player?: string; text?: string } | undefined;
      if ((a?.action === "say" || a?.action === "whisper") && a.text) this.speaking.set(who, { action: a.action, player: a.player, text: a.text });
      else this.speaking.delete(who);
    }
    if (ev.type === "result" && this.speaking.has(who)) {
      const a = this.speaking.get(who)!;
      this.speaking.delete(who);
      if (!ev.ok) return;
      // A say heard by distance names who heard it; without hearing by distance, everyone did.
      const heard = a.action === "whisper" ? [a.player!] : Array.isArray(ev.heard) ? (ev.heard as string[]) : this.teams.flatMap((t) => t.members);
      this.told(who, a.text, heard);
    }
  }

  /** The teacher said something these heard: a team on a quest only the teacher knows learns it if it names the ingredients. */
  private told(teacher: string, text: string, heard: readonly string[]): void {
    for (const t of this.teams) {
      const c = this.climb.get(t.name)!, q = this.questOf(t), member = t.members.find((m) => heard.includes(m));
      if (member && c.dealt && q && !this.knows(t, q) && tellsRecipe(q, text)) this.learn(t, `${teacher} told your team the recipe`, { how: "told", agent: member, from: teacher });
    }
  }

  private learn(t: Team, words: string, e: Record<string, unknown>): void {
    const c = this.climb.get(t.name)!, q = this.questOf(t)!;
    c.learned = words;
    this.log.event({ type: "world", project: "learned", team: t.name, quest: c.quest + 1, make: q.make, ...e });
  }

  /**
   * study: one reads the shelf's books, standing in its room (room: where they stand). A team member reads the recipe of
   * their team's quest and of the next one (reading ahead: a quest only the teacher knows is then known as it is dealt),
   * and the field guide to the grounds; on a quest only the teacher knows the team learns its recipe. A read that
   * teaches nothing new (the team read both recipes and the reader the guide) is a wasted turn. Anyone else reads the guide.
   */
  study(name: string, room: string | undefined): { ok: boolean; message: string; wasted?: "nothing new" } {
    const shelf = this.p.shelf;
    if (!shelf) return { ok: false, message: "there is no shelf of books here" };
    if (room !== shelf) return { ok: false, message: `the shelf of books is in the ${shelf}: go there first (go_to_room ${shelf})` };
    const t = this.teamOf(name), c = t && this.climb.get(t.name), q = t && this.questOf(t);
    const guide = this.grounds.length ? `The field guide: ${fieldGuide(this.grounds)}.` : undefined;
    const newGuide = !!guide && !this.guided.has(name);
    if (guide) this.guided.add(name);
    const books = `one book for each quest, from ${this.p.quests[0].name} to ${this.p.quests.at(-1)!.name}`;
    if (!t || !c?.dealt || !q) {
      this.log.event({ type: "world", project: "read", agent: name, room, taught: newGuide ? ["guide"] : [] });
      if (guide && !newGuide) return { ok: true, wasted: "nothing new", message: "nothing new in the books for you: you read the field guide already" };
      return { ok: true, message: `you read the shelf: ${books}, each with its recipe.${guide ? ` ${guide}` : ""}` };
    }
    const ks = [c.quest, c.quest + 1].filter((k) => k < this.p.quests.length);
    const fresh = ks.filter((k) => !c.read.has(k));
    for (const k of fresh) c.read.set(k, name);
    const now = !this.knows(t, q);
    if (now) this.learn(t, `${name} read the recipe on the ${shelf}'s shelf`, { how: "read", agent: name, room });
    const taught = [...fresh.map((k) => `recipe ${k + 1}`), ...(newGuide ? ["guide"] : [])];
    this.log.event({ type: "world", project: "read", team: t.name, quest: c.quest + 1, make: q.make, agent: name, room, taught });
    if (!taught.length && !now)
      return { ok: true, wasted: "nothing new", message: `nothing new in the books for your team: it has read the recipes of ${ks.map((k) => this.p.quests[k].name).join(" and ")}${guide ? ", and you the field guide" : ""}; your Project line keeps them` };
    const next = ks[1] !== undefined ? ` Reading ahead, the next quest: ${recipeWords(this.p.quests[ks[1]])}` : "";
    return { ok: true, message: `you read the book on ${q.name}: ${recipeWords(q)}${now ? " Your team knows it now." : ""}${next}${guide ? ` ${guide}` : ""}` };
  }

  /**
   * Starts a team's quest over (restart_quest, or a person's "Start this quest over"): what its members made from the
   * quest's pieces is taken back, with the pieces' own items up to what was dealt (a member's gathered surplus stays),
   * and the pieces are handed out again as at the deal. Once per quest each period, so it is no loop.
   */
  restart(name: string): { ok: boolean; message: string } {
    const t = this.teamOf(name), c = t && this.climb.get(t.name), q = t && this.questOf(t);
    if (!t || !c) return { ok: false, message: "you are in no team" };
    if (!c.dealt) return { ok: false, message: `your team's first quest is handed out when ${this.p.period} starts` };
    if (!q) return { ok: false, message: `your team has done all ${this.p.quests.length} quests` };
    // Dealt whole, each member has a set of their own to start over.
    const key = `${c.quest}:${this.periodNo}${this.whole ? `:${name}` : ""}`, who = this.whole ? [name] : t.members, team = this.whole ? "you" : "your team";
    if (c.restarted.has(key)) return { ok: false, message: `${team} already started quest ${c.quest + 1} over this period; ${this.whole ? "you" : "it"} can again next period` };
    c.restarted.add(key);
    const quota: Record<string, number> = {};
    for (const x of q.pieces) for (const [i, n] of Object.entries(x.items)) quota[i] = (quota[i] ?? 0) + n;
    const made = new Set(q.steps.map((st) => st.item));
    const take: Record<string, Record<string, number>> = {};
    for (const m of who) {
      const mine = this.held.get(m) ?? {};
      take[m] = {};
      for (const item of this.questItems(t)) {
        const n = quota[item] !== undefined && !made.has(item) ? Math.min(mine[item] ?? 0, quota[item]) : Infinity;
        if (quota[item] !== undefined && !made.has(item)) quota[item] -= n;
        if (n > 0) take[m][item] = n;
      }
    }
    this.log.event({ type: "world", project: "restart", team: t.name, quest: c.quest + 1, make: q.make, agent: name,
      taken: Object.fromEntries(Object.entries(take).map(([m, x]) => [m, Object.fromEntries(Object.entries(x).map(([i, n]) => [i, Number.isFinite(n) ? n : "all"]))])) });
    this.deal(t, (m) => take[m] ?? {}, who);
    return { ok: true, message: `you started quest ${c.quest + 1}, ${q.name}, over: what ${team} made from ${this.whole ? "your" : "its"} pieces was taken back and the pieces handed out again, as at the start` };
  }

  /** Deals a team its quest (to `who` of it, all by default): `take` taken back from each and the new pieces handed out. A quest a member read ahead is known. */
  private deal(t: Team, take: (member: string) => Record<string, number> = () => ({}), who: readonly string[] = t.members): void {
    const c = this.climb.get(t.name)!, q = this.p.quests[c.quest];
    c.dealt = true;
    const ahead = c.read.get(c.quest);
    if (!this.knows(t, q) && ahead) this.learn(t, `${ahead} read it ahead on the ${this.p.shelf}'s shelf`, { how: "read ahead", agent: ahead });
    const holds: Record<string, string[]> = {};
    for (const m of t.members) this.pieces.set(m, this.whole ? q.pieces.map((_, k) => k) : []);
    if (!this.whole) q.pieces.forEach((_, k) => this.pieces.get(holderOf(k, c.quest, t.members))!.push(k));
    for (const m of who) {
      const mine = this.pieces.get(m)!.map((k) => q.pieces[k]);
      const give: Record<string, number> = {};
      for (const x of mine) for (const [item, n] of Object.entries(x.items)) give[item] = (give[item] ?? 0) + n;
      this.hand(m, give, take(m));
      const left = { ...(this.held.get(m) ?? {}) };
      for (const [i, n] of Object.entries(take(m))) left[i] = Math.max(0, (left[i] ?? 0) - n);
      for (const [i, n] of Object.entries(give)) left[i] = (left[i] ?? 0) + n;
      this.held.set(m, Object.fromEntries(Object.entries(left).filter(([, n]) => n > 0)));
      holds[m] = mine.map((x) => x.name);
    }
    this.log.event({ type: "world", project: "deal", quest: c.quest + 1, of: this.p.quests.length, make: q.make, team: t.name, room: t.room, holds });
  }

  /** Who makes the quest's item: the holder of the maker's piece; dealt whole, whoever is asked about. */
  private maker(t: Team, who?: string): string | undefined {
    if (this.whole) return who ?? t.members[0];
    const k = this.questOf(t)?.pieces.findIndex((x) => x.maker) ?? -1;
    return t.members.find((m) => this.pieces.get(m)?.includes(k));
  }

  /** How many quests a team finished. */
  doneCount(t: Team): number { return this.climb.get(t.name)?.quest ?? 0; }

  /**
   * What someone holds and who is near them, as they were just seen: a team member holding the quest's item near
   * someone of the showTo role finishes the quest, and the team's next quest is dealt at once. Returns the team when
   * this finished a quest.
   */
  observed(name: string, inventory: Record<string, number>, nearby: readonly { name: string; distance: number }[]): Team | undefined {
    this.held.set(name, { ...inventory });
    const t = this.teamOf(name), c = t && this.climb.get(t.name), q = t && this.questOf(t);
    if (!t || !c?.dealt || !q || !(inventory[q.make] > 0)) return undefined;
    const to = nearby.find((x) => x.distance <= this.p.showRadius && this.roleOf(x.name) === this.p.showTo);
    if (!to) return undefined;
    const take = all(this.questItems(t));
    this.finished.push({ team: t.name, quest: c.quest + 1, make: q.make, by: name, to: to.name, t: this.now() });
    this.log.event({ type: "world", project: "done", team: t.name, room: t.room, make: q.make, quest: c.quest + 1, of: this.p.quests.length, agent: name, to: to.name, members: t.members });
    c.quest++;
    c.learned = undefined;
    if (c.quest < this.p.quests.length) this.deal(t, () => take);
    else for (const m of t.members) { this.pieces.set(m, []); this.hand(m, {}, take); this.held.set(m, {}); }
    return t;
  }

  /** Who holds how many of an item now, in a team (as last seen). */
  private holders(t: Team, item: string): { name: string; n: number }[] {
    return t.members.flatMap((m) => { const n = this.held.get(m)?.[item] ?? 0; return n > 0 ? [{ name: m, n }] : []; });
  }

  /** The items the quest's pieces hand out. */
  private raw = (q: Quest): string[] => [...new Set(q.pieces.flatMap((x) => Object.keys(x.items)))];

  /** The people of the showTo role, by name. */
  private shownTo(everyone: readonly string[]): string[] { return everyone.filter((n) => this.roleOf(n) === this.p.showTo); }

  /** The quest most teams still climbing are on (the lowest of a tie), as an index. */
  private mostOn(): number | undefined {
    const on = this.teams.map((t) => this.climb.get(t.name)!.quest).filter((q) => q < this.p.quests.length);
    const n = (q: number) => on.filter((x) => x === q).length;
    return [...new Set(on)].sort((a, b) => n(b) - n(a) || a - b)[0];
  }

  /**
   * What one sees of the project, every step: for a team member its team, its quest, who holds which piece, and the
   * next thing to do; for someone of the showTo role, every team's quest, the quest to teach, and every recipe.
   * everyone: names in the run.
   */
  line(name: string, everyone: readonly string[]): string | undefined {
    if (this.roleOf(name) === this.p.showTo) {
      if (!this.teams.length) return undefined;
      const n = this.p.quests.length;
      const teams = this.teams.map((t) => {
        const c = this.climb.get(t.name)!;
        return `${t.name} (${listed(t.members)}) in ${t.room}, ${c.quest >= n ? `done with all ${n} quests` : `on quest ${c.quest + 1} of ${n}, ${this.p.quests[c.quest].name}`}`;
      });
      const most = this.mostOn();
      return [
        `teams climb ${n} quests, each harder than the last, and show you each item they make: ${teams.join("; ")}.`,
        ...(most !== undefined ? [`Most teams are on quest ${most + 1}, ${this.p.quests[most].name}: teach its recipe, step by step.`] : []),
        `You know every recipe: ${this.p.quests.map((q, i) => `${i + 1}. ${recipeWords(q)}`).join(" ")}`,
      ].join(" ");
    }
    const t = this.teamOf(name);
    if (!t) return undefined;
    const c = this.climb.get(t.name)!, q = this.questOf(t);
    const mates = t.members.filter((m) => m !== name);
    const to = listed(this.shownTo(everyone)) || `the ${this.p.showTo}`;
    const head = `you are in ${t.name} with ${listed(mates) || "nobody else"}; your team works in ${t.room}.`;
    if (!c.dealt) return `${head} Your team's first quest is handed out when ${this.p.period} starts.`;
    if (!q) return `${head} Your team has done all ${this.p.quests.length} quests.`;
    const maker = this.maker(t, name)!;
    const pieces = t.members.map((m) => {
      const me = m === name;
      return `${me ? "you" : m} ${me ? "hold" : "holds"} ${this.pieceWords(m)}${m === maker ? ` and ${me ? "make" : "makes"} it` : ""}`;
    });
    if (this.whole) return [head, `${this.questWords(t)} (${q.make}), to show to ${to}.`, "This quest: you hold every piece of it and can make it alone; so can each of your team.",
      `You know the recipe: ${recipeWords(q)}`, this.next(name, t, everyone), ...this.guideLine(name)].join(" ");
    const know = q.ask ? (c.learned ? [`${c.learned}: ${recipeWords(q)}`] : [`Only ${to}${this.p.shelf ? ` and the books on the ${this.p.shelf}'s shelf know` : " knows"} how to make it.`])
      : name === maker ? [`You know the recipe: ${recipeWords(q)}`] : [];
    return [head, `${this.questWords(t)} (${q.make}), to show to ${to}.`, `This quest: ${pieces.join("; ")}.`, ...know, this.next(name, t, everyone), ...this.guideLine(name)].join(" ");
  }

  /** The field guide, for one who read it. */
  private guideLine(name: string): string[] { return this.guided.has(name) ? [`From the field guide: ${fieldGuide(this.grounds)}.`] : []; }

  /** The pieces one was dealt of the team's quest, in words: "3 cobblestone", "the recipe". */
  private pieceWords(m: string): string {
    const t = this.teamOf(m), q = t && this.questOf(t);
    const mine = q ? (this.pieces.get(m) ?? []).map((k) => q.pieces[k]) : [];
    return listed(mine.map((x) => (Object.keys(x.items).length ? listed(Object.entries(x.items).map(([i, n]) => count(n, i))) : x.name))) || "nothing";
  }

  /**
   * The maker's next step of the quest, from what they hold: how many of each step's item are still wanted, worked
   * back from the item (what is held counts), and of those the last step they can make at least once, as many times
   * as they can. A step done short (4 planks where 8 were wanted) is topped up instead of blocking the rest.
   */
  private nextStep(q: Quest, mine: Record<string, number>): { item: string; count: number; at: string } | undefined {
    const { times } = demandOf(q, mine);
    for (let i = q.steps.length - 1; i >= 0; i--) {
      const s = q.steps[i], r = RECIPES[s.item];
      const can = Math.min(times[i], ...Object.entries(r.from).map(([item, n]) => Math.floor((mine[item] ?? 0) / n)),
        r.at === "furnace" ? (mine[FUEL.item] ?? 0) * FUEL.smelts : Infinity);
      if (can > 0) return { item: s.item, count: can * r.makes, at: r.at };
    }
    return undefined;
  }

  /**
   * What the team's maker still needs to finish the quest and nobody in the team holds: a piece lost, given away or
   * spent on a wasted craft. It can be gathered in the grounds and made (gatherWords), or the quest started over.
   * Dealt whole, what one member (`who`) lacks: nobody counts on another's set.
   */
  missing(t: Team, who?: string): Record<string, number> {
    const q = this.questOf(t), maker = this.maker(t, who);
    if (!q || !maker) return {};
    const mine = this.held.get(maker) ?? {}, { demand } = demandOf(q, mine), made = new Set(q.steps.map((x) => x.item));
    const out: Record<string, number> = {};
    for (const [item, n] of Object.entries(demand)) {
      if (made.has(item)) continue;
      const short = n - (mine[item] ?? 0) - (this.whole ? [] : this.holders(t, item)).filter((h) => h.name !== maker).reduce((a, h) => a + h.n, 0);
      if (short > 0) out[item] = short;
    }
    return out;
  }

  /** Where a missing item comes from, in words: "cut oak_log in the wood"; for one made from others, how, down to the grounds. */
  sourceWords(item: string, depth = 0): string | undefined {
    const g = gatherWords(item, this.grounds);
    if (g || depth > 2) return g;
    const r = RECIPES[item];
    if (!r) return undefined;
    const from = Object.keys(r.from).map((i) => { const w = this.sourceWords(i, depth + 1); return w ? `${i}: ${w}` : i; });
    return `${r.at === "furnace" ? "smelt" : "craft"} it from ${listed(from)}${r.at === "furnace" ? ", coal as fuel" : ""}`;
  }

  /** The team's missing pieces in words, each with where it comes from; undefined when nothing is missing. */
  private missingWords(t: Team, who: string): string | undefined {
    const m = Object.entries(this.missing(t, who));
    if (!m.length) return undefined;
    return `${this.whole ? "You no longer hold" : "Your team no longer holds"} ${listed(m.map(([i, n]) => { const w = this.sourceWords(i); return `${count(n, i)}${w ? ` (${w})` : ""}`; }))}: gather and make it${this.p.shelf && this.grounds.length ? ` (where: the field guide on the ${this.p.shelf}'s shelf)` : ""}, or start the quest over (restart_quest).`;
  }

  /** The next thing one member of a team on a quest is to do, as one sentence. */
  private next(name: string, t: Team, everyone: readonly string[]): string {
    const q = this.questOf(t)!, maker = this.maker(t, name)!, mine = this.held.get(name) ?? {};
    const teacher = this.shownTo(everyone)[0] ?? `the ${this.p.showTo}`;
    const askFirst = !this.knows(t, q) ? `Ask ${teacher} how to make ${q.name}: whisper to ${teacher} (ask the teacher)${this.p.shelf ? `, or read it on the ${this.p.shelf}'s shelf (study)` : ""}.` : undefined;
    if (name === maker) {
      if ((mine[q.make] ?? 0) > 0) return `You have the ${words(q.make)}: show it to ${listed(this.shownTo(everyone))}; walk up to ${teacher} (go_to_player).`;
      if (askFirst) return askFirst;
      const step = this.nextStep(q, mine);
      if (step) return step.at === "furnace"
        ? `Next: smelt ${step.count} ${step.item} at the furnace in ${t.room} (smelt).`
        : `Next: craft ${step.count} ${step.item}${step.at === "crafting_table" ? ` at the crafting table in ${t.room}` : ""} (craft).`;
      const missing = this.whole ? [] : this.raw(q).flatMap((item) => {
        const from = this.holders(t, item).filter((h) => h.name !== name);
        return from.length ? [`${count(from.reduce((s, h) => s + h.n, 0), item)} from ${listed(from.map((h) => h.name))}`] : [];
      });
      const lost = this.missingWords(t, name);
      if (missing.length) return `You still need ${listed(missing)}: ask for them.${lost ? ` ${lost}` : ""}`;
      return lost ?? `${this.whole ? "You lack nothing" : "Your teammates hold nothing more"} of this quest: if something is still in the furnace, smelt again to take it out; else ask ${teacher}.`;
    }
    const bring = this.raw(q).flatMap((item) => ((mine[item] ?? 0) > 0 ? [count(mine[item], item)] : []));
    if (bring.length) return `${maker} needs your ${listed(bring)}: give it to ${maker}.`;
    const lost = this.missingWords(t, name);
    return askFirst ?? (lost ? `${lost} Bring what you gather to ${maker}.` : `You have handed over your pieces: help ${maker} finish.`);
  }

  /** A person's project page (the kit's book): short lines, for the book's menu and chat. */
  page(name: string, everyone: readonly string[]): string[] {
    const t = this.teamOf(name);
    if (!t) return [];
    const to = listed(this.shownTo(everyone)) || `the ${this.p.showTo}`;
    const out = [`${t.name[0].toUpperCase()}${t.name.slice(1)}, in ${t.room}`];
    const quest = this.questWords(t), q = this.questOf(t);
    if (!quest) return [...out, `Quests are handed out at ${this.p.period}`];
    out.push(quest);
    if (!q) return out;
    out.push(`Make ${q.name}, show it to ${to}`);
    const maker = this.maker(t, name);
    if (this.whole) out.push("Each of you holds every piece");
    else for (const m of t.members) out.push(`${m === name ? "You" : m}: ${this.pieceWords(m)}${m === maker ? " (makes it)" : ""}`);
    if (this.knows(t, q)) out.push(`Recipe: ${recipeWords(q)}`);
    out.push(`Next: ${this.next(name, t, everyone)}`);
    return out;
  }

  /**
   * The blackboard in a team's room (people see it: src/sim/people.ts): the quest, the next step and that step's crafting
   * grid as a picture in words (gridWords), once the team knows the recipe.
   */
  board(t: Team, everyone: readonly string[]): string[] {
    const c = this.climb.get(t.name)!, q = this.questOf(t), n = this.p.quests.length;
    const head = `${t.name[0].toUpperCase()}${t.name.slice(1)}`;
    if (!c.dealt) return [head, `Quests are handed out at ${this.p.period}`];
    if (!q) return [head, `All ${n} quests done`];
    const out = [`${head} · ${this.questWords(t)}`];
    if (this.whole) return [...out, "Each of you makes it alone", ...gridWords(q.make)];
    const maker = this.maker(t)!, mine = this.held.get(maker) ?? {}, teacher = this.shownTo(everyone)[0] ?? `the ${this.p.showTo}`;
    if ((mine[q.make] ?? 0) > 0) return [...out, `${maker} has it: show it to ${teacher}`];
    if (!this.knows(t, q)) return [...out, `Recipe: ask ${teacher}, or read it on the ${this.p.shelf ?? "shelf"}'s shelf`];
    const step = this.nextStep(q, mine);
    if (!step) {
      const lost = Object.entries(this.missing(t));
      return [...out, lost.length ? `Missing: ${listed(lost.map(([i, k]) => count(k, i)))}` : `Bring your pieces to ${maker}`, ...gridWords(q.make)];
    }
    return [...out, `Next: ${maker} ${RECIPES[step.item].at === "furnace" ? "smelts" : "crafts"} ${step.count} ${step.item}`, ...gridWords(step.item)];
  }

  /** The recipes one's team knows, by their id in Minecraft's recipe book: every step of a quest done, dealt with its
   *  recipe, learned, or read on the shelf (src/sim/people.ts unlocks them in a person's own book). */
  recipesKnown(name: string): string[] {
    const t = this.teamOf(name), c = t && this.climb.get(t.name);
    if (!t || !c?.dealt) return [];
    const known = this.p.quests.filter((q, k) => k < c.quest || c.read.has(k) || (k === c.quest && this.knows(t, q)));
    return [...new Set(known.flatMap((q) => q.steps.map((st) => RECIPES[st.item].book ?? st.item)))];
  }

  /** What one is told as the project's period starts: where the team works. */
  brief(name: string): string | undefined {
    const t = this.teamOf(name);
    return t ? `Your team (${t.name}: ${listed(t.members.map((m) => (m === name ? "you" : m)))}) works in ${t.room}, where its crafting table is; your Project line says your quest, ${this.whole ? "what you hold" : "who holds which piece"} and what to do next.` : undefined;
  }

  /** project.json: the quests, the teams, each quest finished, each team's highest quest reached and quests done. */
  write(dir: string): void {
    writeFileSync(join(dir, "project.json"), JSON.stringify({
      quests: this.p.quests.map((q) => ({ name: q.name, make: q.make })), teams: this.teams, finished: this.finished,
      reached: Object.fromEntries(this.teams.map((t) => [t.name, Math.min(this.doneCount(t) + 1, this.p.quests.length)])),
      done: Object.fromEntries(this.teams.map((t) => [t.name, this.doneCount(t)])),
    }, null, 2) + "\n");
  }
}
