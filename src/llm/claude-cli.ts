import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { Completion, CompletionRequest, LlmBackend, Semaphore } from "./backend.js";
import { simHome } from "../env.js";

/**
 * Claude through the logged-in Claude Code CLI (`claude -p`), so it bills the subscription,
 * not an API key. For checking that the pieces fit, not for experiments: it is slow per call,
 * ignores seed and temperature, and is not an open model (decision 0002).
 */
export class ClaudeCliBackend implements LlmBackend {
  readonly id: string;
  private sem: Semaphore;
  private cwd: string;
  constructor(private model = "haiku", concurrency = 2) {
    this.id = `claude-cli:${model}`;
    this.sem = new Semaphore(concurrency);
    // An empty working directory, so no AGENTS.md or project settings reach the agent.
    this.cwd = join(simHome(), "claude-cwd");
    mkdirSync(this.cwd, { recursive: true });
  }

  complete(req: CompletionRequest): Promise<Completion> {
    return this.sem.run(() => new Promise<Completion>((resolve, reject) => {
      const t0 = Date.now();
      const transcript = req.messages
        .map((m) => (m.role === "user" ? m.content : `[Your previous reply]\n${m.content}`))
        .join("\n\n");
      const args = [
        "-p", "--model", this.model, "--output-format", "json",
        "--tools", "", "--setting-sources", "", "--strict-mcp-config",
        "--no-session-persistence", "--disable-slash-commands",
        "--system-prompt", req.system,
      ];
      const env = { ...process.env };
      delete env.ANTHROPIC_API_KEY; // force the subscription login
      const child = spawn("claude", args, { cwd: this.cwd, env, stdio: ["pipe", "pipe", "pipe"] });
      let out = "", err = "";
      child.stdout.on("data", (d) => (out += d));
      child.stderr.on("data", (d) => (err += d));
      const timer = setTimeout(() => child.kill("SIGTERM"), 180_000);
      child.on("close", (code) => {
        clearTimeout(timer);
        if (code !== 0) return reject(new Error(`${this.id}: exit ${code}: ${err || out}`.slice(0, 2000)));
        try {
          const j = JSON.parse(out) as { result?: string; is_error?: boolean; usage?: { input_tokens?: number; output_tokens?: number } };
          if (j.is_error) return reject(new Error(`${this.id}: ${j.result}`));
          resolve({ text: j.result ?? "", latencyMs: Date.now() - t0, inputTokens: j.usage?.input_tokens, outputTokens: j.usage?.output_tokens });
        } catch (e) { reject(new Error(`${this.id}: unparsable output: ${out.slice(0, 500)}`)); }
      });
      child.stdin.end(transcript);
    }));
  }
}
