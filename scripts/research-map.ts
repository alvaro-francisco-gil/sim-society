/**
 * The research-map generator: written from agent-research's
 * bootstrapping-a-research-repo/assets/checks.md, specification version 0.1.0, section 2.
 *
 * Reads the vocabulary in docs/knowledge/research-map.md, the tags in docs/experiments/map-tags.md, the
 * ledger's ids, the assumptions and the Phase, and writes the coverage section of research-map.md.
 *   pnpm research:map            rewrite the coverage section
 *   pnpm research:map --check    validate; exit 1 if anything is invalid or the section is stale
 *   pnpm research:map --print    print the section, change nothing
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { table } from "./ledger-check.js";

/** The axes whose first values define an experiment's cell. */
export const CELL_AXES = ["task", "method", "setting"];
/** The two-axis tables shown. */
export const PAIRS: [string, string][] = [["task", "method"], ["method", "setting"]];
/** Fewer model experiments than this in a cell (but more than none) marks it thin. */
export const THIN = 2;
/** The method value of a count or description, not a model experiment. */
export const CENSUS = "census";
const ASSUMPTION_STATUSES = ["untested", "tested-holds", "refuted"];
const VOCAB = ["<!-- vocabulary:start -->", "<!-- vocabulary:end -->"];
const COVERAGE = ["<!-- coverage:start -->", "<!-- coverage:end -->"];

export interface MapConfig { cellAxes: string[]; pairs: [string, string][]; thin: number }
export const DEFAULT_CONFIG: MapConfig = { cellAxes: CELL_AXES, pairs: PAIRS, thin: THIN };

type Tags = Record<string, string[]>;
interface Assumption { id: string; claim: string; status: string; cells: Record<string, string>[] }

const read = (p: string) => (existsSync(p) ? readFileSync(p, "utf8") : "");
const between = (text: string, [a, b]: string[]) => {
  const i = text.indexOf(a), j = text.indexOf(b);
  return i >= 0 && j > i ? text.slice(i + a.length, j) : null;
};

function parseAssumptions(text: string, file: string, errors: string[]): Assumption[] {
  const out: Assumption[] = [];
  const blocks: string[] = [];
  for (const l of text.split("\n")) {
    if (l.startsWith("### ")) blocks.push(l);
    else if (blocks.length) blocks[blocks.length - 1] += "\n" + l;
  }
  for (const b of blocks) {
    const lines = b.split("\n");
    const head = /^### (A-[a-z0-9]+(?:-[a-z0-9]+)*):\s*(.*)$/.exec(lines[0].trim());
    if (!head) { errors.push(`${file}: "${lines[0].trim()}" has no A-<slug> id`); continue; }
    const [, id, claim] = head;
    const field = (name: string) => lines.map((l) => new RegExp(`^- \\*\\*${name}:\\*\\*\\s*(.*)$`).exec(l.trim())).find(Boolean)?.[1].trim();
    const status = field("Status"), cellsText = field("Cells");
    if (!claim) errors.push(`${file}: ${id} has no claim`);
    if (status === undefined) errors.push(`${file}: ${id} has no Status`);
    else if (!ASSUMPTION_STATUSES.includes(status)) errors.push(`${file}: ${id} status "${status}" is not one of ${ASSUMPTION_STATUSES.join(", ")}`);
    if (cellsText === undefined) { errors.push(`${file}: ${id} has no Cells`); continue; }
    const cells = cellsText === "-" ? [] : cellsText.split(";").map((c) => c.trim()).filter(Boolean).map((c) =>
      Object.fromEntries(c.split("&").map((kv) => kv.trim().split("=").map((x) => x.trim()) as [string, string])));
    out.push({ id, claim, status: status ?? "", cells });
  }
  return out;
}

/** Validates everything and builds the coverage section. Errors are one line each. */
export function buildMap(root: string, config: MapConfig = DEFAULT_CONFIG): { errors: string[]; section: string } {
  const errors: string[] = [];
  const mapText = read(join(root, "docs/knowledge/research-map.md"));
  const vocabText = between(mapText, VOCAB);
  if (vocabText === null) return { errors: ["research-map.md: no vocabulary between the vocabulary markers"], section: "" };
  const vocab = new Map<string, string[]>();
  for (const [axis, value] of table(vocabText).rows) {
    if (!axis || !value) continue;
    if (!vocab.has(axis)) vocab.set(axis, []);
    vocab.get(axis)!.push(value);
  }
  const axes = [...vocab.keys()];

  const ledgerIds = table(read(join(root, "docs/experiments/ledger.md"))).rows.map((r) => r[0]);
  const tagTable = table(read(join(root, "docs/experiments/map-tags.md")));
  const expectedHeader = `| id | ${axes.join(" | ")} |`;
  if (tagTable.header !== expectedHeader) errors.push(`map-tags.md: header must be "${expectedHeader}", is "${tagTable.header ?? "(none)"}"`);
  const tags = new Map<string, Tags>();
  for (const row of tagTable.rows) {
    const [id, ...rest] = row;
    if (rest.length !== axes.length) { errors.push(`map-tags.md: ${id} has ${rest.length} tag cells, not ${axes.length}`); continue; }
    const t: Tags = {};
    axes.forEach((axis, i) => {
      const values = rest[i] === "-" || rest[i] === "" ? [] : rest[i].split(",").map((v) => v.trim());
      const seen = new Set<string>();
      for (const v of values) {
        if (!vocab.get(axis)!.includes(v)) errors.push(`map-tags.md: ${id} ${axis}="${v}" is not in the vocabulary`);
        if (seen.has(v)) errors.push(`map-tags.md: ${id} ${axis}="${v}" is repeated`);
        seen.add(v);
      }
      t[axis] = values;
    });
    tags.set(id, t);
  }
  for (const id of ledgerIds) if (!tags.has(id)) errors.push(`map-tags.md: ledger id ${id} has no tags row`);
  for (const id of tags.keys()) if (!ledgerIds.includes(id)) errors.push(`map-tags.md: ${id} is not in the ledger`);

  const assumptions = [
    ...parseAssumptions(read(join(root, "docs/knowledge/assumptions.md")), "assumptions.md", errors),
    ...parseAssumptions(read(join(root, "docs/knowledge/assumptions-archive.md")), "assumptions-archive.md", errors),
  ];
  for (const a of assumptions) for (const c of a.cells) for (const [axis, value] of Object.entries(c)) {
    if (!vocab.has(axis)) errors.push(`assumptions: ${a.id} names unknown axis "${axis}"`);
    else if (!vocab.get(axis)!.includes(value)) errors.push(`assumptions: ${a.id} ${axis}="${value}" is not in the vocabulary`);
  }

  const phases = [...read(join(root, "docs/knowledge/directions.md")).matchAll(/\*\*Phase:\s*([^*]+?)\.?\*\*/g)];
  const phase = phases.length ? phases[phases.length - 1][1].trim() : "explore";

  // The section.
  const ids = ledgerIds.filter((id) => tags.has(id));
  const isModel = (t: Tags) => !(t.method?.length && t.method.every((m) => m === CENSUS));
  const cellAxes = config.cellAxes.filter((a) => vocab.has(a));
  const cellOf = (t: Tags) => cellAxes.map((a) => t[a]?.[0] ?? "-").join("/");
  const out: string[] = [];
  const models = ids.filter((id) => isModel(tags.get(id)!)).length;
  out.push(`Phase: ${phase}. ${ids.length} experiments tagged, ${models} model experiments.`, "");

  out.push(`### Last experiments and their cells (${cellAxes.join("/")})`, "");
  if (!ids.length) out.push("(none yet)");
  else {
    for (const id of ids.slice(-10)) out.push(`- ${id}: ${cellOf(tags.get(id)!)}`);
    const last = cellOf(tags.get(ids[ids.length - 1])!);
    let run = 0;
    for (let i = ids.length - 1; i >= 0 && cellOf(tags.get(ids[i])!) === last; i--) run++;
    out.push("", `Current run: ${run} in ${last}.`);
    const exploited = phase.startsWith("exploit") ? phase.slice("exploit".length).split(",").map((c) => c.trim().replace(/`/g, "")).filter(Boolean) : [];
    if (phase === "explore" && run >= 3) out.push(`**The next experiment must leave ${last}** (explore: at most three in a row in one cell).`);
    else if (phase.startsWith("exploit") && !exploited.includes(last) && run >= 3) out.push(`**The next experiment must leave ${last}** (not an exploited cell).`);
  }
  out.push("");

  for (const [a, b] of config.pairs) {
    if (!vocab.has(a) || !vocab.has(b)) continue;
    const count = (va: string, vb: string) => ids.filter((id) => { const t = tags.get(id)!; return isModel(t) && t[a]?.includes(va) && t[b]?.includes(vb); }).length;
    const cols = vocab.get(b)!.filter((v) => !(b === "method" && v === CENSUS));
    const rows = vocab.get(a)!.filter((v) => !(a === "method" && v === CENSUS));
    out.push(`### ${a} × ${b} (model experiments; * thin, under ${config.thin})`, "");
    out.push(`| ${a} \\ ${b} | ${cols.join(" | ")} |`, `|---|${cols.map(() => "---").join("|")}|`);
    for (const va of rows) out.push(`| ${va} | ${cols.map((vb) => { const n = count(va, vb); return n > 0 && n < config.thin ? `${n}*` : String(n); }).join(" | ")} |`);
    out.push("");
  }

  out.push("### Untested assumptions", "");
  const untested = assumptions.filter((x) => x.status === "untested");
  if (!untested.length) out.push("(none)");
  for (const x of untested) {
    const where = x.cells.length ? x.cells.map((c) => {
      const n = ids.filter((id) => Object.entries(c).every(([axis, v]) => tags.get(id)![axis]?.includes(v))).length;
      return `${Object.entries(c).map(([k, v]) => `${k}=${v}`).join(" & ")} (${n} experiments)`;
    }).join("; ") : "no cell";
    out.push(`- ${x.id}: ${x.claim} — ${where}`);
  }
  return { errors, section: "\n" + out.join("\n").trimEnd() + "\n" };
}

/** Runs one mode; returns the exit code and what to print. */
export function runMap(root: string, mode: "write" | "check" | "print", config: MapConfig = DEFAULT_CONFIG): { code: number; out: string } {
  const { errors, section } = buildMap(root, config);
  if (errors.length) return { code: 1, out: errors.join("\n") };
  if (mode === "print") return { code: 0, out: section };
  const path = join(root, "docs/knowledge/research-map.md");
  const text = readFileSync(path, "utf8");
  const current = between(text, COVERAGE);
  if (current === null) return { code: 1, out: "research-map.md: no coverage markers" };
  if (mode === "check") return current === section ? { code: 0, out: "research map: ok" } : { code: 1, out: "research-map.md: the coverage section is stale; run pnpm research:map" };
  const i = text.indexOf(COVERAGE[0]) + COVERAGE[0].length, j = text.indexOf(COVERAGE[1]);
  if (current !== section) writeFileSync(path, text.slice(0, i) + section + text.slice(j));
  return { code: 0, out: current === section ? "research map: unchanged" : "research map: coverage rewritten" };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const mode = process.argv.includes("--check") ? "check" : process.argv.includes("--print") ? "print" : "write";
  const { code, out } = runMap(process.cwd(), mode);
  console.log(out);
  process.exit(code);
}
