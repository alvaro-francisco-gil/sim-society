import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Time for a run. Minecraft runs on the wall clock: walking, digging and the model's own latency
 * take the time they take. The text twin runs on a virtual clock: every action costs a fixed,
 * documented time (src/world/text/timing.ts), and the clock jumps ahead whenever every agent is
 * waiting, so a 270 s scenario takes as long as its model calls and no longer.
 */
export interface Clock {
  /** Milliseconds since the epoch, as Date.now(). */
  now(): number;
  sleep(ms: number): Promise<void>;
  /** An agent's loop starts or ends: a virtual clock moves only while every loop is waiting. */
  enter(): void;
  leave(): void;
  /** The time a decision costs, given each model call's measured latency: nothing extra on the wall
   *  clock (the latency has passed by itself); on a virtual one a fixed think time per model call,
   *  and none for a scripted policy, whose calls take no time in Minecraft either. */
  think(latenciesMs: readonly number[]): Promise<void>;
  /** Calls f every ms; returns a function that stops it. */
  every(ms: number, f: () => void): () => void;
  /** Runs one agent's loop under its key (its index): a windowed clock orders those waking together by it. */
  as<T>(key: number, f: () => Promise<T>): Promise<T>;
}

export const realClock: Clock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms))),
  enter: () => {},
  leave: () => {},
  think: async () => {},
  every: (ms, f) => { const t = setInterval(f, ms); return () => clearInterval(t); },
  as: (_key, f) => f(),
};

interface Wake { at: number; seq: number; key: number; fire: () => void; timer: boolean }

/**
 * A discrete-event clock. Loops register with enter(); a loop that sleeps hands the clock back,
 * and when no loop is running (each is asleep, none is waiting on a model) the earliest wake-up
 * fires and time jumps to it. Ties go in the order they were scheduled, so a run with a scripted
 * policy is the same every time. One agent acts at a time: a model call holds the clock. With a
 * window (windowMs), the agents due at the same window boundary act together.
 */
export class VirtualClock implements Clock {
  private t: number;
  private queue: Wake[] = [];
  private active = 0;
  private seq = 0;
  private pending = false;
  private sleepers = 0;

  private readonly start: number;
  private readonly keys = new AsyncLocalStorage<number>();

  /**
   * @param windowMs 0 (the default): one agent wakes at a time, in time order, so model calls run
   *   one after another and a run is the same every time with a scripted policy. Above 0: every
   *   sleep ends on the next multiple of windowMs since the start, and all the agents due at that
   *   moment wake together, so their model calls run in parallel. Each wake-up is late by less than
   *   windowMs. Those waking together act in agent order (as()), whatever order their replies came
   *   back in, so a run is still the same given the same replies, and a branch can replay it.
   */
  constructor(start: number, readonly thinkMs: number, readonly windowMs = 0) { this.t = start; this.start = start; }

  now(): number { return this.t; }

  sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
      this.push(this.align(this.t + Math.max(0, Math.round(ms))), () => { this.active++; resolve(); }, false, this.keys.getStore());
      this.active--;
      this.kick();
    });
  }

  enter(): void { this.active++; }
  leave(): void { this.active--; this.kick(); }
  think(latenciesMs: readonly number[]): Promise<void> { return this.sleep(this.thinkMs * latenciesMs.filter((ms) => ms > 0).length); }

  as<T>(key: number, f: () => Promise<T>): Promise<T> { return this.keys.run(key, f); }

  every(ms: number, f: () => void): () => void {
    let stopped = false;
    const at = (when: number) => this.push(when, () => { if (stopped) return; f(); at(when + ms); }, true);
    at(this.t + ms);
    return () => { stopped = true; };
  }

  /** The moment a sleep ends: as asked, or the next window boundary when windows are on. */
  private align(at: number): number {
    const w = this.windowMs;
    return w > 0 ? this.start + Math.ceil((at - this.start) / w) * w : at;
  }

  private push(at: number, fire: () => void, timer: boolean, key = -1): void {
    this.queue.push({ at, seq: this.seq++, key, fire, timer });
    if (!timer) this.sleepers++;
  }

  /** Advances after the current turn of the event loop, so loops just resumed get to run first. */
  private kick(): void {
    if (this.pending) return;
    this.pending = true;
    setImmediate(() => { this.pending = false; this.advance(); });
  }

  private advance(): void {
    // Timers alone never move the clock: with nobody asleep the run is over, or between phases.
    while (this.active <= 0 && this.sleepers > 0) {
      let i = 0;
      for (let k = 1; k < this.queue.length; k++) {
        const a = this.queue[k], b = this.queue[i];
        if (a.at < b.at || (a.at === b.at && a.seq < b.seq)) i = k;
      }
      const at = this.queue[i].at;
      this.t = Math.max(this.t, at);
      if (this.windowMs > 0) { this.wakeAllAt(at); continue; }
      const [w] = this.queue.splice(i, 1);
      if (!w.timer) this.sleepers--;
      w.fire();
    }
  }

  /** With windows: the timers due at this moment, then every agent due, in agent order, not in the
   *  order they fell asleep (that follows the model's latency, and a replay, src/sim/branch.ts, must
   *  apply the same effects in the same order). */
  private wakeAllAt(at: number): void {
    const due = this.queue.filter((q) => q.at === at)
      .sort((a, b) => Number(b.timer) - Number(a.timer) || (a.timer ? 0 : a.key - b.key) || a.seq - b.seq);
    this.queue = this.queue.filter((q) => q.at !== at);
    for (const q of due) { if (!q.timer) this.sleepers--; q.fire(); }
  }
}
