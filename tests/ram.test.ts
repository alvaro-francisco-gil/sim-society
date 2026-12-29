import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { waitForRam } from "../src/world/minecraft/ram.js";

function heavyJob(script?: string): void {
  const bin = mkdtempSync(join(tmpdir(), "ram-"));
  if (script) {
    writeFileSync(join(bin, "heavy-job"), `#!/bin/sh\n${script}\n`);
    chmodSync(join(bin, "heavy-job"), 0o755);
  }
  vi.stubEnv("PATH", bin);
}
afterEach(() => { vi.unstubAllEnvs(); });

it("starts at once where heavy-job is not installed", () => {
  heavyJob();
  expect(() => waitForRam(3.5)).not.toThrow();
});

it("asks only to be let in, and goes on once it is", () => {
  heavyJob('[ "$*" = "--name minecraft --mem 3.5 --admit-only" ]');
  expect(() => waitForRam(3.5)).not.toThrow();
});

it("does not start a server when there is no answer", () => {
  heavyJob("exit 70");
  expect(() => waitForRam(3.5)).toThrow("heavy-job exited 70");
});
