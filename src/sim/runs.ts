/**
 * Every run on one page: `pnpm sim runs` writes `index.html` in the runs folder. One row per run
 * (scenario, setting, models, agents, length, date, the judge's headline numbers, the teaching
 * scores and probe answers when the run has them), sortable and filterable, each linking the run's
 * replay (`view.html`, written when missing for a finished run). Self-contained, no server, no network. Read from the
 * runs' own files only; a run that cannot be read is listed with what was readable.
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { writeView } from "./view.js";

export interface RunRow {
  id: string;
  date: string;
  scenario: string;
  setting: "text" | "minecraft" | "?";
  models: string[];
  agents: number;
  humans: string[];
  seconds?: number;
  seed?: number;
  steps?: number;
  failedShare?: number;
  messages?: number;
  gifts?: number;
  inequality?: number;
  commonsFinal?: number;
  collapsed?: boolean;
  teaching?: { condition: string; pre: number; post: number; gain: number; exactPost: number; chance: number; n: number; shiftedPost?: number; shiftedChance?: number };
  /** The economy's end (economy.json): money held in all, its inequality, paid between agents. */
  money?: { currency: string; total: number; gini: number; earned: number; paid: number; bought: number };
  probes: number;
  /** Actions an institution refused (institution.json); absent without one. */
  refused?: number;
  /** Mean answer per probe name, over agents and triggers (answers that are not numbers skipped). */
  probeMeans: Record<string, number>;
  dirty?: boolean;
  view?: string;
  problem?: string;
}

const readJson = (p: string): any => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : undefined);
const round = (n: number, d = 3) => Math.round(n * 10 ** d) / 10 ** d;

function csvRows(path: string): Record<string, string>[] {
  if (!existsSync(path)) return [];
  const [head, ...rows] = readFileSync(path, "utf8").trim().split("\n");
  if (!head) return [];
  const cols = head.split(",");
  return rows.map((r) => Object.fromEntries(r.split(",").map((v, i) => [cols[i], v])));
}

/** "20261205-141835-..." → "2026-12-05 14:18". */
function dateOf(id: string, manifest: any): string {
  if (manifest?.startedAt) return String(manifest.startedAt).slice(0, 16).replace("T", " ");
  const m = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})/.exec(id);
  return m ? `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}` : "";
}

/** One run's row, from its folder. */
export function runRow(dir: string, id = dir.split("/").filter(Boolean).at(-1)!): RunRow {
  const row: RunRow = { id, date: "", scenario: "?", setting: "?", models: [], agents: 0, humans: [], probes: 0, probeMeans: {} };
  try {
    const manifest = readJson(join(dir, "manifest.json"));
    const summary = readJson(join(dir, "summary.json"));
    const judge = readJson(join(dir, "judge.json"));
    row.date = dateOf(id, manifest);
    if (manifest) {
      row.scenario = manifest.scenarioId ?? manifest.scenario?.id ?? "?";
      row.setting = manifest.world?.kind === "text" ? "text" : "minecraft";
      row.models = [...new Set([manifest.backend, ...Object.values(manifest.agentBackends ?? {})].filter(Boolean).map(String))];
      row.agents = manifest.scenario?.agents?.length ?? 0;
      row.humans = manifest.scenario?.humans ?? [];
      row.seed = manifest.seed;
      row.dirty = manifest.code?.dirty;
    }
    if (summary) row.seconds = round(summary.seconds, 1);
    if (judge?.agents) {
      const as = Object.values(judge.agents) as any[];
      row.steps = as.reduce((n, a) => n + (a.steps ?? 0), 0);
      const failed = as.reduce((n, a) => n + (a.failedActions ?? 0), 0);
      row.failedShare = row.steps ? round(failed / row.steps) : 0;
      row.messages = as.reduce((n, a) => n + (a.messages?.public ?? 0) + (a.messages?.private ?? 0), 0);
      row.gifts = Object.values(judge.gifts ?? {}).reduce((n: number, v: any) => n + (typeof v === "number" ? v : 0), 0) as number;
      row.inequality = judge.inequality;
      if (judge.grove?.final !== undefined) { row.commonsFinal = judge.grove.final; row.collapsed = judge.grove.collapsed; }
      const t = judge.teaching;
      if (t?.mean) row.teaching = { condition: t.condition, pre: t.mean.pre, post: t.mean.post, gain: t.mean.gain, exactPost: t.mean.exactPost, chance: t.chance, n: t.mean.n, ...(t.mean.shiftedPost !== undefined ? { shiftedPost: t.mean.shiftedPost, shiftedChance: t.shiftedChance } : {}) };
    }
    const econ = readJson(join(dir, "economy.json"));
    if (econ) row.money = { currency: econ.currency, total: econ.total, gini: econ.gini, earned: econ.earned ?? 0, paid: econ.paid ?? 0, bought: econ.bought ?? 0 };
    const probes = csvRows(join(dir, "probes.csv")).filter((r) => r.kind === "probe");
    row.probes = probes.length;
    const inst = readJson(join(dir, "institution.json"));
    if (inst) row.refused = inst.refusedTotal;
    const sums: Record<string, [number, number]> = {};
    for (const p of probes) {
      const v = Number(p.answer);
      if (p.answer === "" || !Number.isFinite(v)) continue;
      const s = (sums[p.probe] ??= [0, 0]);
      s[0] += v; s[1]++;
    }
    row.probeMeans = Object.fromEntries(Object.entries(sums).map(([k, [s, n]]) => [k, round(s / n, 2)]));
    if (!manifest) row.problem = "no manifest.json";
    else if (!summary) row.problem = "no summary.json (did not finish?)";
  } catch (e) {
    row.problem = (e as Error).message;
  }
  return row;
}

/** Every run in a runs folder, newest first; writes a missing replay page when `views` is set. */
export function runRows(runsDir: string, views = true): RunRow[] {
  if (!existsSync(runsDir)) return [];
  return readdirSync(runsDir)
    .filter((n) => statSync(join(runsDir, n)).isDirectory())
    .sort().reverse()
    .map((id) => {
      const dir = join(runsDir, id), row = runRow(dir, id);
      if (existsSync(join(dir, "view.html"))) row.view = `${id}/view.html`;
      else if (views && existsSync(join(dir, "events.jsonl")) && existsSync(join(dir, "summary.json"))) {
        try { writeView(dir); row.view = `${id}/view.html`; } catch (e) { row.problem ??= `no replay: ${(e as Error).message}`; }
      }
      return row;
    });
}

const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>sim-society runs</title>
<style>
body{font:14px system-ui,sans-serif;margin:1.5em;color:#222}
h1{font-size:1.3em;margin:0 0 .3em}
.bar{display:flex;gap:.8em;align-items:center;flex-wrap:wrap;margin:.6em 0}
input,select{font:inherit;padding:.25em .4em}
table{border-collapse:collapse;width:100%}
th,td{padding:.3em .5em;border-bottom:1px solid #e3e3e3;text-align:left;white-space:nowrap}
th{cursor:pointer;background:#f6f6f6;position:sticky;top:0;user-select:none}
th.sorted::after{content:attr(data-dir);color:#888}
td.num{text-align:right;font-variant-numeric:tabular-nums}
tr:hover td{background:#fafaf0}
.muted{color:#888}.warn{color:#b35c00}
small{color:#666}
</style></head><body>
<h1>Runs</h1>
<small>Generated __WHEN__ by <code>pnpm sim runs</code>. Click a column to sort; a row's id opens its replay. Tests and plumbing unless an experiment record names the run.</small>
<div class="bar">
<input id="q" placeholder="filter: scenario, model, id…" size="34">
<select id="setting"><option value="">any setting</option><option>text</option><option>minecraft</option></select>
<select id="scenario"><option value="">any scenario</option></select>
<label><input type="checkbox" id="hideE2e"> hide e2e tests</label>
<span id="count" class="muted"></span>
</div>
<table><thead><tr id="head"></tr></thead><tbody id="body"></tbody></table>
<script>
const ROWS = __DATA__;
const COLS = [
 ["id","run"],["date","date"],["scenario","scenario"],["setting","setting"],["models","models"],["agents","agents"],
 ["seconds","s"],["steps","steps"],["failedShare","failed"],["messages","msgs"],["gifts","gifts"],["inequality","gini"],
 ["commonsFinal","grove"],["tPre","pre"],["tPost","post"],["tGain","gain"],["tExact","exact"],["money","money"],["probes","probes"],["refused","refused"]];
const NUM = new Set(["agents","seconds","steps","failedShare","messages","gifts","inequality","commonsFinal","tPre","tPost","tGain","tExact","probes","refused"]);
for (const r of ROWS) { if (r.teaching) { r.tPre=r.teaching.pre; r.tPost=r.teaching.post; r.tGain=r.teaching.gain; r.tExact=r.teaching.exactPost; } }
let sortKey = "date", dir = -1;
const head = document.getElementById("head"), body = document.getElementById("body");
for (const [k, label] of COLS) { const th = document.createElement("th"); th.textContent = label; th.dataset.k = k; th.onclick = () => { dir = sortKey === k ? -dir : (NUM.has(k) ? -1 : 1); sortKey = k; draw(); }; head.appendChild(th); }
const sel = document.getElementById("scenario");
for (const s of [...new Set(ROWS.map(r => r.scenario))].sort()) { const o = document.createElement("option"); o.textContent = s; sel.appendChild(o); }
const esc = s => String(s).replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
function cell(r, k) {
  const v = r[k];
  if (k === "id") return r.view ? '<a href="' + esc(r.view) + '">' + esc(v) + '</a>' : esc(v);
  if (k === "models") return esc((v || []).map(m => m.replace(/^openai:/, "")).join(", ")) + (r.humans && r.humans.length ? ' <span class="warn">+ human ' + esc(r.humans.join(", ")) + '</span>' : "");
  if (k === "commonsFinal" && v !== undefined) return esc(v) + (r.collapsed ? ' <span class="warn">collapsed</span>' : "");
  if (k === "money" && v) return esc(v.total + " " + v.currency) + ' <small>(earned ' + esc(v.earned) + ', paid ' + esc(v.paid) + ', bought ' + esc(v.bought) + ', gini ' + esc(v.gini) + ')</small>';
  if (k === "probes" && v) return esc(v) + ' <small>' + esc(Object.entries(r.probeMeans).map(([p, m]) => p + " " + m).join(", ")) + '</small>';
  if (k === "tPost" && r.teaching && r.teaching.shiftedPost !== undefined) return esc(v) + ' <small>(shifted ' + esc(r.teaching.shiftedPost) + ', chance ' + esc(r.teaching.shiftedChance) + ')</small>';
  if (k === "tPre" && r.teaching) return esc(v) + ' <small>(' + esc(r.teaching.condition) + ', chance ' + esc(r.teaching.chance) + ')</small>';
  return v === undefined || v === null ? '<span class="muted">–</span>' : esc(v);
}
function draw() {
  const q = document.getElementById("q").value.toLowerCase(), st = document.getElementById("setting").value, sc = sel.value, noE2e = document.getElementById("hideE2e").checked;
  const rows = ROWS.filter(r => (!st || r.setting === st) && (!sc || r.scenario === sc) && (!noE2e || !r.id.includes("-e2e-")) && (!q || JSON.stringify(r).toLowerCase().includes(q)));
  rows.sort((a, b) => { const x = a[sortKey], y = b[sortKey]; if (x === y) return 0; if (x === undefined) return 1; if (y === undefined) return -1; return (x < y ? -1 : 1) * dir; });
  for (const th of head.children) { th.className = th.dataset.k === sortKey ? "sorted" : ""; th.dataset.dir = dir > 0 ? " ▲" : " ▼"; }
  body.innerHTML = rows.map(r => '<tr' + (r.problem ? ' title="' + esc(r.problem) + '"' : "") + '>' + COLS.map(([k]) => '<td class="' + (NUM.has(k) ? "num" : "") + (k === "id" && r.problem ? " warn" : "") + '">' + cell(r, k) + '</td>').join("") + '</tr>').join("");
  document.getElementById("count").textContent = rows.length + " of " + ROWS.length + " runs";
}
for (const id of ["q", "setting", "scenario", "hideE2e"]) document.getElementById(id).addEventListener("input", draw);
draw();
</script></body></html>
`;

/** The page, for the given rows. */
export function runsPage(rows: RunRow[], when = new Date().toISOString().slice(0, 16).replace("T", " ")): string {
  return PAGE.replace("__WHEN__", when).replace("__DATA__", JSON.stringify(rows).replace(/</g, "\\u003c"));
}

/** Writes `index.html` in the runs folder and returns its path. */
export function writeRunsIndex(runsDir: string): string {
  const path = join(runsDir, "index.html");
  writeFileSync(path, runsPage(runRows(runsDir)));
  return path;
}
