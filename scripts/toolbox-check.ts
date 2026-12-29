/**
 * The toolbox check: docs/toolbox.md against the scenario's settings, the files it names and the lines of
 * docs/knowledge/goals.md. `pnpm research:toolbox`; one line per problem, exit 1 when there is any.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { table } from "./ledger-check.js";

export const TOOLBOX_HEADER = "| Tool | Line | Setting | Page | Test |";
/** Optional settings that place or restrict people and are no tool of their own. */
const NOT_TOOLS = ["spread", "actions"];

/** The ids of the research lines: the first, code-quoted cell of the rows of goals.md. */
export function linesOf(goals: string): string[] {
  return goals.split("\n").flatMap((l) => /^\| `([a-z-]+)` \|/.exec(l)?.[1] ?? []);
}

export interface Settings { all: string[]; optional: string[] }

/** Every problem found, one line each; empty when the toolbox is whole. */
export function checkToolbox(root: string, settings: Settings): string[] {
  const path = join(root, "docs", "toolbox.md"), goals = join(root, "docs", "knowledge", "goals.md");
  if (!existsSync(path)) return [`${path}: no toolbox`];
  const lines = existsSync(goals) ? linesOf(readFileSync(goals, "utf8")) : [];
  if (!lines.length) return [`${goals}: no research lines to check the toolbox against`];
  const { header, rows } = table(readFileSync(path, "utf8"));
  if (header !== TOOLBOX_HEADER) return [`toolbox: the table must begin "${TOOLBOX_HEADER}"`];
  const problems: string[] = [], listed = new Set<string>();
  for (const [tool, line, setting, page, test] of rows) {
    if (line !== "-" && !lines.includes(line)) problems.push(`${tool}: line "${line}" is not one of ${lines.join(", ")}`);
    const key = /^`(.+)`$/.exec(setting)?.[1];
    if (setting !== "-" && !key) problems.push(`${tool}: setting "${setting}" is neither - nor a setting in backticks`);
    if (key && !settings.all.includes(key)) problems.push(`${tool}: the scenario has no setting ${key}`);
    if (key) listed.add(key);
    for (const f of [page, test]) if (!f || !existsSync(join(root, f))) problems.push(`${tool}: ${f || "a file"} does not exist`);
  }
  for (const k of settings.optional) if (!listed.has(k) && !NOT_TOOLS.includes(k)) problems.push(`setting ${k} has no row in docs/toolbox.md`);
  return problems;
}

/** The scenario's settings, read off its schema: its own, and the mind's as `mind.<name>`. */
export async function scenarioSettings(): Promise<Settings> {
  const { Scenario } = await import("../src/sim/scenario.js");
  type Def = { def: { type: string; innerType?: Def }; shape?: Record<string, Def> };
  const shape = (Scenario as unknown as { in: { shape: Record<string, Def> } }).in.shape;
  const mind = shape.mind.def.innerType?.shape;
  if (!mind) throw new Error("the mind's settings cannot be read off the scenario's schema");
  const every = { ...shape, ...Object.fromEntries(Object.entries(mind).map(([k, v]) => [`mind.${k}`, v])) };
  return { all: Object.keys(every), optional: Object.keys(every).filter((k) => every[k].def.type === "optional") };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const problems = checkToolbox(process.cwd(), await scenarioSettings());
  for (const p of problems) console.log(p);
  if (problems.length) process.exit(1);
  console.log("toolbox: every setting has its row, and every row its page and test");
}
