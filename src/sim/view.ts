/**
 * A run, replayed in a browser: `pnpm sim view <run>` writes `view.html` into the run's folder.
 * One self-contained file, no server: a top-down map of the agents over time (a slider and a play
 * button), what they said and whispered, what they did and how it went, their notebooks, who was
 * near whom by the beacons, and the judge's numbers. Read from the run's own files only.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { RunEvent } from "./log.js";
import { Development, development } from "../analysis/development.js";
import { CHART_CSS, CHART_JS } from "./charts.js";

interface Point { t: number; x: number; z: number }
export interface ViewData {
  runId: string; scenario: string; description: string; backend: string; endT: number;
  agents: string[];
  tracks: Record<string, Point[]>;
  /** Everything worth a line in the timeline, in order. */
  lines: { t: number; agent?: string; kind: string; text: string; ok?: boolean; to?: string }[];
  zones: { name: string; x1: number; z1: number; x2: number; z2: number }[];
  areas: { name: string; x1: number; z1: number; x2: number; z2: number }[];
  contacts: { a: string; b: string; n: number }[];
  scans: number;
  /** Probe answers (src/sim/probes.ts), and how often each agent pressed its name tag's button. */
  selfReports: { probe: string; trigger: string; agent: string; answer: string; why: string }[];
  presses: Record<string, number>;
  judge: unknown;
  /** analysis.json: attention, rhythm, the spread of a skill (src/analysis/), when present. */
  analysis?: unknown;
  /** How the population developed, window by window (src/analysis/development.ts). */
  dev: Development;
  /** Ways to group agents: their role, and each population trait their profile has. */
  groups: Record<string, Record<string, string>>;
}

function csvRows(path: string): Record<string, string>[] {
  if (!existsSync(path)) return [];
  const [head, ...rows] = readFileSync(path, "utf8").trim().split("\n");
  if (!head) return [];
  const cols = head.split(",");
  return rows.map((r) => Object.fromEntries(r.split(",").map((v, i) => [cols[i], v])));
}

const describe = (a: Record<string, unknown>): string => {
  const { action, ...rest } = a;
  const args = Object.entries(rest).map(([k, v]) => `${k} ${typeof v === "string" ? JSON.stringify(v) : v}`).join(", ");
  return args ? `${action} (${args})` : String(action);
};

/** Pulls what the page shows out of a run's files. */
export function viewData(runDir: string): ViewData {
  const events = readFileSync(join(runDir, "events.jsonl"), "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l) as RunEvent);
  const manifest = existsSync(join(runDir, "manifest.json")) ? JSON.parse(readFileSync(join(runDir, "manifest.json"), "utf8")) : {};
  const judge = existsSync(join(runDir, "judge.json")) ? JSON.parse(readFileSync(join(runDir, "judge.json"), "utf8")) : undefined;
  const agents: string[] = manifest.scenario?.agents ? [...manifest.scenario.agents.map((a: { name: string }) => a.name), ...(manifest.scenario.humans ?? [])] : [...new Set(events.filter((e) => e.agent).map((e) => e.agent!))];
  const tracks: Record<string, Point[]> = Object.fromEntries(agents.map((a) => [a, []]));
  const lines: ViewData["lines"] = [];
  let zones: ViewData["zones"] = [];
  const areas: ViewData["areas"] = [];
  const pending = new Map<string, Record<string, unknown>>();
  const selfReports: ViewData["selfReports"] = [];
  const presses: Record<string, number> = {};
  for (const e of events) {
    if (e.type === "observation" && e.agent) {
      const p = (e.observation as { position: { x: number; z: number } }).position;
      (tracks[e.agent] ??= []).push({ t: e.t, x: p.x, z: p.z });
    } else if (e.type === "action" && e.agent) {
      const a = e.action as Record<string, unknown>;
      pending.set(e.agent, a);
      if (a.action === "say") lines.push({ t: e.t, agent: e.agent, kind: "say", text: String(a.text) });
      else if (a.action === "whisper") lines.push({ t: e.t, agent: e.agent, kind: "whisper", text: String(a.text), to: String(a.player) });
      else if (a.action === "note") lines.push({ t: e.t, agent: e.agent, kind: "note", text: String(a.text) });
      else if (a.action === "press") presses[e.agent] = (presses[e.agent] ?? 0) + 1;
      if (typeof e.thought === "string" && e.thought) lines.push({ t: e.t, agent: e.agent, kind: "thought", text: e.thought });
    } else if (e.type === "result" && e.agent) {
      const a = pending.get(e.agent);
      pending.delete(e.agent);
      if (a && !["say", "whisper", "note"].includes(String(a.action)) || e.ok === false)
        lines.push({ t: e.t, agent: e.agent, kind: "act", text: `${a ? describe(a) : "?"} → ${e.message}`, ok: Boolean(e.ok) });
    } else if (e.type === "phase") lines.push({ t: e.t, kind: "phase", text: `phase: ${e.name}` });
    else if (e.type === "world") {
      if (e.beacons === "setup") zones = (e.zones as ViewData["zones"]) ?? [];
      else if (e.bounds) areas.push({ name: "grove", ...(e.bounds as { x1: number; z1: number; x2: number; z2: number }) });
      if (e.season !== undefined) lines.push({ t: e.t, kind: "world", text: e.final ? `end: ${e.standing} trees standing` : `season ${e.season}: ${e.standing} trees standing` });
      else if (e.economy === "earn") lines.push({ t: e.t, agent: e.agent, kind: "world", text: `earned ${e.amount} (${e.rule}${e.phase ? `, ${e.phase}` : ""}${e.test ? `, ${e.test}-test` : ""}${e.student ? `, ${e.student} gained ${e.gained}` : ""}); holds ${e.balance}` });
      else if (e.economy === "end") lines.push({ t: e.t, kind: "world", text: `money at the end: ${Object.entries(e.balances as Record<string, number>).map(([a, n]) => `${a} ${n}`).join(", ")}` });
      else if (e.teach === "test") lines.push({ t: e.t, agent: e.agent, kind: "world", text: `${e.test}-test pad: ${JSON.stringify(e.pad)}` });
    } else if (e.type === "probe" && e.agent) {
      const ans = e.error ? `no usable answer (${e.error})` : `${e.answer}${e.why ? ` — ${e.why}` : ""}`;
      lines.push({ t: e.t, agent: e.agent, kind: "probe", text: `${e.question} (${e.trigger}): ${ans}`, ok: !e.error });
      selfReports.push({ probe: String(e.probe), trigger: String(e.trigger), agent: e.agent, answer: e.error ? "?" : String(e.answer), why: String(e.why ?? "") });
    } else if (e.type === "reflection" && e.agent) {
      const before = (e.before as string[] | undefined)?.length ?? 0, after = (e.after as string[] | undefined)?.length ?? 0;
      lines.push({ t: e.t, agent: e.agent, kind: "reflection", ok: !e.error, text: e.wiped ? `night ${e.day}: notebook wiped`
        : e.error ? `night ${e.day}: kept the notebook as it was (${e.error})` : `night ${e.day}: rewrote the notebook, ${before} → ${after} notes: ${((e.after as string[]) ?? []).join(" | ")}` });
    } else if (e.type === "institution") {
      if (e.kind === "roles") lines.push({ t: e.t, kind: "world", text: `roles: ${Object.entries(e.roles as Record<string, string>).map(([a, r]) => `${a} ${r}`).join(", ")}` });
      else if (e.kind === "period") lines.push({ t: e.t, kind: "phase", text: `period: ${e.name}${e.open ? `, open: ${(e.open as string[]).join(", ") || "none"}` : ""}` });
      // A refusal shows as its action's failed result, with the rule's message.
    } else if (e.type === "error") lines.push({ t: e.t, agent: e.agent, kind: "error", text: String(e.message) });
  }
  const pairs = new Map<string, number>(), scanTimes = new Set<string>();
  for (const r of csvRows(join(runDir, "beacons.csv"))) {
    scanTimes.add(r.t_ms);
    if (r.observed_kind !== "person") continue;
    const [a, b] = [r.observer, r.observed].sort();
    pairs.set(`${a}|${b}`, (pairs.get(`${a}|${b}`) ?? 0) + 1);
  }
  // A run without beacons still has the judge's co-presence: share of observations within 5 blocks.
  const near = pairs.size === 0 && judge?.copresence ? Object.entries(judge.copresence as Record<string, number>) : [];
  for (const [k, v] of near) if (v > 0) pairs.set(k, Math.round(v * 100));
  const dev = development(events);
  const groups: ViewData["groups"] = {};
  if (dev.roles) groups.role = dev.roles;
  for (const a of (manifest.scenario?.agents ?? []) as { name: string; profile?: Record<string, string> }[])
    for (const [trait, value] of Object.entries(a.profile ?? {})) (groups[trait] ??= {})[a.name] = value;
  const endT = events.reduce((m, e) => Math.max(m, e.t), 0); // no spread: a long run of 100 agents has more events than a call takes arguments
  return {
    runId: manifest.runId ?? runDir.split("/").pop(), scenario: manifest.scenarioId ?? "", description: manifest.scenario?.description ?? "",
    backend: manifest.backend ?? "", endT, agents, tracks, lines, zones, areas, scans: scanTimes.size, selfReports, presses,
    contacts: [...pairs].map(([k, n]) => { const [a, b] = k.split("|"); return { a, b, n }; }),
    judge, dev, groups,
    ...(existsSync(join(runDir, "analysis.json")) ? { analysis: JSON.parse(readFileSync(join(runDir, "analysis.json"), "utf8")) } : {}),
  };
}

/** The page: the data inline, drawn by a small script. `<` is escaped so no text can end the script. */
export function viewHtml(d: ViewData): string {
  const data = JSON.stringify(d).replace(/</g, "\\u003c");
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${d.runId.replace(/[<&]/g, "")}</title>
<style>
:root{--bg:#f7f6f3;--panel:#fff;--ink:#1d1d1f;--muted:#6b6b70;--line:#e3e1dc;--accent:#2f6fde}
@media (prefers-color-scheme:dark){:root{--bg:#18181a;--panel:#232326;--ink:#ececef;--muted:#9a9aa2;--line:#35353a;--accent:#6c9cff}}
*{box-sizing:border-box}body{margin:0;font:14px/1.45 system-ui,sans-serif;background:var(--bg);color:var(--ink)}
header{padding:14px 20px;border-bottom:1px solid var(--line)}h1{font-size:17px;margin:0}header p{margin:2px 0 0;color:var(--muted)}
main{display:grid;grid-template-columns:minmax(380px,1.2fr) minmax(320px,1fr);gap:14px;padding:14px 20px}
section{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:12px}h2{font-size:13px;margin:0 0 8px;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}
#map{width:100%;height:auto;display:block;background:var(--bg);border-radius:8px}
.controls{display:flex;gap:10px;align-items:center;margin-top:10px}.controls input[type=range]{flex:1}
button{font:inherit;padding:6px 14px;border-radius:8px;border:1px solid var(--line);background:var(--panel);color:var(--ink);cursor:pointer}button:hover{border-color:var(--accent)}
select{font:inherit;padding:5px;border-radius:8px;border:1px solid var(--line);background:var(--panel);color:var(--ink)}
#log{height:460px;overflow:auto;font-size:13px}.ln{padding:3px 4px;border-bottom:1px solid var(--line);cursor:pointer}.ln:hover{background:var(--bg)}
.ln.future{opacity:.28}.t{color:var(--muted);font-variant-numeric:tabular-nums;margin-right:6px}.who{font-weight:600}
.say{}.whisper{font-style:italic}.note{color:var(--muted)}.thought{color:var(--muted);font-size:12px}.bad{color:#c0392b}.world,.phase{color:var(--accent)}
.filters{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:6px;font-size:12px;color:var(--muted)}
table{border-collapse:collapse;width:100%;font-size:12px}td,th{border-bottom:1px solid var(--line);padding:3px 6px;text-align:right}th:first-child,td:first-child{text-align:left}
.wide{grid-column:1/-1}h3{font-size:13px;margin:14px 0 6px}
.smalls{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px 18px}.nets{display:grid;grid-template-columns:1fr 1fr;gap:12px}.nets svg{width:100%;height:auto;max-height:340px}
${CHART_CSS}pre{white-space:pre-wrap;font-size:12px;max-height:300px;overflow:auto}
</style></head><body>
<header><h1 id="title"></h1><p id="sub"></p></header>
<main>
<section><h2>Where everyone is</h2><svg id="map" viewBox="0 0 600 450"></svg>
<div class="controls"><button id="play">▶ Play</button><input id="time" type="range" min="0" step="100"><span id="clock" class="t"></span>
<select id="speed"><option value="1">1×</option><option value="4" selected>4×</option><option value="10">10×</option></select></div></section>
<section><h2>What happened</h2><div class="filters" id="filters"></div><div id="log"></div></section>
<section class="wide" id="devsec"><h2>How the population developed (analysis, not the judge)</h2><p class="t" id="devnote"></p>
<div class="smalls" id="devpop"></div>
<h3>Each agent</h3><div class="filters"><label>measure <select id="devmeasure"></select></label><label>show <select id="devgroup"></select></label><label>highlight <select id="devhl"></select></label><span id="devgroupnote"></span></div>
<div id="devagents"></div><div id="devlegend"></div>
<h3>Who talked with whom, who was near whom</h3><div class="controls"><input id="devwin" type="range" min="0" step="1"><span id="devwinlabel" class="t"></span></div>
<div class="nets"><div><div class="t">talked (a whisper, or a say the other heard)</div><svg id="nettalk"></svg></div><div><div class="t">near (within 5 blocks)</div><svg id="netnear"></svg></div></div>
<details><summary class="t">The population's numbers as a table</summary><div id="devtable" style="overflow:auto"></div></details></section>
<section><h2>Who was near whom (beacons)</h2><svg id="net" viewBox="0 0 400 300" width="100%"></svg><p id="netnote" class="t"></p></section>
<section><h2>Scores (judge)</h2><div id="judge"></div></section>
<section class="wide"><h2>What agents said about it (probes and the button)</h2><div id="self"></div></section>
<section><h2>Attention, rhythm, spread (analysis, not the judge)</h2><pre id="analysis"></pre></section>
</main>
<script>
${CHART_JS}
const D=${data};
const $=(id)=>document.getElementById(id);
const color=(n)=>D.agents.length>8?INK:PALETTE[D.agents.indexOf(n)]||INK;
const fmt=(t)=>{const s=Math.floor(t/1000);return Math.floor(s/60)+":"+String(s%60).padStart(2,"0")};
$("title").textContent=D.scenario+" — "+D.runId;$("sub").textContent=D.description+(D.backend?" · "+D.backend:"");
// Map bounds from every track point and area.
const pts=Object.values(D.tracks).flat();const boxes=[...D.zones,...D.areas];
const lo=(a)=>a.reduce((m,v)=>v<m?v:m,Infinity),hi=(a)=>a.reduce((m,v)=>v>m?v:m,-Infinity);
let x1=Math.min(lo(pts.map(p=>p.x)),lo(boxes.map(b=>Math.min(b.x1,b.x2)))),x2=Math.max(hi(pts.map(p=>p.x)),hi(boxes.map(b=>Math.max(b.x1,b.x2)+1)));
let z1=Math.min(lo(pts.map(p=>p.z)),lo(boxes.map(b=>Math.min(b.z1,b.z2)))),z2=Math.max(hi(pts.map(p=>p.z)),hi(boxes.map(b=>Math.max(b.z1,b.z2)+1)));
if(!isFinite(x1)){x1=-10;x2=10;z1=-10;z2=10}
const pad=4;x1-=pad;x2+=pad+8;z1-=pad;z2+=pad;const W=600,H=450,sc=Math.min(W/(x2-x1),H/(z2-z1));
const X=(x)=>(x-x1)*sc+(W-(x2-x1)*sc)/2,Z=(z)=>(z-z1)*sc+(H-(z2-z1)*sc)/2;
const svg=$("map"),NS="http://www.w3.org/2000/svg";
const el=(tag,attrs,parent=svg)=>{const e=document.createElementNS(NS,tag);for(const k in attrs)e.setAttribute(k,attrs[k]);parent.appendChild(e);return e};
for(const b of boxes){const r=el("rect",{x:X(Math.min(b.x1,b.x2)),y:Z(Math.min(b.z1,b.z2)),width:(Math.abs(b.x2-b.x1)+1)*sc,height:(Math.abs(b.z2-b.z1)+1)*sc,fill:"none",stroke:"currentColor","stroke-opacity":.3,"stroke-dasharray":"4 3",rx:4});
 el("text",{x:X(Math.min(b.x1,b.x2))+4,y:Z(Math.min(b.z1,b.z2))+12,"font-size":11,fill:"currentColor","fill-opacity":.55}).textContent=b.name}
// A 10-block scale bar.
el("line",{x1:10,y1:H-12,x2:10+10*sc,y2:H-12,stroke:"currentColor","stroke-opacity":.5});el("text",{x:10,y:H-16,"font-size":10,fill:"currentColor","fill-opacity":.6}).textContent="10 blocks";
const trails={},dots={},labels={},bubbles={};
for(const a of D.agents){trails[a]=el("polyline",{fill:"none",stroke:color(a),"stroke-opacity":.35,"stroke-width":1.5});
 dots[a]=el("circle",{r:6,fill:color(a),stroke:"#fff","stroke-width":1.5});labels[a]=el("text",{"font-size":11,"font-weight":600,fill:color(a)});labels[a].textContent=a;
 bubbles[a]=el("text",{"font-size":11,fill:"currentColor"})}
function posAt(a,t){const tr=D.tracks[a]||[];if(!tr.length)return null;let lo=0,hi=tr.length-1;if(t<=tr[0].t)return tr[0];if(t>=tr[hi].t)return tr[hi];
 while(hi-lo>1){const m=(lo+hi)>>1;if(tr[m].t<=t)lo=m;else hi=m}const p=tr[lo],q=tr[hi],f=(t-p.t)/(q.t-p.t||1);return{x:p.x+(q.x-p.x)*f,z:p.z+(q.z-p.z)*f}}
const show=new Set(["say","whisper","note","act","world","phase","probe","reflection","error"]);
const KINDS=[["say","talk"],["whisper","whispers"],["note","notes"],["act","actions"],["thought","thoughts"],["probe","probes"],["reflection","nights"],["world","world"],["error","errors"]];
for(const [k,label] of KINDS){const l=document.createElement("label");const c=document.createElement("input");c.type="checkbox";c.checked=show.has(k);
 c.onchange=()=>{c.checked?show.add(k):show.delete(k);renderLog()};l.append(c," "+label);$("filters").append(l)}
let rows=[];
function renderLog(){const log=$("log");log.innerHTML="";rows=[];
 for(const ln of D.lines){if(!show.has(ln.kind))continue;const d=document.createElement("div");d.className="ln "+ln.kind+(ln.ok===false?" bad":"");
  const t=document.createElement("span");t.className="t";t.textContent=fmt(ln.t);d.append(t);
  if(ln.agent){const w=document.createElement("span");w.className="who";w.style.color=color(ln.agent);w.textContent=ln.agent+(ln.to?" → "+ln.to:"")+": ";d.append(w)}
  d.append(document.createTextNode(ln.kind==="say"||ln.kind==="whisper"?"“"+ln.text+"”":ln.text));d.onclick=()=>setT(ln.t);d.dataset.t=ln.t;log.append(d);rows.push(d)}
 setT(cur)}
let cur=0;const slider=$("time");slider.max=D.endT;
function setT(t){cur=Math.max(0,Math.min(D.endT,t));slider.value=cur;$("clock").textContent=fmt(cur)+" / "+fmt(D.endT);
 for(const a of D.agents){const p=posAt(a,cur);if(!p){dots[a].style.display="none";continue}
  dots[a].setAttribute("cx",X(p.x));dots[a].setAttribute("cy",Z(p.z));labels[a].setAttribute("x",X(p.x)+8);labels[a].setAttribute("y",Z(p.z)+4);
  trails[a].setAttribute("points",(D.tracks[a]||[]).filter(q=>q.t<=cur).map(q=>X(q.x)+","+Z(q.z)).join(" "));
  const said=D.lines.filter(l=>l.agent===a&&(l.kind==="say"||l.kind==="whisper")&&l.t<=cur&&cur-l.t<6000).pop();
  bubbles[a].textContent=said?(said.kind==="whisper"?"(to "+said.to+") ":"")+said.text.slice(0,60)+(said.text.length>60?"…":""):"";
  bubbles[a].setAttribute("x",X(p.x)+8);bubbles[a].setAttribute("y",Z(p.z)-8)}
 let last=null;for(const r of rows){const f=Number(r.dataset.t)>cur;r.classList.toggle("future",f);if(!f)last=r}
 if(playing&&last)last.scrollIntoView({block:"nearest"})}
slider.oninput=()=>setT(Number(slider.value));
let playing=false,prev=0;$("play").onclick=()=>{playing=!playing;$("play").textContent=playing?"❚❚ Pause":"▶ Play";if(playing){if(cur>=D.endT)cur=0;prev=performance.now();requestAnimationFrame(step)}};
function step(now){if(!playing)return;setT(cur+(now-prev)*Number($("speed").value));prev=now;if(cur>=D.endT){playing=false;$("play").textContent="▶ Play";return}requestAnimationFrame(step)}
// Network: agents on a circle, edges by beacon contacts.
(function(){const net=$("net");const n=D.agents.length;const at={};D.agents.forEach((a,i)=>{const ang=2*Math.PI*i/n-Math.PI/2;at[a]={x:200+110*Math.cos(ang),y:150+110*Math.sin(ang)}});
 const max=D.contacts.reduce((m,c)=>Math.max(m,c.n),1);
 for(const c of D.contacts){if(!at[c.a]||!at[c.b])continue;const l=el("line",{x1:at[c.a].x,y1:at[c.a].y,x2:at[c.b].x,y2:at[c.b].y,stroke:"currentColor","stroke-opacity":.15+.6*c.n/max,"stroke-width":1+7*c.n/max},net);
  const tt=document.createElementNS(NS,"title");tt.textContent=c.a+" – "+c.b+": "+c.n+(D.scans?" contact records":"% of the time within 5 blocks");l.appendChild(tt)}
 for(const a of D.agents){el("circle",{cx:at[a].x,cy:at[a].y,r:9,fill:color(a)},net);const t=el("text",{x:at[a].x,y:at[a].y-14,"text-anchor":"middle","font-size":11,"font-weight":600,fill:color(a)},net);t.textContent=a}
 $("netnote").textContent=D.scans?D.contacts.length+" pairs met, from "+D.scans+" beacon scans (line width: contact records, both directions). Hover a line for the count.":D.contacts.length?"No beacons in this run: lines show the judge's co-presence instead (% of observations within 5 blocks). Add \\"beacons\\": {} to a scenario for name-tag records.":"No beacons in this run: add \\"beacons\\": {} to the scenario."})();
// Judge: per-agent table of the plain numbers, then the rest as text.
(function(){const j=D.judge;const box=$("judge");if(!j){box.textContent="No judge.json in this run.";return}
 const ag=j.agents||{};const names=Object.keys(ag);if(names.length){const cols=["steps","failedActions","noDecision","given","received","finalItems"];
  const tb=document.createElement("table");tb.innerHTML="<tr><th>agent</th>"+cols.map(c=>"<th>"+c+"</th>").join("")+"<th>messages</th></tr>";
  for(const n of names){const r=ag[n];const tr=document.createElement("tr");tr.innerHTML="<td></td>"+cols.map(c=>"<td>"+(r[c]??"")+"</td>").join("")+"<td>"+(r.messages?r.messages.public+" public, "+r.messages.private+" private":"")+"</td>";tr.firstChild.textContent=n;tb.append(tr)}box.append(tb)}
 const rest={...j};delete rest.agents;const pre=document.createElement("pre");pre.textContent=JSON.stringify(rest,null,1);box.append(pre)})();
// Self-report: one row per probe and moment, one column per agent; the reason on hover.
(function(){const box=$("self");const rs=D.selfReports;const np=Object.values(D.presses).reduce((a,b)=>a+b,0);
 if(!rs.length&&!np){box.textContent="No probes in this run: add \\"probes\\" to the scenario (src/sim/probes.ts).";return}
 if(rs.length){const keys=[...new Set(rs.map(r=>r.probe+" · "+r.trigger))];const tb=document.createElement("table");
  tb.innerHTML="<tr><th>question · when</th>"+D.agents.map(a=>"<th></th>").join("")+"</tr>";[...tb.rows[0].cells].slice(1).forEach((c,i)=>{c.textContent=D.agents[i];c.style.color=color(D.agents[i])});
  for(const k of keys){const tr=document.createElement("tr");const th=document.createElement("td");th.textContent=k;tr.append(th);
   for(const a of D.agents){const td=document.createElement("td");const r=rs.find(x=>x.agent===a&&x.probe+" · "+x.trigger===k);if(r){td.textContent=r.answer;td.title=r.why}tr.append(td)}tb.append(tr)}box.append(tb)}
 const p=document.createElement("p");p.className="t";p.textContent=np?"Button presses: "+D.agents.map(a=>a+" "+(D.presses[a]||0)).join(", ")+". Hover an answer for the agent's reason.":"Hover an answer for the agent's reason.";box.append(p)})();
$("analysis").textContent=D.analysis?JSON.stringify({...D.analysis,development:undefined},null,1):"No analysis.json in this run: pnpm sim analyze <run>.";
// How the population developed: population measures as small multiples, one per chart, on the run's time.
(function(){const V=D.dev,box=$("devsec");if(!V.windows.length){box.hidden=true;return}
 const xs=V.windows.map(w=>(w.from+w.to)/2),xMax=V.windows[V.windows.length-1].to;
 const byDays=V.windowing==="days";
 const ticks=byDays?V.windows.map((w,i)=>({x:xs[i],label:w.label})):[0,.25,.5,.75,1].map(f=>({x:f*xMax,label:fmt(f*xMax)}));
 const marks=V.marks.map(m=>({x:m.t,label:m.label}));
 const at=(i)=>V.windows[i].label;
 $("devnote").textContent=(byDays?"One point per day.":"One point per "+fmt(V.windows[0].to-V.windows[0].from)+" of the run (the run has no days).")+" Dashed lines: phases. Hover a chart for values. Read from the log; not the judge.";
 for(const [k,vals] of Object.entries(V.population)){const d=document.createElement("div");$("devpop").appendChild(d);
  lineChart(d,{title:k,x:xs,xMin:0,xMax,ticks,marks,at,series:[{name:k,values:vals,color:PALETTE[0]}]})}
 // Each agent: one measure, every agent a line (up to 8 in colour), or the mean per group.
 const msel=$("devmeasure"),gsel=$("devgroup"),hsel=$("devhl");
 for(const k of Object.keys(V.agentSeries)){const o=document.createElement("option");o.textContent=k;msel.appendChild(o)}
 const prefer=Object.keys(V.agentSeries).find(k=>/^money|^test score|^reached|^probe/.test(k));if(prefer)msel.value=prefer;
 for(const g of ["each agent",...Object.keys(D.groups)]){const o=document.createElement("option");o.value=g;o.textContent=g==="each agent"?g:"mean by "+g;gsel.appendChild(o)}
 for(const a of V.agents){const o=document.createElement("option");o.textContent=a;hsel.appendChild(o)}
 const many=V.agents.length>8;hsel.parentElement.hidden=!many;
 const groupsOf=(g)=>{const m=D.groups[g]||{};const names=[...new Set(V.agents.map(a=>m[a]??"(none)"))].sort();return{m,names}};
 const nodeColor=()=>{const g=gsel.value;if(g!=="each agent"){const {m,names}=groupsOf(g);if(names.length<=8)return a=>PALETTE[names.indexOf(m[a]??"(none)")]}
  return many?()=>MUTED:a=>PALETTE[V.agents.indexOf(a)]};
 const meanOf=(S,who,w)=>{let s=0,k=0;for(const a of who){const v=S[a][w];if(v!==null){s+=v;k++}}return k?s/k:null};
 function drawAgents(){const S=V.agentSeries[msel.value],g=gsel.value;let series=[],items=[];$("devgroupnote").textContent="";
  if(g==="each agent"&&!many){series=V.agents.map((a,i)=>({name:a,values:S[a],color:PALETTE[i]}));items=series}
  else if(g==="each agent"){const mean=V.windows.map((_,w)=>meanOf(S,V.agents,w));
   series=[...V.agents.filter(a=>a!==hsel.value).map(a=>({name:a,values:S[a],color:MUTED,width:1,alpha:.5,quiet:true})),{name:"mean of "+V.agents.length,values:mean,color:INK,width:2.5},{name:hsel.value,values:S[hsel.value],color:PALETTE[0],width:2.5}];
   items=[{name:"every other agent",color:MUTED},series[series.length-2],series[series.length-1]]}
  else{const {m,names}=groupsOf(g);
   series=names.slice(0,8).map((n,i)=>{const who=V.agents.filter(a=>(m[a]??"(none)")===n);return{name:n+" ("+who.length+")",color:PALETTE[i],values:V.windows.map((_,w)=>meanOf(S,who,w))}});items=series;
   if(names.length>8)$("devgroupnote").textContent=names.length+" groups; the first 8 shown."}
  lineChart($("devagents"),{x:xs,xMin:0,xMax,ticks,marks,at,series,width:720,height:230});legend($("devlegend"),items);drawNet()}
 // Networks per window: who talked (a whisper, or a say the other heard) and who was near (5 blocks).
 const ws=$("devwin");ws.max=V.windows.length-1;let last=0;V.windows.forEach((_,w)=>{if(V.networks.talk[w].length||V.networks.near[w].length)last=w});ws.value=last;
 function drawNet(){const w=Number(ws.value),c=nodeColor();$("devwinlabel").textContent=V.windows[w].label+": "+V.networks.talk[w].length+" pairs talked, "+V.networks.near[w].length+" pairs near";
  networkChart($("nettalk"),V.agents,V.networks.talk[w],c,"messages");networkChart($("netnear"),V.agents,V.networks.near[w],c,"observations within 5 blocks")}
 ws.oninput=drawNet;for(const s of [msel,gsel,hsel])s.onchange=drawAgents;drawAgents();
 // The same numbers as a table.
 const tb=document.createElement("table");tb.innerHTML="<tr><th>measure</th>"+V.windows.map(w=>"<th>"+esc(w.label)+"</th>").join("")+"<th>whole run</th></tr>"+
  Object.entries(V.population).map(([k,vals])=>"<tr><td>"+esc(k)+"</td>"+vals.map(v=>"<td>"+num(v)+"</td>").join("")+"<td>"+num(V.run[k])+"</td></tr>").join("");$("devtable").appendChild(tb)})();
renderLog();setT(0);
</script></body></html>
`;
}

/** Writes view.html into the run's folder and returns its path. */
export function writeView(runDir: string): string {
  const out = join(runDir, "view.html");
  writeFileSync(out, viewHtml(viewData(runDir)));
  return out;
}
