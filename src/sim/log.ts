import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Every event of a run, one JSON object per line, in the order it happened. */
export interface RunEvent {
  t: number;          // ms since run start
  agent?: string;
  type: "run_start" | "join" | "setup" | "observation" | "llm" | "action" | "result" | "no_decision" | "agent_end" | "error" | "world" | "phase" | "run_end";
  [k: string]: unknown;
}

export class RunLog {
  readonly eventsPath: string;
  constructor(readonly dir: string, private t0: number) {
    mkdirSync(dir, { recursive: true });
    this.eventsPath = join(dir, "events.jsonl");
  }
  event(e: Omit<RunEvent, "t">): void {
    appendFileSync(this.eventsPath, JSON.stringify({ t: Date.now() - this.t0, ...e }) + "\n");
  }
  writeJson(name: string, value: unknown): void {
    writeFileSync(join(this.dir, name), JSON.stringify(value, null, 2) + "\n");
  }
}
