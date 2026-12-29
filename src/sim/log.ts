import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Every event of a run, one JSON object per line, in the order it happened. */
export interface RunEvent {
  t: number;          // ms since run start
  agent?: string;
  type: "run_start" | "join" | "setup" | "observation" | "llm" | "action" | "result" | "no_decision" | "agent_end" | "error" | "world" | "phase" | "probe" | "reflection" | "institution" | "life" | "memory" | "skill" | "home" | "tour" | "note" | "hit" | "smoothness" | "run_end";
  [k: string]: unknown;
}

export class RunLog {
  readonly eventsPath: string;
  /** now: the run's clock (src/sim/clock.ts); the wall clock unless the run is virtual. */
  constructor(readonly dir: string, private t0: number, private now: () => number = Date.now) {
    mkdirSync(dir, { recursive: true });
    this.eventsPath = join(dir, "events.jsonl");
  }
  private listeners: ((e: RunEvent) => void)[] = [];
  /** Calls back on every event as it is written: sensors that watch the run, such as the beacons. */
  listen(f: (e: RunEvent) => void): void { this.listeners.push(f); }
  event(e: Omit<RunEvent, "t">): void {
    const full = { t: this.now() - this.t0, ...e } as RunEvent;
    appendFileSync(this.eventsPath, JSON.stringify(full) + "\n");
    for (const f of this.listeners) f(full);
  }
  writeJson(name: string, value: unknown): void {
    writeFileSync(join(this.dir, name), JSON.stringify(value, null, 2) + "\n");
  }
}
