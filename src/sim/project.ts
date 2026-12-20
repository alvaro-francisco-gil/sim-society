/**
 * A team project: the jigsaw classroom (Aronson's), so students need each other (docs/institutions.md, "A
 * project"). The students (people first, then agents in the scenario's order) are dealt into teams, one per
 * room. Each time the project's period starts the pieces are dealt anew, each member one piece in turn (the
 * recipe, the cobblestone, the sticks), so no member can finish alone, and a different piece each day. The
 * holder of the maker's piece makes the item from what the others bring. A team is done when one of its members
 * holds the item near someone of the `showTo` role: a `world` event `project: "done"`, which an economy's
 * `project` rule pays every member for (src/sim/economy.ts). Every agent sees its team, who holds what and
 * what is still missing in a Project line; people see it on the kit (src/sim/people.ts).
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { RunEvent, RunLog } from "./log.js";

const Item = z.string().regex(/^[a-z_]+$/, "a Minecraft item id, e.g. stone_pickaxe");

export const Piece = z.object({
  /** What its holder is said to hold when it is no items ("the recipe"). */
  name: z.string().min(1),
  /** The items its holder is handed at each deal. */
  items: z.record(Item, z.number().int().min(1).max(64)).default({}),
  /** What its holder knows, in its Project line (the recipe). */
  know: z.string().optional(),
  /** Its holder makes the item: the others bring their pieces to them. Exactly one piece is the maker's. */
  maker: z.boolean().default(false),
});
export type Piece = z.infer<typeof Piece>;

export const Project = z.object({
  /** The item a team makes and shows. */
  make: Item,
  /** The timetable period teams work in, each in its room; each time it starts, the pieces are dealt anew. */
  period: z.string(),
  /** One named room per team: as many teams as rooms. */
  rooms: z.array(z.string()).min(1),
  /** The role dealt into teams. */
  role: z.string().default("student"),
  /** The role a finished item is shown to. */
  showTo: z.string().default("teacher"),
  /** How near someone of that role the item must be held, in blocks. */
  showRadius: z.number().positive().default(6),
  pieces: z.array(Piece).min(2),
});
export type Project = z.infer<typeof Project>;

/** What a project needs from the rest of its scenario. */
export function projectProblems(p: Project, o: { periods: string[]; rooms: () => string[] }): string[] {
  const out: string[] = [];
  if (!o.periods.includes(p.period)) out.push(`the project is worked on in period ${p.period}, which is not in the timetable`);
  for (const r of p.rooms) if (!o.rooms().includes(r)) out.push(`team room ${r} is not a named room of the scenario's schematic buildings`);
  if (new Set(p.rooms).size !== p.rooms.length) out.push("two teams share a room");
  if (p.pieces.filter((x) => x.maker).length !== 1) out.push("exactly one piece is the maker's");
  return out;
}

export interface Team { name: string; room: string; members: string[] }

/** Teams of near-equal size, filled in order, one per room while each team has two members at least: alone, a
 *  member would hold every piece. Rooms left over have no team. */
export function formTeams(members: readonly string[], rooms: readonly string[]): Team[] {
  const n = Math.max(1, Math.min(rooms.length, Math.floor(members.length / 2))), size = Math.ceil(members.length / n);
  return rooms.slice(0, n).map((room, i) => ({ name: `team ${i + 1}`, room, members: members.slice(i * size, (i + 1) * size) })).filter((t) => t.members.length);
}

/** Which member holds piece k in round r (0 first): each round every piece moves on to the next member. */
export const holderOf = (k: number, round: number, members: readonly string[]): string => members[(k + round) % members.length];

/** Hands items to a body or a person: `give` added, every item of `take` taken away first. */
export type Hand = (name: string, give: Record<string, number>, take: readonly string[]) => void;

const words = (item: string) => item.replace(/_/g, " ");
const count = (n: number, item: string) => `${n} ${item}`;
/** "a", "a and b", "a, b and c". */
const listed = (xs: readonly string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

/** The project while a run lasts: teams, the round's pieces, what each holds, and who is done. */
export class ProjectRules {
  teams: Team[] = [];
  /** Rounds dealt so far: each start of the project's period is one. */
  round = 0;
  /** Which pieces each holds this round, by index. */
  private pieces = new Map<string, number[]>();
  /** The round each team last finished. */
  private doneIn = new Map<string, number>();
  /** What each holds, as last seen. */
  private held = new Map<string, Record<string, number>>();
  private finished: { team: string; round: number; by: string; to: string; t: number }[] = [];

  constructor(readonly p: Project, private log: RunLog, private hand: Hand, private roleOf: (name: string) => string, private now: () => number = () => 0) {
    log.listen((ev) => this.onEvent(ev));
  }

  /** The teams, from everyone in the run (people first, as they are dealt first): those of the project's role. */
  form(everyone: readonly string[]): void {
    this.teams = formTeams(everyone.filter((n) => this.roleOf(n) === this.p.role), this.p.rooms);
    this.log.event({ type: "world", project: "teams", make: this.p.make, teams: this.teams });
  }

  teamOf(name: string): Team | undefined { return this.teams.find((t) => t.members.includes(name)); }

  /** Is the project's period on now? (a period's name, without the day). */
  isPeriod(name: string | undefined): boolean { return name === this.p.period; }

  private onEvent(ev: RunEvent): void {
    if (ev.type === "institution" && ev.kind === "period" && ev.name === this.p.period) this.deal();
  }

  /** A new round: every member's pieces taken back and the new ones handed out, each piece to the next member. */
  deal(): void {
    const take = [...new Set([this.p.make, ...this.p.pieces.flatMap((x) => Object.keys(x.items))])];
    for (const t of this.teams) {
      const holds: Record<string, string[]> = {};
      for (const m of t.members) this.pieces.set(m, []);
      this.p.pieces.forEach((_, k) => this.pieces.get(holderOf(k, this.round, t.members))!.push(k));
      for (const m of t.members) {
        const mine = this.pieces.get(m)!.map((k) => this.p.pieces[k]);
        const give: Record<string, number> = {};
        for (const x of mine) for (const [item, n] of Object.entries(x.items)) give[item] = (give[item] ?? 0) + n;
        this.hand(m, give, take);
        this.held.set(m, { ...give });
        holds[m] = mine.map((x) => x.name);
      }
      this.log.event({ type: "world", project: "deal", round: this.round + 1, team: t.name, room: t.room, holds });
    }
    this.round++;
  }

  private maker(t: Team): string | undefined {
    const k = this.p.pieces.findIndex((x) => x.maker);
    return t.members.find((m) => this.pieces.get(m)?.includes(k));
  }

  isDone(t: Team): boolean { return this.round > 0 && this.doneIn.get(t.name) === this.round; }

  /**
   * What someone holds and who is near them, as they were just seen: a team member holding the item near someone
   * of the showTo role finishes the team's round. Returns the team when this finished it.
   */
  observed(name: string, inventory: Record<string, number>, nearby: readonly { name: string; distance: number }[]): Team | undefined {
    this.held.set(name, { ...inventory });
    const t = this.teamOf(name);
    if (!t || this.round === 0 || this.isDone(t) || !(inventory[this.p.make] > 0)) return undefined;
    const to = nearby.find((x) => x.distance <= this.p.showRadius && this.roleOf(x.name) === this.p.showTo);
    if (!to) return undefined;
    this.doneIn.set(t.name, this.round);
    this.finished.push({ team: t.name, round: this.round, by: name, to: to.name, t: this.now() });
    this.log.event({ type: "world", project: "done", team: t.name, room: t.room, make: this.p.make, round: this.round, agent: name, to: to.name, members: t.members });
    return t;
  }

  /** Who holds how many of an item now, in a team (as last seen). */
  private holders(t: Team, item: string): { name: string; n: number }[] {
    return t.members.flatMap((m) => { const n = this.held.get(m)?.[item] ?? 0; return n > 0 ? [{ name: m, n }] : []; });
  }

  /** The items a maker needs, in all. */
  private need(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const x of this.p.pieces) for (const [item, n] of Object.entries(x.items)) out[item] = (out[item] ?? 0) + n;
    return out;
  }

  /** The people of the showTo role, by name. */
  private shownTo(everyone: readonly string[]): string[] { return everyone.filter((n) => this.roleOf(n) === this.p.showTo); }

  /**
   * What one sees of the project, every step: for a team member its team, who holds which piece, and the next
   * thing to do; for someone of the showTo role, every team and whether it is done. everyone: names in the run.
   */
  line(name: string, everyone: readonly string[]): string | undefined {
    const make = words(this.p.make);
    if (this.roleOf(name) === this.p.showTo) {
      if (!this.teams.length) return undefined;
      const teams = this.teams.map((t) => `${t.name} (${listed(t.members)}) in ${t.room}${this.round ? `, ${this.isDone(t) ? "done" : "not done yet"}` : ""}`);
      return `teams make a ${make} (${this.p.make}) and show it to you: ${teams.join("; ")}.`;
    }
    const t = this.teamOf(name);
    if (!t) return undefined;
    const mates = t.members.filter((m) => m !== name);
    const to = listed(this.shownTo(everyone));
    const head = `you are in ${t.name} with ${listed(mates) || "nobody else"}; your team works in ${t.room} and makes a ${make} (${this.p.make}) to show to ${to || `the ${this.p.showTo}`}.`;
    if (this.round === 0) return `${head} The pieces are handed out when ${this.p.period} starts.`;
    if (this.isDone(t)) return `${head} Your team is done for this round: you showed it to ${to}.`;
    const maker = this.maker(t)!;
    const pieces = t.members.map((m) => {
      const me = m === name;
      return `${me ? "you" : m} ${me ? "hold" : "holds"} ${this.pieceWords(m)}${m === maker ? ` and ${me ? "make" : "makes"} it` : ""}`;
    });
    const know = (this.pieces.get(name) ?? []).flatMap((k) => (this.p.pieces[k].know ? [this.p.pieces[k].know!] : []));
    return [head, `This round: ${pieces.join("; ")}.`, ...know.map((k) => `You know: ${k}`), this.next(name, t, everyone)].join(" ");
  }

  /** The pieces one was dealt this round, in words: "3 cobblestone", "the recipe". */
  private pieceWords(m: string): string {
    const mine = (this.pieces.get(m) ?? []).map((k) => this.p.pieces[k]);
    return listed(mine.map((x) => (Object.keys(x.items).length ? listed(Object.entries(x.items).map(([i, n]) => count(n, i))) : x.name)));
  }

  /** The next thing one member of a team in a round not yet done is to do, as one sentence. */
  private next(name: string, t: Team, everyone: readonly string[]): string {
    const maker = this.maker(t)!, make = words(this.p.make), mine = this.held.get(name) ?? {};
    if (name === maker) {
      if ((mine[this.p.make] ?? 0) > 0) return `You have the ${make}: show it to ${listed(this.shownTo(everyone))}; walk up to ${this.shownTo(everyone)[0] ?? `the ${this.p.showTo}`} (go_to_player).`;
      const missing = Object.entries(this.need()).flatMap(([item, n]) => {
        const short = n - (mine[item] ?? 0);
        if (short <= 0) return [];
        const from = this.holders(t, item).filter((h) => h.name !== name).map((h) => h.name);
        return [`${count(short, item)}${from.length ? ` from ${listed(from)}` : ""}`];
      });
      return missing.length ? `You still need ${listed(missing)}: ask for them.` : `You have every piece: craft ${this.p.make} at the crafting table in ${t.room}.`;
    }
    const makerHas = this.held.get(maker) ?? {};
    const bring = Object.entries(this.need()).flatMap(([item, n]) => {
      const short = n - (makerHas[item] ?? 0), have = mine[item] ?? 0;
      return short > 0 && have > 0 ? [count(Math.min(short, have), item)] : [];
    });
    return bring.length ? `${maker} needs your ${listed(bring)}: give it to ${maker}.` : `You have handed over your piece: help ${maker} finish.`;
  }

  /** A person's project page (the kit's book): short lines, for the book's menu and chat. */
  page(name: string, everyone: readonly string[]): string[] {
    const t = this.teamOf(name);
    if (!t) return [];
    const to = listed(this.shownTo(everyone)) || `the ${this.p.showTo}`;
    const out = [`${t.name[0].toUpperCase()}${t.name.slice(1)}, in ${t.room}`, `Make a ${words(this.p.make)}, show it to ${to}`];
    if (this.round === 0) return [...out, `Pieces are handed out at ${this.p.period}`];
    const maker = this.maker(t);
    for (const m of t.members) out.push(`${m === name ? "You" : m}: ${this.pieceWords(m)}${m === maker ? " (makes it)" : ""}`);
    out.push(this.isDone(t) ? "Done this round" : `Next: ${this.next(name, t, everyone)}`);
    return out;
  }

  /** What one is told as the project's period starts: where the team works. */
  brief(name: string): string | undefined {
    const t = this.teamOf(name);
    return t ? `Project time: your team (${t.name}: ${listed(t.members.map((m) => (m === name ? "you" : m)))}) works in ${t.room}. Go to ${t.room} now; your Project line says who holds which piece.` : undefined;
  }

  /** project.json: the teams, and each team's rounds finished. */
  write(dir: string): void {
    writeFileSync(join(dir, "project.json"), JSON.stringify({
      make: this.p.make, rounds: this.round, teams: this.teams,
      finished: this.finished, done: Object.fromEntries(this.teams.map((t) => [t.name, this.finished.filter((f) => f.team === t.name).length])),
    }, null, 2) + "\n");
  }
}
