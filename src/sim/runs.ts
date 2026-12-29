/**
 * Every run on one page: `pnpm sim runs` writes `index.html` in the runs folder. One row per run
 * (scenario, setting, models, agents, length, date, the judge's headline numbers, the teaching
 * scores and probe answers when the run has them), sortable and filterable, each linking the run's
 * replay (`view.html`, written when missing for a finished run). A series panel sets chosen runs side by
 * side (ticked, or one scenario's, or one set of lives'): a measure at each run's end, and each run's curve
 * over its own time (src/analysis/development.ts). Self-contained, no server, no network. Read from the
 * runs' own files only; a run that cannot be read is listed with what was readable.
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { writeView } from "./view.js";
import { DevelopmentTrend, development, trendOf } from "../analysis/development.js";
import { CHART_CSS, CHART_JS } from "./charts.js";
import type { RunEvent } from "./log.js";
import { teachMeans } from "./teach.js";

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
  /** Steps whose model call was refused or failed (summary.json; runs before 2026-12-10 do not count them). */
  modelErrors?: number;
  messages?: number;
  gifts?: number;
  inequality?: number;
  commonsFinal?: number;
  collapsed?: boolean;
  teaching?: { condition: string; pre?: number; post?: number; gain?: number; exactPost?: number; chance: number; n: number; shiftedPost?: number; shiftedChance?: number };
  /** The economy's end (economy.json): money held in all, its inequality, paid between agents. */
  money?: { currency: string; total: number; gini: number; earned: number; paid: number; bought: number };
  probes: number;
  /** Actions an institution refused (institution.json); absent without one. */
  refused?: number;
  /** Mean answer per probe name, over agents and triggers (answers that are not numbers skipped). */
  probeMeans: Record<string, number>;
  dirty?: boolean;
  /** How the population developed (analysis.json, else read from the log): the series panel's data. */
  trend?: DevelopmentTrend;
  /** The lives the run's agents lived (the manifest's `lives.agents`, docs/memory.md), as "<lives id>/<name>". */
  lives?: string[];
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

function trendFromLog(dir: string): DevelopmentTrend | undefined {
  const path = join(dir, "events.jsonl");
  if (!existsSync(path)) return undefined;
  const events = readFileSync(path, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as RunEvent);
  return events.length > 1 ? trendOf(development(events)) : undefined;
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
    if (summary) {
      row.seconds = round(summary.seconds, 1);
      const errs = (summary.agents ?? []).filter((a: any) => a.llmErrors !== undefined);
      if (errs.length) row.modelErrors = errs.reduce((n: number, a: any) => n + a.llmErrors, 0);
    }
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
      if (t?.mean) {
        const m = teachMeans(t);
        row.teaching = { condition: t.condition, pre: m.pre, post: m.post, gain: m.gain, exactPost: m.exactPost, chance: t.chance, n: m.n, ...(m.shiftedPost !== undefined ? { shiftedPost: m.shiftedPost, shiftedChance: t.shiftedChance } : {}) };
      }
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
    const lives = Object.values(manifest?.lives?.agents ?? {}).map((l: any) => String(l?.life ?? "")).filter(Boolean);
    if (lives.length) row.lives = lives;
    row.trend = readJson(join(dir, "analysis.json"))?.development ?? trendFromLog(dir);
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
:root{--bg:#fff;--panel:#fff;--ink:#222;--muted:#888;--line:#e3e3e3;--head:#f6f6f6;--hover:#fafaf0;--warn:#b35c00;--accent:#2f6fde}
@media (prefers-color-scheme:dark){:root{--bg:#18181a;--panel:#232326;--ink:#ececef;--muted:#9a9aa2;--line:#35353a;--head:#232326;--hover:#2a2a2e;--warn:#e8a35c;--accent:#6c9cff}}
body{font:14px system-ui,sans-serif;margin:1.5em;color:var(--ink);background:var(--bg)}
a{color:var(--accent)}
h1{font-size:1.3em;margin:0 0 .3em}h2{font-size:1em;margin:0 0 .4em}
.bar{display:flex;gap:.8em;align-items:center;flex-wrap:wrap;margin:.6em 0}
input,select,button{font:inherit;padding:.25em .4em;color:var(--ink);background:var(--panel);border:1px solid var(--line);border-radius:4px}
table{border-collapse:collapse;width:100%}
th,td{padding:.3em .5em;border-bottom:1px solid var(--line);text-align:left;white-space:nowrap}
th{cursor:pointer;background:var(--head);position:sticky;top:0;user-select:none}
th.sorted::after{content:attr(data-dir);color:var(--muted)}
td.num{text-align:right;font-variant-numeric:tabular-nums}
tr:hover td{background:var(--hover)}
.muted{color:var(--muted)}.warn{color:var(--warn)}
small{color:var(--muted)}
#series{border:1px solid var(--line);border-radius:8px;padding:.8em 1em;margin:.8em 0}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:1.5em}
__CHART_CSS__
</style></head><body>
<h1>Runs</h1>
<small>Generated __WHEN__ by <code>pnpm sim runs</code>. Click a column to sort; a row's id opens its replay. Tests and plumbing unless an experiment record names the run.</small>
<div class="bar">
<input id="q" placeholder="filter: scenario, model, id…" size="34">
<select id="setting"><option value="">any setting</option><option>text</option><option>minecraft</option></select>
<select id="scenario"><option value="">any scenario</option></select>
<select id="life" hidden><option value="">any lives</option></select>
<label><input type="checkbox" id="hideE2e"> hide e2e tests</label>
<span id="count" class="muted"></span>
</div>
<section id="series"><h2>Series: how a population developed from run to run</h2>
<div class="bar"><label>measure <select id="sMeasure"></select></label><label>of <select id="sWho"></select></label><button id="sClear">untick all</button><span id="sNote" class="muted"></span></div>
<div class="pair"><div id="sEnd"></div><div><div id="sOver"></div><div id="sLegend"></div></div></div>
</section>
<table><thead><tr id="head"></tr></thead><tbody id="body"></tbody></table>
<script>
__CHART_JS__
const ROWS = __DATA__;
const COLS = [
 ["pick","✓"],["id","run"],["date","date"],["scenario","scenario"],["setting","setting"],["models","models"],["agents","agents"],
 ["seconds","s"],["steps","steps"],["failedShare","failed"],["modelErrors","model errs"],["messages","msgs"],["gifts","gifts"],["inequality","gini"],
 ["commonsFinal","grove"],["tPre","pre"],["tPost","post"],["tGain","gain"],["tExact","exact"],["money","money"],["probes","probes"],["refused","refused"]];
const NUM = new Set(["agents","seconds","steps","failedShare","modelErrors","messages","gifts","inequality","commonsFinal","tPre","tPost","tGain","tExact","probes","refused"]);
for (const r of ROWS) { if (r.teaching) { r.tPre=r.teaching.pre; r.tPost=r.teaching.post; r.tGain=r.teaching.gain; r.tExact=r.teaching.exactPost; } }
const lifeIds = (r) => [...new Set((r.lives || []).map(l => l.split("/")[0]))];
let sortKey = "date", dir = -1;
const picked = new Set();
const head = document.getElementById("head"), body = document.getElementById("body");
for (const [k, label] of COLS) { const th = document.createElement("th"); th.textContent = label; th.dataset.k = k; if (k !== "pick") th.onclick = () => { dir = sortKey === k ? -dir : (NUM.has(k) ? -1 : 1); sortKey = k; draw(); }; else th.title = "tick runs to set them side by side in the series"; head.appendChild(th); }
const sel = document.getElementById("scenario"), lifeSel = document.getElementById("life");
for (const s of [...new Set(ROWS.map(r => r.scenario))].sort()) { const o = document.createElement("option"); o.textContent = s; sel.appendChild(o); }
const allLives = [...new Set(ROWS.flatMap(lifeIds))].sort();
for (const l of allLives) { const o = document.createElement("option"); o.textContent = l; lifeSel.appendChild(o); }
lifeSel.hidden = !allLives.length;
function cell(r, k) {
  const v = r[k];
  if (k === "pick") return r.trend ? '<input type="checkbox" data-id="' + esc(r.id) + '"' + (picked.has(r.id) ? " checked" : "") + '>' : "";
  if (k === "id") return r.view ? '<a href="' + esc(r.view) + '">' + esc(v) + '</a>' : esc(v);
  if (k === "models") return esc((v || []).map(m => m.replace(/^openai:/, "")).join(", ")) + (r.humans && r.humans.length ? ' <span class="warn">+ human ' + esc(r.humans.join(", ")) + '</span>' : "");
  if (k === "modelErrors" && v) return '<span class="warn">' + esc(v) + '</span>';
  if (k === "commonsFinal" && v !== undefined) return esc(v) + (r.collapsed ? ' <span class="warn">collapsed</span>' : "");
  if (k === "money" && v) return esc(v.total + " " + v.currency) + ' <small>(earned ' + esc(v.earned) + ', paid ' + esc(v.paid) + ', bought ' + esc(v.bought) + ', gini ' + esc(v.gini) + ')</small>';
  if (k === "probes" && v) return esc(v) + ' <small>' + esc(Object.entries(r.probeMeans).map(([p, m]) => p + " " + m).join(", ")) + '</small>';
  if (k === "tPost" && r.teaching && r.teaching.shiftedPost !== undefined) return esc(v) + ' <small>(shifted ' + esc(r.teaching.shiftedPost) + ', chance ' + esc(r.teaching.shiftedChance) + ')</small>';
  if (k === "tPre" && r.teaching) return esc(v) + ' <small>(' + esc(r.teaching.condition) + ', chance ' + esc(r.teaching.chance) + ')</small>';
  return v === undefined || v === null ? '<span class="muted">–</span>' : esc(v);
}
function filtered() {
  const q = document.getElementById("q").value.toLowerCase(), st = document.getElementById("setting").value, sc = sel.value, lf = lifeSel.value, noE2e = document.getElementById("hideE2e").checked;
  return ROWS.filter(r => (!st || r.setting === st) && (!sc || r.scenario === sc) && (!lf || lifeIds(r).includes(lf)) && (!noE2e || !r.id.includes("-e2e-")) && (!q || JSON.stringify(r).toLowerCase().includes(q)));
}
function draw() {
  const rows = filtered();
  rows.sort((a, b) => { const x = a[sortKey], y = b[sortKey]; if (x === y) return 0; if (x === undefined) return 1; if (y === undefined) return -1; return (x < y ? -1 : 1) * dir; });
  for (const th of head.children) { th.className = th.dataset.k === sortKey ? "sorted" : ""; th.dataset.dir = dir > 0 ? " ▲" : " ▼"; }
  body.innerHTML = rows.map(r => '<tr' + (r.problem ? ' title="' + esc(r.problem) + '"' : "") + '>' + COLS.map(([k]) => '<td class="' + (NUM.has(k) ? "num" : "") + (k === "id" && r.problem ? " warn" : "") + '">' + cell(r, k) + '</td>').join("") + '</tr>').join("");
  document.getElementById("count").textContent = rows.length + " of " + ROWS.length + " runs";
  drawSeries();
}
// The series: the ticked runs, else the runs a scenario or a life filter leaves; oldest first, at most 40.
const MAX_SERIES = 40, mSel = document.getElementById("sMeasure"), wSel = document.getElementById("sWho");
function seriesRuns() {
  const base = picked.size ? ROWS.filter(r => picked.has(r.id)) : (sel.value || lifeSel.value) ? filtered() : [];
  return base.filter(r => r.trend).sort((a, b) => (a.date + a.id < b.date + b.id ? -1 : 1)).slice(-MAX_SERIES);
}
const fill = (s, values, keep) => { const cur = s.value; s.innerHTML = values.map(v => '<option value="' + esc(v[0]) + '">' + esc(v[1]) + '</option>').join(""); if (values.some(v => v[0] === cur)) s.value = cur; else if (keep && values.some(v => v[0] === keep)) s.value = keep; };
function drawSeries() {
  const runs = seriesRuns(), note = document.getElementById("sNote");
  for (const id of ["sEnd", "sOver", "sLegend"]) document.getElementById(id).innerHTML = "";
  if (!runs.length) { note.textContent = "Tick runs in the table (✓), or pick a scenario or lives above, to set them side by side."; mSel.innerHTML = wSel.innerHTML = ""; return; }
  const agents = [...new Set(runs.flatMap(r => Object.keys(r.trend.end || {})))].sort();
  fill(wSel, [["", "the population"], ...agents.map(a => [a, a])]);
  const who = wSel.value;
  const keys = [...new Set(runs.flatMap(r => Object.keys(who ? (r.trend.end[who] || {}) : r.trend.run || {})))];
  fill(mSel, keys.map(k => [k, k]), keys.find(k => /^reached|^mean test|^money.*total|^probe/.test(k)));
  const m = mSel.value;
  note.textContent = runs.length + " runs" + (runs.length === MAX_SERIES ? " (the latest " + MAX_SERIES + ")" : "") + ", oldest first.";
  const value = (r) => { const v = who ? (r.trend.end[who] || {})[m] : (r.trend.run || {})[m]; return v === undefined ? null : v; };
  const xs = runs.map((_, i) => i), step = Math.max(1, Math.ceil(runs.length / 4));
  lineChart(document.getElementById("sEnd"), { title: m + (who ? " of " + who : "") + ", at the end of each run", x: xs, xMin: -0.3, xMax: runs.length - 0.7,
    ticks: xs.filter(i => i % step === 0).map(i => ({ x: i, label: runs[i].date.slice(5, 16) })), at: (i) => runs[i].id, dots: true,
    series: [{ name: m, values: runs.map(value), color: PALETTE[0] }], width: 460, height: 200 });
  if (who) { document.getElementById("sOver").innerHTML = '<p class="muted">Over each run\\'s time: the population only.</p>'; return; }
  // Each run's curve over its own time: by day when every run has days, else by share of the run.
  const days = runs.every(r => r.trend.windowing === "days"), n = days ? Math.max(...runs.map(r => r.trend.windows.length)) : 20;
  const grid = Array.from({ length: n }, (_, i) => days ? i + 1 : (i + 0.5) / n);
  const curve = (r) => { const s = r.trend.population[m]; if (!s) return grid.map(() => null); const w = r.trend.windows, end = w[w.length - 1].to;
    return grid.map((g, i) => { if (days) return i < s.length ? s[i] : null; const t = g * end; const k = w.findIndex(x => t >= x.from && t < x.to); return k < 0 ? null : s[k]; }); };
  const many = runs.length > 8, latest = runs.length - 1;
  const series = runs.map((r, i) => many && i !== latest ? { name: r.id, values: curve(r), color: MUTED, width: 1, alpha: .6, quiet: true } : { name: r.id, values: curve(r), color: many ? PALETTE[0] : PALETTE[i] });
  lineChart(document.getElementById("sOver"), { title: m + ", over each run's time" + (days ? " (by day)" : " (share of the run)"), x: grid, xMin: days ? 0.5 : 0, xMax: days ? n + 0.5 : 1,
    ticks: days ? grid.map(d => ({ x: d, label: "day " + d })) : [0, .25, .5, .75, 1].map(f => ({ x: f, label: Math.round(f * 100) + "%" })),
    at: (i) => days ? "day " + grid[i] : Math.round(grid[i] * 100) + "% of the run", series, width: 460, height: 200 });
  legend(document.getElementById("sLegend"), many ? [{ name: "earlier runs", color: MUTED }, { name: runs[latest].id, color: PALETTE[0] }] : series.map(s => ({ name: s.name, color: s.color })));
}
body.addEventListener("change", (e) => { const id = e.target.dataset && e.target.dataset.id; if (!id) return; e.target.checked ? picked.add(id) : picked.delete(id); drawSeries(); });
document.getElementById("sClear").onclick = () => { picked.clear(); draw(); };
mSel.onchange = wSel.onchange = drawSeries;
for (const id of ["q", "setting", "scenario", "life", "hideE2e"]) document.getElementById(id).addEventListener("input", draw);
// #series=a,b: each a run id (ticked), a scenario or a lives id (picked in its filter).
for (const item of decodeURIComponent((/series=([^&]*)/.exec(location.hash) || [])[1] || "").split(",").filter(Boolean)) {
  if (ROWS.some(r => r.id === item)) picked.add(item);
  else if (ROWS.some(r => r.scenario === item)) sel.value = item;
  else if (allLives.includes(item)) lifeSel.value = item;
}
draw();
</script></body></html>
`;

/** The page, for the given rows. */
export function runsPage(rows: RunRow[], when = new Date().toISOString().slice(0, 16).replace("T", " ")): string {
  return PAGE.replace("__WHEN__", () => when).replace("__CHART_CSS__", () => CHART_CSS).replace("__CHART_JS__", () => CHART_JS)
    .replace("__DATA__", () => JSON.stringify(rows).replace(/</g, "\\u003c"));
}

/** Writes `index.html` in the runs folder and returns its path. */
export function writeRunsIndex(runsDir: string): string {
  const path = join(runsDir, "index.html");
  writeFileSync(path, runsPage(runRows(runsDir)));
  return path;
}
