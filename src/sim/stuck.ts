/**
 * Who is held fast by the world, seen while a village is lived (docs/wild.md, "Stopped by itself"). Joan starved though two
 * people tried 48 times to hand food over, and Nuria though every walk ended where it began: both were faults of ours, both
 * were read in the log only when the day was over (haiku-two-c, 2026-12-30). A chapter that shows one stops, unsaved; where people
 * play, whoever is held is taken to the shelter's door instead and the game goes on.
 */
import type { Action } from "../agent/actions.js";

interface At { x: number; y: number; z: number }
export interface Tried { agent: string; action: Action; ok: boolean; message: string; /** Where it stood after it. */ at: At; /** ms */ t: number }

/** Actions that take a body somewhere, or to something. */
const GOING: ReadonlySet<Action["action"]> = new Set(["go_to", "go_to_player", "explore", "hunt", "collect", "give", "sleep", "take", "store", "look_in_chest"]);
/** What the body says when it was the way that failed, not the wish: nothing in sight, no such item, already there. */
const NO_WAY = /could not reach|could not get|have not reached|took too long|found no way|could not get further|got no further|ground all round/;
/** So many walks in a row that led nowhere, over so long, none of them further than this from the first. */
const WALKS = 6, WALKS_MS = 4 * 60_000, NOWHERE = 14;
/** A walk that worked: so far, in blocks. */
const WENT = 4;
/** So many tries in a row to get to one person, by whoever tried, over so long. */
const TRIES = 10, TRIES_MS = 4 * 60_000;

/** Ends a chapter that shows somebody held fast. */
export class StuckError extends Error {}

const apart = (a: At, b: At) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** What is wrong, in words, and whom the world holds. */
export interface Fault { who: string; fault: string }

export class StuckWatch {
  private walks = new Map<string, { from: At; last: At; since: number; n: number }>();
  private reaching = new Map<string, { since: number; n: number; by: Set<string> }>();

  /** Takes in how one action went; the fault it shows, or undefined. */
  saw(e: Tried): Fault | undefined {
    return this.walk(e) ?? this.reach(e);
  }

  /** One was taken out of where it was held: what it tried before no longer counts. */
  freed(who: string): void { this.walks.delete(who); this.reaching.delete(who); }

  private walk({ agent, action, ok, message, at, t }: Tried): Fault | undefined {
    const w = this.walks.get(agent), failed = GOING.has(action.action) && NO_WAY.test(message);
    if (w && (apart(at, w.from) > NOWHERE || (ok && !failed && apart(at, w.last) >= WENT))) this.walks.delete(agent);
    else if (w) w.last = at;
    if (!failed) return undefined;
    const now = this.walks.get(agent) ?? { from: at, last: at, since: t, n: 0 };
    this.walks.set(agent, now);
    if (++now.n < WALKS || t - now.since < WALKS_MS) return undefined;
    return { who: agent, fault: `${agent} cannot get away from ${spot(at)}: ${now.n} tries in ${minutes(t - now.since)} min led nowhere, the last "${message}"` };
  }

  private reach({ agent, action, ok, message, at, t }: Tried): Fault | undefined {
    if (action.action !== "go_to_player" && action.action !== "give") return undefined;
    const to = action.player;
    if (ok) { this.reaching.delete(to); return undefined; }
    if (!NO_WAY.test(message)) return undefined;
    const now = this.reaching.get(to) ?? { since: t, n: 0, by: new Set<string>() };
    this.reaching.set(to, now);
    now.by.add(agent);
    if (++now.n < TRIES || t - now.since < TRIES_MS) return undefined;
    return { who: to, fault: `nobody gets to ${to}: ${now.n} tries by ${[...now.by].join(" and ")} in ${minutes(t - now.since)} min, the last from ${spot(at)}, "${message}"` };
  }
}

const spot = (p: At) => [p.x, p.y, p.z].map((v) => Math.round(v)).join(" ");
const minutes = (ms: number) => Math.round(ms / 60_000);
