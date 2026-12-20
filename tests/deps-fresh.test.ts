import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { depsFresh } from "../scripts/deps-fresh.mjs";

const repo = (lock: string | null, installed: string | null) => {
  const root = mkdtempSync(join(tmpdir(), "deps-fresh-"));
  if (lock !== null) writeFileSync(join(root, "pnpm-lock.yaml"), lock);
  if (installed !== null) {
    mkdirSync(join(root, "node_modules", ".pnpm"), { recursive: true });
    writeFileSync(join(root, "node_modules", ".pnpm", "lock.yaml"), installed);
  }
  return root;
};

describe("deps-fresh: node_modules matches the lockfile", () => {
  it("passes when the installed lockfile is the same", () => expect(depsFresh(repo("a: 1\n", "a: 1\n"))).toBeNull());
  it("fails when the lockfile moved on", () => expect(depsFresh(repo("a: 2\n", "a: 1\n"))).toMatch(/older/));
  it("fails closed with nothing installed", () => expect(depsFresh(repo("a: 1\n", null))).toMatch(/not installed/));
  it("fails closed with no lockfile", () => expect(depsFresh(repo(null, "a: 1\n"))).toMatch(/missing/));
});
