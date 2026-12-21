import { type Vec, type Zone, zoneContains, zoneNear } from "../world/beacons.js";

/** How close to a zone, in blocks, counts as in it when it closes: a schematic room's cells leave holes (a raised row, a doorway). */
export const NEAR_BLOCKS = 3;
/** The pushes back within PUSH_WINDOW_MS after which a person is moved to the period's room instead. */
export const MAX_PUSHES = 3;
export const PUSH_WINDOW_MS = 10_000;

export type GuardStep =
  /** Allowed. closedOn: zones that just closed with the person in them, to tell them once. */
  | { kind: "ok"; closedOn: Zone[] }
  /** Stepped into a closed zone from outside: back to the last spot allowed. */
  | { kind: "back"; zone: Zone; to: Vec }
  /** Pushed back too often, or with nowhere allowed to go back to: to be moved out another way. */
  | { kind: "pinned"; zone: Zone; pushes: number };

/**
 * Who may stand where while zones close, for people, whom the server cannot refuse a step (src/sim/people.ts
 * moves them). Only walking into a closed zone from outside is refused: whoever is in a zone, or within
 * NEAR_BLOCKS of it, when it closes may stay and walk out, until they are farther than that. A push back never
 * loops: a person pushed back MAX_PUSHES times within PUSH_WINDOW_MS, or whose spot to go back to is itself
 * refused, is reported pinned instead.
 */
export class ZoneGuard {
  private last = new Map<string, Vec>();
  private excused = new Map<string, Set<string>>();
  private pushes = new Map<string, number[]>();
  private closedBefore?: Set<string>;

  constructor(private closedZones: () => Zone[]) {}

  /** One look at everyone's position: call it for each person, then `tick()`. */
  step(name: string, at: Vec, now: number): GuardStep {
    const closed = this.closedZones();
    const ex = this.excused.get(name) ?? new Set<string>();
    this.excused.set(name, ex);
    for (const z of ex) if (!closed.some((c) => c.name === z && zoneNear(c, at, NEAR_BLOCKS))) ex.delete(z);
    const closedOn = closed.filter((z) => !this.closedBefore?.has(z.name) && zoneNear(z, at, NEAR_BLOCKS));
    for (const z of closedOn) ex.add(z.name);
    const zone = this.refusing(name, at, closed);
    if (!zone) {
      this.last.set(name, at);
      return { kind: "ok", closedOn };
    }
    const recent = (this.pushes.get(name) ?? []).filter((t) => now - t < PUSH_WINDOW_MS);
    const back = this.last.get(name);
    if (!back || this.refusing(name, back, closed) || recent.length + 1 >= MAX_PUSHES) {
      this.pushes.set(name, []);
      return { kind: "pinned", zone, pushes: recent.length + 1 };
    }
    this.pushes.set(name, [...recent, now]);
    return { kind: "back", zone, to: back };
  }

  /** After a round of steps: the zones closed now, so the next round sees which closed since. */
  tick(): void {
    this.closedBefore = new Set(this.closedZones().map((z) => z.name));
  }

  /** Moved there by the run (home at night, travel, a rescue): theirs to stand in, and to walk out of. */
  placed(name: string, at: Vec): void {
    this.last.set(name, at);
    const ex = this.excused.get(name) ?? new Set<string>();
    for (const z of this.closedZones()) if (zoneContains(z, at)) ex.add(z.name);
    this.excused.set(name, ex);
    this.pushes.set(name, []);
  }

  private refusing(name: string, at: Vec, closed: Zone[]): Zone | undefined {
    const ex = this.excused.get(name);
    return closed.find((z) => !ex?.has(z.name) && zoneContains(z, at));
  }
}
