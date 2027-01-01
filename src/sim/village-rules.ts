/**
 * What the open world does about its people while a run lasts (docs/wild.md, "A village"): it ages them, lets two raise a
 * child, ends a long life, and answers what is put together. It tells each one what a person would know of themselves, and
 * decides nothing for them.
 */
import type { Action, ActionName } from "../agent/actions.js";
import type { Observation } from "../agent/observation.js";
import { FOOD_POINTS } from "../world/food.js";
import { type Secret, secretWords, toldIn, tryTogether } from "../world/secrets.js";
import type { Guests } from "./guests.js";
import type { RunLog } from "./log.js";
import type { ActionResult, VillageSide } from "./run.js";
import { Talk } from "./talk.js";
import { DOING, QUIET_TICKS, felt, metBy, talkedOut } from "./wants.js";
import { ADULT_AT, LAST_CHILD_AT, OLD_AT, type Village, type Villager, WALKS_AT, ageOn, cannotRaise, child, dyingToday, living, walking } from "./village.js";

/** Within this many blocks one is beside a person already. */
const BESIDE = 3;
/** Not seen for this long, in ticks, someone is missed: a day. */
const MISSED = 24000;
/** From how near one comes upon the dead, in blocks. */
const FOUND_BLOCKS = 12;
/** The dead lie unfound for at most this many sunrises. */
const UNFOUND_DAYS = 2;
/** For so many days a death that was not final is spoken of. */
const FELL_DAYS = 2;
/** What is left of the dead, to be carried, given or laid down: a block of the game. */
const REMAINS = "skeleton_skull";
/** Words that tell a death, beside the name of who died. */
const TELLS_DEATH = /\b(dead|died|dies|death|drown\w*|killed|starved|body|bury|buried|grave)\b/i;
/** How much one keeps of what was said about a child, in characters. */
const KEPT = 280;
/** What raising a child takes: food put by, in points of the food bar, taken from both. */
export const CHILD_FOOD = 20;
/** How far from them a bed, or someone who needs one, counts. */
export const HOME_BLOCKS = 24;

/** What is done with the hands and changes who has what: whoever is there sees it. Blocks and hits are seen by the bodies. */
const SHOWS: ReadonlySet<ActionName> = new Set(["take", "store", "give", "craft", "smelt", "eat", "plant", "breed", "milk", "combine"]);

/** What one remembers having done, besides that. */
const DEEDS: ReadonlySet<ActionName> = new Set([...SHOWS, "collect", "hunt"]);
/** How many of the last things done one remembers, today's and yesterday's. */
const REMEMBERED = 12;

/** What was done, from what the doer was told of it, without its first word. */
function deed(a: Action, message: string): string | undefined {
  const what = DEEDS.has(a.action) ? /^you ([^;]+)/.exec(message)?.[1] : undefined;
  if (!what) return undefined;
  const chest = /; the chest at (-?\d+ -?\d+ -?\d+) holds/.exec(message)?.[1];
  return `${what}${chest ? `, ${a.action === "take" ? "out of" : "in"} the chest at ${chest}` : ""}`;
}

/** What was done as another saw it, from what the doer was told of it: "you took 4 bread; the chest …" → "Joan took 4 bread". */
export function sight(name: string, a: Action, message: string): string | undefined {
  const what = SHOWS.has(a.action) ? deed(a, message) : undefined;
  return what && `${name} ${what}`;
}

/** The world's side: what people hold, beds, and Minecraft's own means. */
export interface VillageWorld {
  held(name: string): Record<string, number>;
  /** Takes and gives items at once. */
  hand(name: string, give: Record<string, number>, take: Record<string, number>): void;
  /** Beds near one, and people near one, itself among them. */
  bedsNear(name: string): number;
  peopleNear(name: string): number;
  /** Ends a life that has reached its end. */
  end(name: string): void;
  /** Makes a body the size of its age (1: full grown). */
  size(name: string, scale: number): void;
  asleep(name: string): boolean;
  where(name: string): { x: number; y: number; z: number } | undefined;
  /** Tells whoever has one in sight what they saw of it; who that was. */
  show(name: string, what: string): string[];
  /** Ticks since the world's first sunrise. */
  now(): number;
}

/** A child of five is a little over half as tall, and grown at sixteen. */
export const scaleAt = (age: number): number => Math.round(Math.min(1, 0.6 + (0.4 * (age - WALKS_AT)) / (ADULT_AT - WALKS_AT)) * 100) / 100;

export class VillageRules implements VillageSide {
  day = 1;
  /** Set by who watches for people the world holds fast (src/sim/stuck.ts). */
  tried?: VillageSide["tried"];
  /** Who chose to raise a child with whom today, and the name they would give it. */
  private wishes = new Map<string, { with: string; name?: string }>();
  private endsToday = new Set<string>();
  /** Who died today where people play, until the next sunrise. */
  private down = new Set<string>();
  /** Nobody can think any more (the run's calls are spent): all stand still until it ends. */
  spent = false;
  private talk = new Talk();
  /** Since when each has had nobody near. */
  private alone = new Map<string, number>();
  /** How many things each has said since it last did any. */
  private said = new Map<string, number>();

  constructor(readonly village: Village, private world: VillageWorld, private log: RunLog, private secrets: readonly Secret[] = [], private sayRadius = Infinity, private whisperRadius = Infinity,
    /** The people who play here. With them nobody's death is final, and nobody dies of age: the village never empties. */
    private guests?: Guests) {}

  private event(kind: string, more: Record<string, unknown>): void { this.log.event({ type: "world", village: kind, day: this.day, ...more }); }
  private person(name: string) { return living(this.village).find((p) => p.name === name); }

  /** What a sunrise brings: a year more for everyone, the children expected, and the end of some long lives. */
  morning(day: number): void {
    this.day = day;
    this.wishes.clear();
    for (const e of this.village.expecting.splice(0)) {
      if (!e.parents.some((n) => this.person(n))) continue; // nobody is left to raise it
      const c = child(this.village, e.parents, e.name, day);
      this.village.people.push(c);
      this.event("birth", { child: c.name, parents: c.parents, traits: c.traits });
    }
    for (const p of walking(this.village, day)) this.world.size(p.name, scaleAt(ageOn(p, day)));
    for (const q of this.village.people) if (q.died && day - q.died.day >= UNFOUND_DAYS && !living(this.village).some((p) => this.knowsOf(p, q))) this.comesToLight(q, day);
    if (!this.guests) for (const p of dyingToday(this.village, day)) { this.endsToday.add(p.name); this.world.end(p.name); }
  }

  /** One died: the village remembers when and of what. Returns the cause, in the village's words when age was it. */
  died(name: string, day: number, said: string): string {
    const p = this.person(name), cause = this.endsToday.has(name) && p ? `${name} died of old age at ${ageOn(p, day)}` : said;
    if (p) p.died = { day, cause, at: this.world.where(name) };
    // Whoever saw it knows, and does not go on missing them. Marc stood beside Clara, who drowned, and talked on to them (haiku-3-clara4).
    for (const n of this.world.show(name, cause)) {
      const q = this.person(n);
      if (!q) continue;
      if (p?.died) this.learns(q, p, {});
    }
    return cause;
  }

  /** One died where people play: it is gone until the next sunrise, and remembers it. */
  fell(name: string, day: number, cause: string): void {
    const p = this.person(name);
    if (p) p.fell = { day, cause };
    this.down.add(name);
    this.world.show(name, cause);
  }

  /** Who died since the last sunrise, now back. */
  rise(): string[] { const back = [...this.down]; this.down.clear(); return back; }

  away(name: string): boolean { return this.spent || this.down.has(name); }

  lines(name: string, o?: Observation): string[] {
    const p = this.person(name);
    if (!p) return [];
    const age = ageOn(p, this.day), out = [`it is day ${this.day}, and a day is a year here: you are ${age}${age >= OLD_AT ? ", and you feel your age" : age < ADULT_AT ? ", still a child" : ""}`];
    for (const [when, day] of [["yesterday", this.day - 1], ["today", this.day]] as const) {
      const did = (p.deeds ?? []).filter((d) => d.day === day).map((d) => d.what);
      if (did.length) out.push(`you remember what you did ${when}: ${did.join("; ")}`);
    }
    out.push(...this.guests?.lines(name, o?.nearbyPlayers ?? []) ?? []);
    const ago = (day: number) => (day === this.day ? "today" : day === this.day - 1 ? "yesterday" : `${this.day - day} days ago`);
    for (const q of living(this.village)) if (q.fell && this.day - q.fell.day <= FELL_DAYS) out.push(q === p ? `you died ${ago(q.fell.day)}: ${q.fell.cause}; at the next sunrise you woke before the shelter's door, hungry and with empty hands`
      : `${q.fell.cause}, ${ago(q.fell.day)}; ${this.down.has(q.name) ? "the dead of this land wake before the shelter's door at the next sunrise" : `${q.name} woke before the shelter's door at the next sunrise`}`);
    if ((this.world.held(name)[REMAINS] ?? 0) > 0) {
      const whose = this.village.people.filter((q) => q.died?.taken && !q.died.laid).map((q) => q.name);
      if (whose.length) out.push(`the ${REMAINS} you hold is what remains of ${whose.join(" or ")}: it can be carried, and laid down (place) where you choose`);
    }
    for (const s of p.saw ?? []) out.push((s.from ? `${s.from} told you, ${ago(s.day)}: ${s.cause}` : s.found ? `you came upon the body, ${ago(s.day)}: ${s.cause}` : `you were there, ${ago(s.day)}, when it happened: ${s.cause}`) + (s.laid ? `; what remains of them was laid down at ${s.laid}` : ""));
    if (!this.parent(name)) {
      const { said, heard } = p.ofChild ?? {};
      if (said) out.push(`you remember what you said to ${said.who}, ${ago(said.day)}: "${said.text}"`);
      if (heard) out.push(`you remember what ${heard.who} said to you, ${ago(heard.day)}: "${heard.text}"`);
    }
    for (const c of living(this.village)) if (c.parents?.includes(name) && ageOn(c, this.day) < WALKS_AT) {
      const other = c.parents.find((n) => n !== name)!;
      out.push(`your child ${c.name}, with ${other}, is ${ageOn(c, this.day) || "newborn"} and still too small to walk: ${this.carrier(c) === name ? "you have it with you" : `${this.carrier(c)} has it with them`}`);
    } else if (c.parents && ageOn(c, this.day) < WALKS_AT && p.seen?.[this.carrier(c)!] !== undefined) out.push(`${c.name}, child of ${c.parents.join(" and ")}, is ${ageOn(c, this.day) || "newborn"} and too small to walk: ${this.carrier(c)} has it with them`);
    for (const e of this.village.expecting) if (e.parents.includes(name)) out.push(`you and ${e.parents.find((n) => n !== name)} are to have a child, born at sunrise`);
    for (const [who, w] of this.wishes) if (w.with === name && !this.village.expecting.some((e) => e.parents.includes(who))) out.push(`${who} would like to raise a child with you${w.name ? ` and call it ${w.name}` : ""}; it is for you both to choose`);
    const gone = this.village.people.filter((q) => q.died?.day === this.day && q.name !== name && q.parents?.concat(p.parents ?? []).includes(name));
    for (const q of gone) out.push(`your child ${q.name} has died`);
    return out;
  }

  /**
   * Who has a small child with them: a parent, or whoever is left. It has no body until it walks, and one night seven looked
   * for a child of one year who had never been anywhere (haiku-3, day 12, 2026-12-29).
   */
  private carrier(c: Villager): string | undefined {
    const able = walking(this.village, this.day);
    return (c.parents?.map((n) => able.find((p) => p.name === n)).find((p) => p) ?? able[0])?.name;
  }

  /** It has a child, or is to have one. */
  private parent(name: string): boolean { return living(this.village).some((c) => c.parents?.includes(name)) || this.village.expecting.some((e) => e.parents.includes(name)); }

  /** Whoever comes by where one died finds them. Six people spent a whole day calling for Nuria, dead two days (haiku-3, 2026-12-29). */
  private comesUpon(p: Villager, me: { x: number; y: number; z: number }): void {
    for (const q of this.village.people) {
      const at = q.died?.at;
      if (!at || Math.hypot(at.x - me.x, at.y - me.y, at.z - me.z) > FOUND_BLOCKS) continue;
      if (!this.knowsOf(p, q)) { this.learns(p, q, { found: true }); this.event("found", { agent: p.name, dead: q.name }); }
      this.takesUp(p, q);
    }
  }

  /**
   * Whoever first comes by the dead takes up what is left of them. Seven walked out to carry Nuria home and laid Nuria by
   * the chest, all in words, for the land held nothing of the dead (haiku-3, day 10, 2026-12-29).
   */
  private takesUp(p: Villager, dead: Villager): void {
    if (dead.died!.taken) return;
    dead.died!.taken = true;
    this.world.hand(p.name, { [REMAINS]: 1 }, {});
    this.event("taken_up", { agent: p.name, dead: dead.name });
  }

  /** What remained of someone was laid down: whoever is there remembers where. With several unburied, the first to die. */
  private laysDown(name: string, message: string): void {
    const at = /^you (?:placed|put) skeleton_skull at (-?\d+ -?\d+ -?\d+)/.exec(message)?.[1];
    const dead = at ? this.village.people.filter((q) => q.died?.taken && !q.died.laid).sort((a, b) => a.died!.day - b.died!.day)[0] : undefined;
    if (!dead) return;
    dead.died!.laid = at;
    const there = [name, ...this.world.show(name, `${name} laid down what remains of ${dead.name}, at ${at}`)];
    for (const n of there) {
      const p = this.person(n);
      if (!p) continue;
      if (!this.knowsOf(p, dead)) this.learns(p, dead, n === name ? {} : { from: name });
      p.saw!.find((s) => s.cause === dead.died!.cause)!.laid = at;
    }
    this.event("laid_down", { agent: name, dead: dead.name, at, there });
  }

  private knowsOf(p: Villager, dead: Villager): boolean { return !!p.saw?.some((s) => s.cause === dead.died?.cause); }

  /** One knows of a death from now on, and no longer misses who died. */
  private learns(p: Villager, dead: Villager, how: { found?: boolean; from?: string }): void {
    delete p.seen?.[dead.name];
    (p.saw ??= []).push({ day: this.day, cause: dead.died!.cause, ...how });
  }

  /**
   * A body nobody has found comes to light: whoever lives nearest comes upon it, and it is theirs to tell. Without it a
   * village waits for its dead: seven put all else off for three days, a child among it, "until Nuria is found" (haiku-3),
   * and seven kept a dead man's bread for him (haiku-monsters, 2026-12-29).
   */
  private comesToLight(dead: Villager, day: number): void {
    const at = dead.died!.at, far = (p: Villager) => { const w = this.world.where(p.name); return at && w ? Math.hypot(at.x - w.x, at.y - w.y, at.z - w.z) : Infinity; };
    const [finder] = walking(this.village, day).map((p) => ({ p, d: far(p) })).sort((a, b) => a.d - b.d);
    if (!finder) return;
    this.learns(finder.p, dead, { found: true });
    this.takesUp(finder.p, dead);
    this.event("found", { agent: finder.p.name, dead: dead.name, unfound: day - dead.died!.day });
  }

  /** Who knows of a death and says so to others: they know it too. */
  private tellsDeath(name: string, text: string, heard: readonly string[]): void {
    const p = this.person(name);
    if (!p?.saw || !heard.length || !TELLS_DEATH.test(text)) return;
    for (const dead of this.village.people) {
      if (!dead.died || !this.knowsOf(p, dead) || !new RegExp(`\\b${dead.name}\\b`, "i").test(text)) continue;
      const news = heard.flatMap((n) => { const q = this.person(n); return q && !this.knowsOf(q, dead) ? [q] : []; });
      for (const q of news) this.learns(q, dead, { from: name });
      if (news.length) this.event("told_death", { agent: name, dead: dead.name, heard: news.map((q) => q.name) });
    }
  }

  /** Who lived here and has not been seen for a day or more, as one would notice; that someone died is known to who was there. */
  private missed(p: Villager, o: Observation): string[] {
    const now = this.world.now();
    // Only whom one has met here: those who settled elsewhere are strangers, not lost. Told "you have not seen Rosa for 2 days",
    // two villages that had never met spent three days searching for each other (haiku-two, 2026-12-29).
    p.seen ??= {};
    for (const q of o.nearbyPlayers) p.seen[q.name] = now;
    if (o.position) this.comesUpon(p, o.position);
    const gone = new Map<number, string[]>();
    for (const [n, t] of Object.entries(p.seen)) if (now - t >= MISSED) { const days = Math.floor((now - t) / MISSED); gone.set(days, [...(gone.get(days) ?? []), n]); }
    return [...gone].map(([days, names]) => `you have not seen ${names.join(" or ")} for ${days === 1 ? "a day" : `${days} days`}`);
  }

  act(name: string, a: Action, o: Observation): ActionResult | undefined {
    if (a.action === "say") return this.talk.say(name, a.text, o.nearbyPlayers.filter((p) => p.distance <= this.sayRadius).map((p) => p.name));
    if (a.action === "whisper" && o.nearbyPlayers.some((p) => p.name === a.player && p.distance <= this.whisperRadius)) return this.talk.say(name, a.text, [a.player]);
    if (a.action === "go_to_player" && o.nearbyPlayers.some((p) => p.name === a.player && p.distance <= BESIDE && !p.walled)) return { ok: false, wasted: "already there", message: `you are already beside ${a.player}` };
    if (a.action === "combine") return this.combine(name, a.items);
    if (a.action === "raise_child") return this.raise(name, a.player, a.name);
    return undefined;
  }

  /** A person playing said this to those near: it is something new to answer, or an echo, as anyone's words are. */
  heard(from: string, text: string, near: readonly string[]): void {
    this.talk.say(from, text, near);
    this.guests?.heard(from, text, near.filter((n) => this.person(n) && !this.away(n) && !this.asleep(n)));
  }

  /** With nothing new to say one does not go up to people either: Qwen3-8B walked round the circle instead (2026-12-29). */
  heldBack(name: string): readonly ActionName[] { return this.talk.quiet(name) && !this.guests?.owes(name) ? ["say", "whisper", "go_to_player"] : []; }

  /** What it wants and has long gone without, as it feels it; the strongest two, for nobody feels everything at once. */
  feels(name: string, o: Observation): string[] {
    const p = this.person(name), now = this.world.now();
    if (!p) return [];
    const worn = talkedOut(this.said.get(name) ?? 0), beyond = [...this.missed(p, o), ...(worn ? [worn] : [])];
    if (!p.wants) return beyond;
    const met = (p.met ??= {}), age = ageOn(p, this.day);
    if (o.nearbyPlayers.some((q) => q.distance <= this.sayRadius)) this.alone.delete(name);
    else if (!this.alone.has(name)) this.alone.set(name, now);
    else if (now - this.alone.get(name)! >= QUIET_TICKS) met.quiet = now;
    if (this.parent(name)) met.child = now;
    return [...beyond, ...p.wants.filter((w) => w !== "child" || (age >= ADULT_AT && age <= LAST_CHILD_AT))
      .map((w) => ({ unmet: now - (met[w] ??= now), w })).sort((a, b) => b.unmet - a.unmet)
      .flatMap(({ w, unmet }) => { const f = felt(w, unmet); return !f ? [] : w === "child" && !p.confided ? `${f}, and have told nobody` : f; }).slice(0, 2)];
  }

  asleep(name: string): boolean { return this.world.asleep(name); }

  /** An action of its went well: whoever is there sees it, and the wants it meets are quiet for a while. */
  did(name: string, a: Action, r: ActionResult): void {
    const seen = sight(name, a, r.message), done = deed(a, r.message);
    if (seen) this.world.show(name, seen);
    if (a.action === "say" || a.action === "whisper") { const to = a.action === "whisper" ? [a.player] : r.heard ?? []; this.guests?.spoke(name, to); this.told(name, a.text, to); this.tellsDeath(name, a.text, to); }
    if (a.action === "say" || a.action === "whisper") this.said.set(name, (this.said.get(name) ?? 0) + 1);
    else if (DOING.has(a.action)) this.said.delete(name);
    if ((a.action === "place" || a.action === "build") && a.block === REMAINS) this.laysDown(name, r.message);
    const p = this.person(name);
    // Four longed for a child from morning to night, two days running, and none said a word of it (haiku-3 and haiku-two, 2026-12-29).
    const heard = a.action === "whisper" ? [a.player] : a.action === "say" ? r.heard ?? [] : [];
    if (p && heard.length && (a.action === "whisper" || a.action === "say") && /\b(child|baby)\b/i.test(a.text)) {
      p.confided = true;
      // Vera and Marc agreed to have a child, and by the next morning neither knew of it: a mind keeps six turns (haiku-3, day 8).
      const text = a.text.length > KEPT ? `${a.text.slice(0, KEPT)}…` : a.text;
      (p.ofChild ??= {}).said = { day: this.day, who: heard.join(" and "), text };
      for (const n of heard) { const q = this.person(n); if (q) (q.ofChild ??= {}).heard = { day: this.day, who: name, text }; }
    }
    if (p && done) p.deeds = [...(p.deeds ?? []).filter((d) => d.day >= this.day - 1), { day: this.day, what: done }].slice(-REMEMBERED);
    for (const w of metBy(p?.wants ?? [], a.action)) (p!.met ??= {})[w] = this.world.now();
  }

  /** Somebody said what only a few know: the log has who told whom, and a want to teach is met. */
  private told(name: string, text: string, heard: readonly string[]): void {
    if (!heard.length) return;
    for (const s of toldIn(this.secrets, text)) {
      this.event("told", { agent: name, secret: s.id, heard: [...heard] });
      const p = this.person(name);
      if (p) (p.met ??= {}).teaching = this.world.now();
    }
  }

  private combine(name: string, items: readonly string[]): ActionResult {
    const put = [...new Set(items.map((i) => i.trim()))], held = this.world.held(name);
    const missing = put.filter((i) => !(held[i] > 0));
    if (missing.length) return { ok: false, message: `you have no ${missing.join(" and no ")}` };
    if (put.length < 2) return { ok: false, message: "it takes different things to combine" };
    const { secret, near } = tryTogether(this.secrets, put);
    this.event("combine", { agent: name, items: put, ...(secret ? { secret: secret.id } : {}), near });
    if (!secret) return { ok: false, message: near ? `for a moment something seems to come of ${put.join(", ")}, then nothing does: some of it belongs together` : `nothing comes of putting ${put.join(", ")} together` };
    this.world.hand(name, { [secret.gives.item]: secret.gives.count }, Object.fromEntries(put.map((i) => [i, 1])));
    const p = this.person(name), learned = secretWords(secret);
    if (p && !p.notes?.includes(learned)) p.notes = [...(p.notes ?? []), learned];
    return { ok: true, message: `you put ${put.join(", ")} together, and they became ${secret.gives.count} ${secret.gives.item}` };
  }

  private raise(name: string, other: string, called?: string): ActionResult {
    const v = this.village, no = cannotRaise(v, name, other, this.day);
    if (no) return { ok: false, message: `you cannot raise a child with ${other}: ${no}` };
    if (v.expecting.some((e) => e.parents.includes(name) || e.parents.includes(other))) return { ok: false, message: "one of you is already to have a child" };
    this.wishes.set(name, { with: other, name: called });
    const theirs = this.wishes.get(other);
    if (theirs?.with !== name) { this.event("wish", { agent: name, with: other }); return { ok: true, message: `you would like to raise a child with ${other}; it happens if ${other} chooses it too, today` }; }
    if (this.world.bedsNear(name) <= this.world.peopleNear(name)) return { ok: false, message: `you both want it, but there is no bed to spare within ${HOME_BLOCKS} blocks: make one more` };
    const parents: [string, string] = [other, name], take = parents.map(() => ({}) as Record<string, number>);
    let need = CHILD_FOOD;
    for (const [i, n] of parents.entries()) for (const [item, have] of Object.entries(this.world.held(n))) {
      const worth = FOOD_POINTS[item];
      if (!worth || need <= 0) continue;
      const k = Math.min(have, Math.ceil(need / worth));
      take[i][item] = k;
      need -= k * worth;
    }
    if (need > 0) return { ok: false, message: `you both want it, but you have too little food put by between you: about ${Math.ceil(need / FOOD_POINTS.bread)} more bread, or as much of other food` };
    parents.forEach((n, i) => this.world.hand(n, {}, take[i]));
    // The first to have wished it names the child.
    v.expecting.push({ parents, name: theirs.name ?? called });
    this.event("expecting", { parents, name: theirs.name ?? called });
    return { ok: true, message: `you and ${other} are to have a child, born at sunrise` };
  }
}
