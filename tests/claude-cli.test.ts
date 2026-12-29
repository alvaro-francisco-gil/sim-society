import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ClaudeCliBackend } from "../src/llm/claude-cli.js";

afterEach(() => { vi.unstubAllEnvs(); });

/** A `claude` that hangs the first `hangs` times it is called, and then answers. */
function fakeClaude(hangs: number): () => number {
  const dir = mkdtempSync(join(tmpdir(), "claude-")), calls = join(dir, "calls");
  writeFileSync(calls, "");
  writeFileSync(join(dir, "claude"), `#!/bin/sh\necho x >> ${calls}\n[ $(wc -l < ${calls}) -le ${hangs} ] && exec sleep 20\ncat > /dev/null\necho '{"type":"result","result":"hello"}'\n`);
  chmodSync(join(dir, "claude"), 0o755);
  vi.stubEnv("PATH", `${dir}:${process.env.PATH}`);
  vi.stubEnv("SIM_HOME", dir);
  return () => readFileSync(calls, "utf8").trim().split("\n").length;
}

describe("Claude through its command line", () => {
  const ask = (b: ClaudeCliBackend) => b.complete({ system: "s", messages: [{ role: "user", content: "u" }] });
  it("asks again when a call hangs", async () => {
    const calls = fakeClaude(1);
    expect((await ask(new ClaudeCliBackend("haiku", undefined, 1, 1000))).text).toBe("hello");
    expect(calls()).toBe(2);
  });
  it("gives up after three", async () => {
    const calls = fakeClaude(9);
    await expect(ask(new ClaudeCliBackend("haiku", undefined, 1, 300))).rejects.toThrow("asked 3 times");
    expect(calls()).toBe(3);
  });
});
