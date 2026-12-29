import { appendFileSync, closeSync, mkdirSync, openSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { Completion, CompletionRequest, LlmBackend } from "./backend.js";

/** The cap, or what a subscription can spare, is spent: the run ends in an error, so no number is read from agents that went silent. */
export class CallCapReached extends Error {}

/**
 * A backend that makes at most `max` calls, counted in a file that every run of a test shares: one line
 * per call, written before the call is made. Appends are atomic, and a call's place is where its own line
 * stands, so runs in parallel never spend a call beyond the cap; a refused call leaves its line behind.
 */
export class CappedBackend implements LlmBackend {
  readonly id: string;
  constructor(private inner: LlmBackend, private max: number, private file: string) {
    this.id = inner.id;
    mkdirSync(dirname(file), { recursive: true });
    closeSync(openSync(file, "a"));
  }

  async complete(req: CompletionRequest): Promise<Completion> {
    const mark = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    appendFileSync(this.file, `${mark} ${this.id}\n`);
    const place = readFileSync(this.file, "utf8").split("\n").findIndex((l) => l.startsWith(mark)) + 1;
    if (place < 1 || place > this.max) throw new CallCapReached(`${this.id}: the cap of ${this.max} calls is spent (${this.file})`);
    return this.inner.complete(req);
  }
}
