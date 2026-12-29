/**
 * What a research session does next, drawn and not chosen (docs/knowledge/goals.md, "The dial"): a mode by the dial,
 * the line the last sessions may not go on with, and which of its best candidates the session takes.
 * `pnpm research:roll`. Sessions leave `Research: <mode> <line>` as a trailer of their commit, which is what is read here.
 */
import { execFileSync } from "node:child_process";
import { randomInt } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { linesOf } from "./toolbox-check.js";

export const MODES = ["advance", "adjacent", "wild"] as const;
export type Mode = (typeof MODES)[number];
/** Out of a hundred sessions, how many go on with a line, build beside a tool, or try a wild card. */
export const DIAL: Record<string, readonly [number, number, number]> = { low: [80, 15, 5], medium: [50, 30, 20], high: [25, 35, 40] };
/** A session takes one of this many of its best candidates, by draw. */
export const BEST = 3;
/** This many sessions in a row on one line, and the next goes elsewhere. */
export const IN_A_ROW = 2;

export function dialOf(goals: string): string {
  const d = /^\*\*Dial: ([a-z]+)\.\*\*$/m.exec(goals)?.[1];
  if (!d || !DIAL[d]) throw new Error(`docs/knowledge/goals.md must say **Dial: ${Object.keys(DIAL).join(" | ")}.** on a line of its own`);
  return d;
}

/** The mode a number from 0 to 99 gives under a dial. */
export function modeOf(dial: string, n: number): Mode {
  const [advance, adjacent] = DIAL[dial];
  return n < advance ? "advance" : n < advance + adjacent ? "adjacent" : "wild";
}

/** The line the newest sessions all worked on, which the next one leaves alone; undefined when they differ. */
export function barred(newestFirst: string[]): string | undefined {
  const last = newestFirst.slice(0, IN_A_ROW).map((t) => t.trim().split(/\s+/)[1]);
  return last.length === IN_A_ROW && last[0] && last[0] !== "-" && last.every((l) => l === last[0]) ? last[0] : undefined;
}

function trailers(root: string): string[] {
  const out = execFileSync("git", ["log", "-200", "--format=%(trailers:key=Research,valueonly)"], { cwd: root, encoding: "utf8" });
  return out.split("\n").filter((l) => l.trim());
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const goals = readFileSync(join(process.cwd(), "docs", "knowledge", "goals.md"), "utf8");
  const dial = dialOf(goals), not = barred(trailers(process.cwd()));
  console.log(`dial: ${dial}`);
  console.log(`mode: ${modeOf(dial, randomInt(100))}`);
  console.log(`lines: ${linesOf(goals).filter((l) => l !== not).join(", ")}${not ? ` (not ${not}: the last ${IN_A_ROW} sessions worked on it)` : ""}`);
  console.log(`take: candidate ${randomInt(BEST) + 1} of your best ${BEST}`);
}
