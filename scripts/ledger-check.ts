/**
 * The ledger check: written from agent-research's bootstrapping-a-research-repo/assets/checks.md,
 * specification version 0.1.0, section 1. The record format is running-experiments' "The record".
 *
 * Reads docs/experiments/ledger.md and every docs/experiments/<date>-*.md record, and prints one line
 * per disagreement between them. `pnpm research:ledger`; exit 1 when anything is wrong.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const LEDGER_HEADER = "| id | status | verdict | direction | task | headline | record |";
export const STATUSES = ["planned", "running", "done", "abandoned", "crashed"];
export const VERDICTS = ["supports", "refutes", "inconclusive", "artefact", "none"];
export const FIELDS = ["Status", "Verdict", "Direction", "Task", "Data", "Code", "Runs", "Budget"];
export const SECTIONS = ["Question", "Prediction", "What would prove it wrong", "Controls", "Setup", "Result", "Skeptic check", "Reading", "Next"];
const ID = /^\d{4}-\d{2}-\d{2}-[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** The cells of a Markdown table row, trimmed; null for a line that is not a row. */
export function cells(line: string): string[] | null {
  const t = line.trim();
  if (!t.startsWith("|") || !t.endsWith("|")) return null;
  return t.slice(1, -1).split("|").map((c) => c.trim());
}
const isRule = (c: string[]) => c.every((x) => /^:?-{3,}:?$/.test(x));

/** The rows of the first table in a Markdown text: its header line and its data rows. */
export function table(text: string): { header: string | null; rows: string[][] } {
  const lines = text.split("\n");
  const start = lines.findIndex((l) => cells(l) !== null);
  if (start < 0) return { header: null, rows: [] };
  const rows: string[][] = [];
  for (const l of lines.slice(start + 1)) {
    const c = cells(l);
    if (!c) break;
    if (!isRule(c)) rows.push(c);
  }
  return { header: lines[start].trim(), rows };
}

interface Row { id: string; status: string; verdict: string; record: string }

function checkRecord(id: string, text: string, problems: string[]): { status?: string; verdict?: string } {
  const lines = text.split("\n");
  const title = lines.find((l) => l.trim() !== "")?.trim() ?? "";
  if (!title.startsWith(`# ${id}: `) || title.length <= `# ${id}: `.length) problems.push(`${id}: title line must be "# ${id}: <title>", is "${title}"`);
  const fields = new Map<string, string>();
  const fieldOrder: string[] = [];
  for (const l of lines) {
    const m = /^- \*\*([^*]+):\*\*\s*(.*)$/.exec(l.trim());
    if (m && FIELDS.includes(m[1]) && !fields.has(m[1])) { fields.set(m[1], m[2].trim()); fieldOrder.push(m[1]); }
  }
  for (const f of FIELDS) if (!fields.has(f)) problems.push(`${id}: missing field ${f}`);
  const expectedFields = FIELDS.filter((f) => fields.has(f));
  if (fieldOrder.join("|") !== expectedFields.join("|")) problems.push(`${id}: fields out of order (${fieldOrder.join(", ")})`);
  const heads = lines.map((l, i) => ({ l: l.trim(), i })).filter((x) => x.l.startsWith("## ")).map((x) => ({ name: x.l.slice(3).trim(), i: x.i }));
  const found = heads.map((h) => h.name).filter((n) => SECTIONS.includes(n));
  for (const s of SECTIONS) if (!found.includes(s)) problems.push(`${id}: missing section ## ${s}`);
  const expected = SECTIONS.filter((s) => found.includes(s));
  if (found.join("|") !== expected.join("|")) problems.push(`${id}: sections out of order (${found.join(", ")})`);
  const status = fields.get("Status"), verdict = fields.get("Verdict");
  if (status !== undefined && !STATUSES.includes(status)) problems.push(`${id}: status "${status}" is not one of ${STATUSES.join(", ")}`);
  if (verdict !== undefined && !VERDICTS.includes(verdict)) problems.push(`${id}: verdict "${verdict}" is not one of ${VERDICTS.join(", ")}`);
  if (status === "done" && (verdict === "supports" || verdict === "refutes")) {
    const at = heads.findIndex((h) => h.name === "Skeptic check");
    if (at >= 0) {
      const end = heads[at + 1]?.i ?? lines.length;
      if (lines.slice(heads[at].i + 1, end).every((l) => l.trim() === "")) problems.push(`${id}: done with verdict ${verdict} but the Skeptic check section is empty`);
    }
  }
  return { status, verdict };
}

/** Every problem found, one line each; empty when ledger and records agree. */
export function checkLedger(root: string): string[] {
  const dir = join(root, "docs", "experiments");
  const problems: string[] = [];
  const ledgerPath = join(dir, "ledger.md");
  if (!existsSync(ledgerPath)) return [`${ledgerPath}: no ledger`];
  const { header, rows } = table(readFileSync(ledgerPath, "utf8"));
  if (header !== LEDGER_HEADER) problems.push(`ledger: header must be "${LEDGER_HEADER}", is "${header ?? "(none)"}"`);
  const byId = new Map<string, Row>();
  for (const c of rows) {
    if (c.length !== 7) { problems.push(`ledger: row "${c.join(" | ")}" has ${c.length} cells, not 7`); continue; }
    const [id, status, verdict, , , , record] = c;
    if (!ID.test(id)) problems.push(`ledger: id "${id}" is not YYYY-MM-DD-<kebab-slug>`);
    if (byId.has(id)) { problems.push(`ledger: id ${id} appears twice`); continue; }
    if (!STATUSES.includes(status)) problems.push(`${id}: ledger status "${status}" is not one of ${STATUSES.join(", ")}`);
    if (!VERDICTS.includes(verdict)) problems.push(`${id}: ledger verdict "${verdict}" is not one of ${VERDICTS.join(", ")}`);
    if (record !== `[${id}](${id}.md)`) problems.push(`${id}: record cell must be [${id}](${id}.md), is "${record}"`);
    byId.set(id, { id, status, verdict, record });
  }
  const records = readdirSync(dir).filter((f) => /^\d{4}-\d{2}-\d{2}-/.test(f) && f.endsWith(".md")).map((f) => f.slice(0, -3)).sort();
  for (const id of records) {
    if (!ID.test(id)) problems.push(`${id}.md: id is not YYYY-MM-DD-<kebab-slug>`);
    const r = checkRecord(id, readFileSync(join(dir, `${id}.md`), "utf8"), problems);
    const row = byId.get(id);
    if (!row) { problems.push(`${id}: record has no ledger row`); continue; }
    if (r.status !== undefined && row.status !== r.status) problems.push(`${id}: status differs: ledger "${row.status}", record "${r.status}"`);
    if (r.verdict !== undefined && row.verdict !== r.verdict) problems.push(`${id}: verdict differs: ledger "${row.verdict}", record "${r.verdict}"`);
  }
  for (const id of byId.keys()) if (!records.includes(id)) problems.push(`${id}: ledger row has no record file`);
  return problems;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const problems = checkLedger(process.cwd());
  for (const p of problems) console.log(p);
  if (problems.length) process.exit(1);
  console.log("ledger check: ok");
}
