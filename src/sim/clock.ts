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
}

export const realClock: Clock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms))),
  enter: () => {},
  leave: () => {},
  think: async () => {},
  every: (ms, f) => { const t = setInterval(f, ms); return () => clearInterval(t); },
};

interface Wake { at: number; seq: number; fire: () => void; timer: boolean }

/**
 * A discrete-event clock. Loops register with enter(); a loop that sleeps hands the clock back,
 * and when no loop is running (each is asleep, none is waiting on a model) the earliest wake-up
 * fires and time jumps to it. Ties go in the order they were scheduled, so a run with a scripted
 * policy is the same every time. One agent acts at a time: a model call holds the clock.
 */
export class VirtualClock implements Clock {
  private t: number;
  private queue: Wake[] = [];
  private active = 0;
  private seq = 0;
  private pending = false;
  private sleepers = 0;

  constructor(start: number, readonly thinkMs: number) { this.t = start; }

  now(): number { return this.t; }

  sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
      this.push(this.t + Math.max(0, Math.round(ms)), () => { this.active++; resolve(); }, false);
      this.active--;
      this.kick();
    });
  }

  enter(): void { this.active++; }
  leave(): void { this.active--; this.kick(); }
  think(latenciesMs: readonly number[]): Promise<void> { return this.sleep(this.thinkMs * latenciesMs.filter((ms) => ms > 0).length); }

  every(ms: number, f: () => void): () => void {
    let stopped = false;
    const at = (when: number) => this.push(when, () => { if (stopped) return; f(); at(when + ms); }, true);
    at(this.t + ms);
    return () => { stopped = true; };
  }

  private push(at: number, fire: () => void, timer: boolean): void {
    this.queue.push({ at, seq: this.seq++, fire, timer });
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
      const [w] = this.queue.splice(i, 1);
      if (!w.timer) this.sleepers--;
      this.t = Math.max(this.t, w.at);
      w.fire();
    }
  }
}
