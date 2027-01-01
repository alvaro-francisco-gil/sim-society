/**
 * How villagers treat the people who play among them (docs/wild.md, "Playing in it"). In a world of agents alone nobody is told
 * what to do; where people play, one villager at a time is told that a guest has come, waits for an answer, or could be asked
 * along, and the rest go on with their lives. One at a time: five villagers who all answer are a crowd, not company.
 */

/** How long one villager has to greet, answer or ask before it is another's turn or nobody's (ms). */
export const TURN_MS = 60_000, ANSWER_MS = 120_000;
/** A guest is first asked along this long after coming, and again this long after each time (ms). */
export const FIRST_ASKED_MS = 3 * 60_000, ASKED_MS = 6 * 60_000;

interface Near { name: string; distance: number }
interface Turn { who: string; until: number }

export class Guests {
  private toGreet = new Map<string, Turn | undefined>();
  private asks = new Map<string, { next: number; turn?: Turn }>();
  private waiting = new Map<string, { from: string; text: string; until: number }>();

  constructor(private now: () => number, private earshot: number) {}

  /** A person joined the world, for the first time or again. */
  came(guest: string): void {
    this.toGreet.set(guest, undefined);
    this.asks.set(guest, { next: this.now() + FIRST_ASKED_MS });
  }

  left(guest: string): void {
    this.toGreet.delete(guest);
    this.asks.delete(guest);
    for (const [who, w] of this.waiting) if (w.from === guest) this.waiting.delete(who);
  }

  /** A person said this; `near` are the villagers who heard it, nearest first. Whoever is named in it answers, else the nearest. */
  heard(guest: string, text: string, near: readonly string[]): void {
    const named = near.filter((n) => new RegExp(`\\b${n}\\b`, "i").test(text));
    for (const who of named.length ? named : near.slice(0, 1)) this.waiting.set(who, { from: guest, text, until: this.now() + ANSWER_MS });
  }

  /** A villager spoke, and these heard it. */
  spoke(who: string, heard: readonly string[]): void {
    const w = this.waiting.get(who), now = this.now();
    if (w && heard.includes(w.from)) this.waiting.delete(who);
    for (const g of heard) {
      if (this.toGreet.get(g)?.who === who) this.toGreet.delete(g);
      const a = this.asks.get(g);
      if (a?.turn?.who === who) this.asks.set(g, { next: now + ASKED_MS });
    }
  }

  /** Whether a guest waits for this one's answer: then it may speak, however much it has said. */
  owes(who: string): boolean { return (this.waiting.get(who)?.until ?? 0) > this.now(); }

  /** What this one is told of the guests near it: an answer that is owed comes before all else. */
  lines(who: string, near: readonly Near[]): string[] {
    const now = this.now(), by = new Set(near.filter((p) => p.distance <= this.earshot).map((p) => p.name));
    const w = this.waiting.get(who);
    if (w && w.until > now) return [`${w.from} has said to you: "${w.text}". Answer ${w.from} before anything else${by.has(w.from) ? "" : "; they have walked off, so go to them first"}`];
    this.waiting.delete(who);
    for (const g of by) {
      if (!this.toGreet.has(g)) continue;
      const turn = this.toGreet.get(g);
      if (turn && turn.until <= now) { this.toGreet.delete(g); continue; }
      if (turn && turn.who !== who) continue;
      if (!turn) this.toGreet.set(g, { who, until: now + TURN_MS });
      return [`${g} has just come, and you are the first to see them: greet them`];
    }
    for (const g of by) {
      const a = this.asks.get(g);
      if (!a || a.next > now) continue;
      if (a.turn && a.turn.until <= now) { this.asks.set(g, { next: now + ASKED_MS }); continue; }
      if (a.turn && a.turn.who !== who) continue;
      if (!a.turn) a.turn = { who, until: now + TURN_MS };
      return [`${g} is near, and you like their company: ask them along to something you mean to do today, in a few words`];
    }
    return [];
  }
}
