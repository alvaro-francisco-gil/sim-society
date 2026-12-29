import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BEST, DIAL, barred, dialOf, modeOf } from "../scripts/research-roll.js";
import { TOOLBOX_HEADER, checkToolbox, linesOf, scenarioSettings } from "../scripts/toolbox-check.js";

const GOALS = "| Line | What |\n|---|---|\n| `village` | a |\n| `measures` | b |\n\n**Dial: high.**\n";
function repo(rows: string[], files = ["docs/a.md", "tests/a.test.ts"]): string {
  const root = mkdtempSync(join(tmpdir(), "toolbox-"));
  const put = (path: string, text: string) => { mkdirSync(join(root, path, ".."), { recursive: true }); writeFileSync(join(root, path), text); };
  put("docs/knowledge/goals.md", GOALS);
  put("docs/toolbox.md", [TOOLBOX_HEADER, "|---|---|---|---|---|", ...rows].join("\n"));
  for (const f of files) put(f, "");
  return root;
}
const SETTINGS = { all: ["wild", "mood", "zones"], optional: ["wild", "mood"] };
const ROW = (tool: string, line: string, setting: string) => `| ${tool} | ${line} | ${setting} | docs/a.md | tests/a.test.ts |`;

describe("the toolbox check", () => {
  it("passes on this repo", async () => {
    expect(checkToolbox(process.cwd(), await scenarioSettings())).toEqual([]);
  });
  it("is quiet when every setting has a row", () => {
    expect(checkToolbox(repo([ROW("World", "village", "`wild`"), ROW("Mood", "measures", "`mood`"), ROW("Replay", "-", "-")]), SETTINGS)).toEqual([]);
  });
  it("names a setting with no row", () => {
    expect(checkToolbox(repo([ROW("World", "village", "`wild`")]), SETTINGS)).toEqual(["setting mood has no row in docs/toolbox.md"]);
  });
  it("names a line that is no goal, a setting that does not exist and a missing file", () => {
    const problems = checkToolbox(repo([ROW("World", "fun", "`wild`"), ROW("Mood", "measures", "`mood`"), ROW("Ghost", "-", "`ghost`")], ["docs/a.md"]), SETTINGS);
    expect(problems).toContain('World: line "fun" is not one of village, measures');
    expect(problems).toContain("Ghost: the scenario has no setting ghost");
    expect(problems).toContain("World: tests/a.test.ts does not exist");
  });
  it("fails without goals to check against", () => {
    const root = repo([]);
    writeFileSync(join(root, "docs/knowledge/goals.md"), "no table");
    expect(checkToolbox(root, SETTINGS)[0]).toContain("no research lines");
  });
});

describe("the roll of a research session", () => {
  it("reads the dial and the lines from the goals", () => {
    expect(dialOf(GOALS)).toBe("high");
    expect(linesOf(GOALS)).toEqual(["village", "measures"]);
    expect(() => dialOf("**Dial: wild.**")).toThrow("must say");
  });
  it("gives each mode its share of a hundred", () => {
    for (const [dial, shares] of Object.entries(DIAL)) {
      expect(shares[0] + shares[1] + shares[2]).toBe(100);
      const modes = Array.from({ length: 100 }, (_, n) => modeOf(dial, n));
      expect(["advance", "adjacent", "wild"].map((m) => modes.filter((x) => x === m).length)).toEqual([...shares]);
    }
    expect(BEST).toBeGreaterThan(1);
  });
  it("bars a line two sessions in a row worked on, and no other", () => {
    expect(barred(["advance village", "wild village", "adjacent minds"])).toBe("village");
    expect(barred(["advance village", "wild minds", "adjacent village"])).toBeUndefined();
    expect(barred(["advance village"])).toBeUndefined();
    expect(barred(["wild -", "wild -"])).toBeUndefined();
  });
});
