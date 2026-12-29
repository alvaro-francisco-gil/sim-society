import { spawn } from "node:child_process";
import { CallCapReached } from "./call-cap.js";
import { Completion, CompletionRequest, LlmBackend, Semaphore } from "./backend.js";
import { type Account, CHEAP, claudeArgs, claudeCwd, claudeEnv, eventsOf, limitsOf, mustStop } from "./claude-account.js";

/**
 * How often a call that hangs is asked again. A call takes 3 s on Haiku and 99 in 100 under 7; two that hung for three minutes
 * each left Vera standing while Vera starved (haiku-4, day 2).
 */
const TRIES = 3;

/**
 * Claude through the logged-in Claude Code CLI (`claude -p`), so it bills a subscription (claude-account.ts chooses which),
 * not an API key. Slow per call, ignores seed and temperature, and is not an open model (decision 0002;
 * where it may be used: AGENTS.md, "Hard stops").
 */
export class ClaudeCliBackend implements LlmBackend {
  readonly id: string;
  private sem: Semaphore;
  private stopped?: string;
  constructor(private model = "haiku", private account?: Account, concurrency = 2, private patienceMs = model === CHEAP ? 20_000 : 90_000) {
    this.id = `claude-cli:${model}`;
    this.sem = new Semaphore(concurrency);
  }

  complete(req: CompletionRequest): Promise<Completion> {
    return this.sem.run(async () => {
      for (let left = TRIES; ; ) {
        const c = await this.ask(req);
        if (c) return c;
        if (!--left) throw new Error(`${this.id}: no answer within ${this.patienceMs / 1000} s, asked ${TRIES} times`);
      }
    });
  }

  /** One call; undefined when it hung. */
  private ask(req: CompletionRequest): Promise<Completion | undefined> {
    return new Promise((resolve, reject) => {
      if (this.stopped) return reject(new CallCapReached(this.stopped));
      const t0 = Date.now();
      const transcript = req.messages
        .map((m) => (m.role === "user" ? m.content : `[Your previous reply]\n${m.content}`))
        .join("\n\n");
      const child = spawn("claude", claudeArgs(this.model, req.system), { cwd: claudeCwd(), env: claudeEnv(this.account), stdio: ["pipe", "pipe", "pipe"] });
      let out = "", err = "";
      child.stdout.on("data", (d) => (out += d));
      child.stderr.on("data", (d) => (err += d));
      let hung = false;
      const timer = setTimeout(() => { hung = true; child.kill("SIGTERM"); }, this.patienceMs);
      child.on("close", (code) => {
        clearTimeout(timer);
        const events = eventsOf(out), limits = events.map(limitsOf).filter((l) => l).at(-1), why = limits && mustStop(limits);
        if (why) this.stopped = `${this.id}: stopped to leave the subscription to whoever works on it: ${why}`;
        if (hung) return resolve(undefined);
        if (code !== 0) return reject(new Error(`${this.id}: exit ${code}: ${err || out}`.slice(0, 2000)));
        const j = events.find((e) => (e as { type?: string }).type === "result") as { result?: string; is_error?: boolean; usage?: { input_tokens?: number; output_tokens?: number } } | undefined;
        if (!j) return reject(new Error(`${this.id}: unparsable output: ${out.slice(0, 500)}`));
        if (j.is_error) return reject(new Error(`${this.id}: ${j.result}`));
        resolve({ text: j.result ?? "", latencyMs: Date.now() - t0, inputTokens: j.usage?.input_tokens, outputTokens: j.usage?.output_tokens });
      });
      child.stdin.end(transcript);
    });
  }
}
