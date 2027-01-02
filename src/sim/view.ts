/**
 * A run, replayed in a browser: `pnpm sim view <run>` writes `view.html` into the run's folder.
 * One self-contained file, no server: a top-down map of the agents over time (a slider and a play
 * button), what they said and whispered, what they did and how it went, their notebooks, what each
 * keeps (its life, insights and skills), who was near whom by the beacons, and the judge's numbers.
 * Read from the run's own files only.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { RunEvent } from "./log.js";
import { Development, development } from "../analysis/development.js";
import { CHART_CSS, CHART_JS } from "./charts.js";
import type { Skill, SkillGrade } from "../agent/skills.js";

interface Point { t: number; x: number; z: number }
interface Box { x1: number; z1: number; x2: number; z2: number }
/** A stretch of the run and the part of the world the map frames for it. */
export interface Camera extends Box { from: number; to: number }
/** A skill as the run left it. saved: the world accepted every action; kept: the test backed it up;
 *  waiting: saved in a graded task, no verdict yet; refused: the test did not back it up. */
export interface SkillView {
  name: string; description: string; steps: string[]; status: "saved" | "kept" | "waiting" | "refused";
  why?: string; grade?: SkillGrade; uses: number; successes: number;
  /** When it was saved in this run; absent for a skill the agent's life brought from an earlier run. */
  t?: number;
}
/** What an agent keeps (docs/memory.md): its life, its skills, the insights its memory stream stored. */
export interface MindView {
  life?: { life: string; age: number; startSha: string | null; saved?: boolean; end?: string; why?: string;
    brings?: { notes: number; memories: number; insights: number } };
  skills: SkillView[];
  insights: { t: number; text: string }[];
  /** Reflections in this run, and how many had no usable reply. */
  reflections: number; failedReflections: number;
}
export interface ViewData {
  runId: string; scenario: string; description: string; backend: string; endT: number;
  agents: string[];
  tracks: Record<string, Point[]>;
  /** Where the map looks, stretch by stretch: the area the agents occupied then (see cameras()). */
  cameras: Camera[];
  /** Everything worth a line in the timeline, in order. */
  lines: { t: number; agent?: string; kind: string; text: string; ok?: boolean; to?: string }[];
  zones: { name: string; x1: number; z1: number; x2: number; z2: number }[];
  areas: { name: string; x1: number; z1: number; x2: number; z2: number }[];
  contacts: { a: string; b: string; n: number }[];
  scans: number;
  /** Probe answers (src/sim/probes.ts), and how often each agent pressed its name tag's button. */
  selfReports: { probe: string; trigger: string; agent: string; answer: string; why: string }[];
  presses: Record<string, number>;
  /** Steps whose model call was refused or failed, per agent, from the log: an agent silenced by them shows. */
  modelErrors: Record<string, number>;
  judge: unknown;
  /** analysis.json: attention, rhythm, the spread of a skill (src/analysis/), when present. */
  analysis?: unknown;
  /** How the population developed, window by window (src/analysis/development.ts). */
  dev: Development;
  /** Ways to group agents: their role, and each population trait their profile has. */
  groups: Record<string, Record<string, string>>;
  /** The run's lives (docs/memory.md), and what each agent keeps; only agents that keep something. */
  lives?: { id: string; start: string; saves: boolean };
  minds: Record<string, MindView>;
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

/** Where an agent was at t: its last observed position, or its first before it was seen. */
function at(tr: Point[], t: number): Point {
  let lo = 0, hi = tr.length - 1;
  if (t < tr[0].t) return tr[0];
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (tr[m].t <= t) lo = m; else hi = m - 1; }
  return tr[lo];
}

const SLICES = 200, MIN_SPAN = 16;
const spanned = (b: Box): Box => {
  const grow = (lo: number, hi: number): [number, number] => { const s = hi - lo, pad = Math.max(4, 0.08 * s), half = Math.max(s + 2 * pad, MIN_SPAN) / 2, mid = (lo + hi) / 2; return [mid - half, mid + half]; };
  const [x1, x2] = grow(b.x1, b.x2), [z1, z2] = grow(b.z1, b.z2);
  return { x1, z1, x2, z2 };
};
const area = (b: Box) => { const p = spanned(b); return (p.x2 - p.x1) * (p.z2 - p.z1); };
const union = (a: Box, b: Box): Box => ({ x1: Math.min(a.x1, b.x1), z1: Math.min(a.z1, b.z1), x2: Math.max(a.x2, b.x2), z2: Math.max(a.z2, b.z2) });
const meets = (a: Box, b: Box) => a.x1 <= b.x2 && b.x1 <= a.x2 && a.z1 <= b.z2 && b.z1 <= a.z2;

/**
 * The map's frames: the run cut into 200 slices, each framed on where its agents stood (the outer
 * 5% on each side left out, so a few wanderers do not shrink everyone else to a dot; they show on
 * the frame's edge), consecutive slices merged while the merged frame stays under 2.5 times either
 * one's area. A village and a far line of test pads become two frames, not one empty map.
 * Zones and areas that touch a frame widen it to show them whole; every frame gets padding.
 */
export function cameras(tracks: Record<string, Point[]>, endT: number, zones: Box[] = []): Camera[] {
  const seen = Object.values(tracks).filter((tr) => tr.length);
  if (!seen.length) return [{ from: 0, to: endT, x1: -10, z1: -10, x2: 10, z2: 10 }];
  const n = endT > 0 ? SLICES : 1, w = endT / n || 1;
  const drop = Math.floor(seen.length * 0.05);
  const cams: Camera[] = [];
  for (let i = 0; i < n; i++) {
    const ps = seen.map((tr) => at(tr, (i + 0.5) * w));
    const xs = ps.map((p) => p.x).sort((a, b) => a - b), zs = ps.map((p) => p.z).sort((a, b) => a - b);
    const b = { x1: xs[drop], x2: xs[xs.length - 1 - drop], z1: zs[drop], z2: zs[zs.length - 1 - drop] };
    const last = cams[cams.length - 1];
    if (last) { const u = union(last, b); if (area(u) <= 2.5 * Math.max(area(last), area(b))) { Object.assign(last, u, { to: (i + 1) * w }); continue; } }
    cams.push({ from: i * w, to: (i + 1) * w, ...b });
  }
  const norm = zones.map((z) => ({ x1: Math.min(z.x1, z.x2), z1: Math.min(z.z1, z.z2), x2: Math.max(z.x1, z.x2) + 1, z2: Math.max(z.z1, z.z2) + 1 }));
  return cams.map((c) => {
    const b = norm.filter((z) => meets(z, c)).reduce<Box>(union, c);
    return { from: c.from, to: c.to, ...spanned(b) };
  });
}

const stepsOf = (steps: unknown): string[] => ((steps ?? []) as Record<string, unknown>[]).map(describe);
const skillView = (k: Skill, t?: number): SkillView => ({
  name: k.name, description: k.description, steps: stepsOf(k.steps), status: k.grade ? "kept" : "saved",
  ...(k.grade ? { grade: k.grade } : {}), uses: k.uses, successes: k.successes, ...(t === undefined ? {} : { t }),
});
const count = (n = 0, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const gradeText = (g: SkillGrade) => `slots ${g.slots.join(", ")}; the ${g.test} pad ${g.padRight}/${g.padSlots}`;

/** Reads the memory events (lives, reflections, skills) one by one, as timeline lines and what each agent keeps. */
function mindsReader(manifest: { lives?: { agents?: Record<string, { life: string; age: number; startSha: string | null }> } }, lines: ViewData["lines"]) {
  const out: Record<string, MindView> = {};
  const of = (a: string) => (out[a] ??= { skills: [], insights: [], reflections: 0, failedReflections: 0 });
  for (const [a, l] of Object.entries(manifest.lives?.agents ?? {})) of(a).life = { life: l.life, age: l.age, startSha: l.startSha };
  const put = (m: MindView, k: SkillView) => { const i = m.skills.findIndex((x) => x.name === k.name); if (i >= 0) m.skills[i] = k; else m.skills.push(k); };
  const read = (e: RunEvent): void => {
    if (!e.agent) return;
    const say = (text: string, ok = true): void => { lines.push({ t: e.t, agent: e.agent, kind: e.type, text, ok }); };
    if (e.type === "life") {
      const m = of(e.agent), life = String(e.life);
      m.life ??= { life, age: Number(e.age ?? 0), startSha: (e.startSha as string | null) ?? null };
      if (e.kind === "start") {
        const b = e.brings as { notes: number; memories: number; insights: number; skills: Skill[] } | undefined;
        if (b) { m.life.brings = { notes: b.notes, memories: b.memories, insights: b.insights }; for (const k of b.skills) put(m, skillView(k)); }
        say(e.startSha ? `${life}, run ${Number(e.age) + 1}: brings ${count(b?.skills.length, "skill")}, ${count(b?.memories, "memory", "memories")} (${count(b?.insights, "insight")}), ${count(b?.notes, "note")}`
          : `${life}: starts empty, as at birth`);
      } else {
        Object.assign(m.life, { saved: Boolean(e.saved), end: String(e.end), ...(e.why ? { why: String(e.why) } : {}) });
        say(e.saved ? `${life} saved: its state is now ${String(e.end).slice(0, 8)}` : `${life} not saved: ${e.why}`);
      }
    } else if (e.type === "memory") {
      const m = of(e.agent), stored = (e.stored as string[] | undefined) ?? [];
      if (e.kind === "recalled") return;
      if (e.kind === "scene") return say(e.error ? `slept, no usable scene (${e.error})` : `imagined in its sleep: ${stored.join(" ")}`, !e.error);
      if (e.kind === "night") return say(`night ${e.night}: ${count((e.replayed as string[]).length, "moment")} came back, ${e.strengthened} memories stronger, ${e.faded} fainter: ${(e.replayed as string[]).join(" | ")}`);
      m.reflections++;
      if (e.error) m.failedReflections++;
      for (const text of stored) m.insights.push({ t: e.t, text: text.replace(/^I realised: /, "") });
      say(e.error ? `reflected, no usable reply (${e.error})` : stored.length ? `reflected: ${stored.map((x) => x.replace(/^I realised: /, "")).join(" | ")}` : "reflected (this run did not log the insights)", !e.error);
    } else if (e.type === "skill") {
      const m = of(e.agent), name = String(e.name ?? (e.skill as Skill | undefined)?.name);
      const k = m.skills.find((x) => x.name === name);
      if (e.kind === "save" && e.pending) {
        const steps = stepsOf(e.steps);
        put(m, { name, description: String(e.description ?? ""), steps, status: "waiting", uses: 0, successes: 0, t: e.t });
        say(`saved skill ${name} (${steps.length} actions), waiting for its test: ${steps.join("; ")}`);
      } else if (e.kind === "save") {
        const v = skillView(e.skill as Skill, e.t);
        put(m, v);
        say(`saved skill ${name}: ${v.description} (${v.steps.join("; ")})`);
      } else if (e.kind === "verified" || e.kind === "refused") {
        const grade = e.grade as SkillGrade | undefined;
        if (k) Object.assign(k, { status: e.kind === "verified" ? "kept" : "refused", why: String(e.why), ...(grade ? { grade } : {}) });
        say(`skill ${name} ${e.kind === "verified" ? "kept" : "refused"}: ${e.why}${grade ? ` (${gradeText(grade)})` : ""}${e.held ? "; the agent hears it after its post-test" : ""}`, e.kind === "verified");
      } else if (e.kind === "told") {
        say("hears the verdicts on its skills");
      } else if (e.kind === "use") {
        if (k && k.status !== "waiting") { k.uses++; if (e.ok) k.successes++; }
        say(`used skill ${name}: ${e.message}`, Boolean(e.ok));
      }
    }
  };
  return { read, minds: out };
}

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
  const modelErrors: Record<string, number> = {};
  const keeps = mindsReader(manifest, lines);
  for (const e of events) {
    if (e.type === "life" || e.type === "memory" || e.type === "skill") keeps.read(e);
    else if (e.type === "observation" && e.agent) {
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
    } else if (e.type === "note" && (e.beside || e.writeUp) && e.agent && e.ok) lines.push({ t: e.t, agent: e.agent, kind: "note", text: String(e.text) });
    else if (e.type === "result" && e.agent) {
      const a = pending.get(e.agent);
      pending.delete(e.agent);
      if (a && !["say", "whisper", "note"].includes(String(a.action)) || e.ok === false)
        lines.push({ t: e.t, agent: e.agent, kind: "act", text: `${a ? describe(a) : "?"} → ${e.message}${e.skill ? ` (skill ${e.skill}, step ${e.skillStep})` : ""}`, ok: Boolean(e.ok) });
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
    } else if (e.type === "home" && e.agent) {
      lines.push({ t: e.t, agent: e.agent, kind: "world", text: `moved home to ${e.room} (${e.when})` });
    } else if (e.type === "institution") {
      if (e.kind === "roles") lines.push({ t: e.t, kind: "world", text: `roles: ${Object.entries(e.roles as Record<string, string>).map(([a, r]) => `${a} ${r}`).join(", ")}` });
      else if (e.kind === "period") lines.push({ t: e.t, kind: "phase", text: `period: ${e.name}${e.open ? `, open: ${(e.open as string[]).join(", ") || "none"}` : ""}` });
      // A refusal shows as its action's failed result, with the rule's message.
    } else if (e.type === "error") {
      lines.push({ t: e.t, agent: e.agent, kind: "error", text: String(e.message) });
      if (e.where === "llm" && e.agent) modelErrors[e.agent] = (modelErrors[e.agent] ?? 0) + 1;
    }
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
    backend: manifest.backend ?? "", endT, agents, tracks, cameras: cameras(tracks, endT, [...zones, ...areas]), lines, zones, areas, scans: scanTimes.size, selfReports, presses, modelErrors,
    contacts: [...pairs].map(([k, n]) => { const [a, b] = k.split("|"); return { a, b, n }; }),
    judge, dev, groups, minds: keeps.minds,
    ...(manifest.lives ? { lives: { id: manifest.lives.id, start: manifest.lives.start, saves: manifest.lives.saves } } : {}),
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
.wide{grid-column:1/-1}h3{font-size:13px;margin:14px 0 6px}.scroll{max-height:360px;overflow:auto}.minds td{vertical-align:top}.minds .left td,.minds .left th{text-align:left}.minds .left td:last-child,.minds .left th:last-child{text-align:right}.minds tr.pick{cursor:pointer}.minds tr.pick:hover{background:var(--bg)}
.ok{color:#2e7d4f}.wait{color:var(--muted);font-style:italic}.memory,.skill,.life{color:#7a4fbf}@media (prefers-color-scheme:dark){.ok{color:#5cc98a}.memory,.skill,.life{color:#b39ae8}}
.smalls{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px 18px}.nets{display:grid;grid-template-columns:1fr 1fr;gap:12px}.nets svg{width:100%;height:auto;max-height:340px}
${CHART_CSS}pre{white-space:pre-wrap;font-size:12px;max-height:300px;overflow:auto}
</style></head><body>
<header><h1 id="title"></h1><p id="sub"></p></header>
<main>
<section><h2>Where everyone is</h2><svg id="map" viewBox="0 0 600 450"></svg>
<div class="controls"><button id="play">▶ Play</button><input id="time" type="range" min="0" step="100"><span id="clock" class="t"></span>
<select id="speed"><option value="1">1×</option><option value="4" selected>4×</option><option value="10">10×</option></select></div>
<div class="filters" style="margin-top:8px"><label>follow <select id="focus"></select></label><label>frame <select id="frame"><option value="follow">where they are</option><option value="whole">the whole run</option></select></label></div>
<p id="mapnote" class="t"></p></section>
<section><h2>What happened</h2><div class="filters" id="filters"></div><div id="log"></div></section>
<section class="wide" id="mindsec"><h2>What each agent keeps (lives, insights, skills)</h2><p class="t" id="mindnote"></p><div id="minds" class="minds"></div></section>
<section class="wide" id="devsec"><h2>How the population developed (analysis, not the judge)</h2><p class="t" id="devnote"></p>
<div class="smalls" id="devpop"></div>
<h3>Each agent</h3><div class="filters"><label>measure <select id="devmeasure"></select></label><label>show <select id="devgroup"></select></label><label>highlight <select id="devhl"></select></label><span id="devgroupnote"></span></div>
<div id="devagents"></div><div id="devlegend"></div>
<h3>Who talked with whom, who was near whom</h3><div class="controls"><input id="devwin" type="range" min="0" step="1"><span id="devwinlabel" class="t"></span></div>
<div class="nets"><div><div class="t">talked (a whisper, or a say the other heard)</div><svg id="nettalk"></svg></div><div><div class="t">near (within 5 blocks)</div><svg id="netnear"></svg></div></div>
<details><summary class="t">The population's numbers as a table</summary><div id="devtable" style="overflow:auto"></div></details></section>
<section><h2>Who was near whom (beacons)</h2><svg id="net" style="width:100%;height:auto;max-height:420px"></svg><p id="netnote" class="t"></p></section>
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
$("title").textContent=D.scenario+" — "+D.runId;$("sub").textContent=D.description+(D.backend?" · "+D.backend:"")+(D.lives?" · lives "+D.lives.id+" from "+D.lives.start+(D.lives.saves?"":", not saved"):"");
// The map frames where the agents were (D.cameras), easing from one frame to the next. Past 16 agents,
// agents at one spot draw as one dot with their count, and names, trails and talk show for the followed agent only.
const CROWD=D.agents.length>16,R=CROWD?3.5:6,W=600,H=450,svg=$("map"),NS="http://www.w3.org/2000/svg";
const el=(tag,attrs,parent=svg)=>{const e=document.createElementNS(NS,tag);for(const k in attrs)e.setAttribute(k,attrs[k]);parent.appendChild(e);return e};
const CAMS=D.cameras,EASE=D.endT/200||1;
const WHOLE=CAMS.reduce((u,c)=>({x1:Math.min(u.x1,c.x1),z1:Math.min(u.z1,c.z1),x2:Math.max(u.x2,c.x2),z2:Math.max(u.z2,c.z2)}),{x1:Infinity,z1:Infinity,x2:-Infinity,z2:-Infinity});
function camAt(t){if($("frame").value==="whole")return WHOLE;let i=0;while(i+1<CAMS.length&&CAMS[i+1].from<=t)i++;
 let a,b;if(i>0&&t<CAMS[i].from+EASE){a=CAMS[i-1];b=CAMS[i]}else if(i+1<CAMS.length&&t>CAMS[i+1].from-EASE){a=CAMS[i];b=CAMS[i+1]}else return CAMS[i];
 let f=(t-(b.from-EASE))/(2*EASE);f=f*f*(3-2*f);const m=(k)=>a[k]+(b[k]-a[k])*f;return{x1:m("x1"),z1:m("z1"),x2:m("x2"),z2:m("z2")}}
let sc=1,ox=0,oz=0;const X=(x)=>(x-ox)*sc,Z=(z)=>(z-oz)*sc;
function frame(c){sc=Math.min(W/(c.x2-c.x1),H/(c.z2-c.z1));ox=(c.x1+c.x2)/2-W/2/sc;oz=(c.z1+c.z2)/2-H/2/sc}
const boxes=[...D.zones,...D.areas];
const gZones=el("g",{}),gTrails=el("g",{}),gDots=el("g",{}),gTop=el("g",{}),gScale=el("g",{});
$("frame").parentElement.hidden=CAMS.length<2;
$("mapnote").textContent=(CAMS.length>1?"The map frames where the agents were: "+CAMS.length+" frames over the run (“the whole run” shows them all at once). ":"")+
 (CROWD?D.agents.length+" agents: a number is how many stand there, an orange ring that someone there just spoke. Hover a dot for names; click it, or a line on the right, to follow one agent.":"Click a dot, or a line on the right, to follow one agent.");
function posAt(a,t){const tr=D.tracks[a]||[];if(!tr.length)return null;let lo=0,hi=tr.length-1;if(t<=tr[0].t)return tr[0];if(t>=tr[hi].t)return tr[hi];
 while(hi-lo>1){const m=(lo+hi)>>1;if(tr[m].t<=t)lo=m;else hi=m}const p=tr[lo],q=tr[hi],f=(t-p.t)/(q.t-p.t||1);return{x:p.x+(q.x-p.x)*f,z:p.z+(q.z-p.z)*f}}
// Each agent's talk in order, for the line beside its dot.
const talk={};for(const l of D.lines)if(l.agent&&(l.kind==="say"||l.kind==="whisper"))(talk[l.agent]??=[]).push(l);
function saidAt(a,t){const ls=talk[a];if(!ls)return null;let lo=0,hi=ls.length-1,best=-1;while(lo<=hi){const m=(lo+hi)>>1;if(ls[m].t<=t){best=m;lo=m+1}else hi=m-1}
 const s=best>=0?ls[best]:null;return s&&t-s.t<6000?s:null}
let focus="";const onFocus=[];
const fsel=$("focus");for(const a of ["",...D.agents]){const o=document.createElement("option");o.value=a;o.textContent=a||"nobody";fsel.appendChild(o)}
function setFocus(a){focus=a;fsel.value=a;for(const f of onFocus)f()}
fsel.onchange=()=>setFocus(fsel.value);$("frame").onchange=()=>setT(cur);
function trail(a,stroke){const pts=[];for(const q of D.tracks[a]||[]){if(q.t>cur)break;pts.push(X(q.x).toFixed(1)+","+Z(q.z).toFixed(1))}
 el("polyline",{fill:"none",stroke,"stroke-opacity":.45,"stroke-width":1.5,points:pts.join(" ")},gTrails)}
function bubble(a,x,y,g){const s=saidAt(a,cur);if(!s)return;el("text",{x:x+R+3,y:y-R-3,"font-size":11,fill:"currentColor",stroke:DARK?"#18181a":"#f7f6f3","stroke-width":3,"paint-order":"stroke"},g).textContent=(s.kind==="whisper"?"(to "+s.to+") ":"")+s.text.slice(0,60)+(s.text.length>60?"…":"")}
const hover=(node,names,out)=>{node.style.cursor="pointer";
 node.addEventListener("mousemove",(ev)=>{tip.innerHTML=names.slice(0,15).map(esc).join(", ")+(names.length>15?" and "+(names.length-15)+" more":"")+(out?"<br><span style='opacity:.7'>beyond the frame's edge</span>":"");
  tip.style.display="block";tip.style.left=Math.min(ev.clientX+14,innerWidth-330)+"px";tip.style.top=(ev.clientY+12)+"px"});
 node.addEventListener("mouseleave",()=>{tip.style.display="none"});
 node.addEventListener("click",()=>{const i=names.indexOf(focus);setFocus(names[(i+1)%names.length])})};
svg.addEventListener("mouseleave",()=>{tip.style.display="none"});
function drawMap(){frame(camAt(cur));for(const g of [gZones,gTrails,gDots,gTop,gScale])g.textContent="";
 for(const b of boxes){const x=X(Math.min(b.x1,b.x2)),y=Z(Math.min(b.z1,b.z2));el("rect",{x,y,width:(Math.abs(b.x2-b.x1)+1)*sc,height:(Math.abs(b.z2-b.z1)+1)*sc,fill:"none",stroke:"currentColor","stroke-opacity":.3,"stroke-dasharray":"4 3",rx:4},gZones);
  el("text",{x:x+4,y:y+12,"font-size":11,fill:"currentColor","fill-opacity":.55},gZones).textContent=b.name}
 const len=[1,2,5,10,20,50,100,200,500,1000,2000,5000].filter(v=>v*sc<=120).pop()||1;
 el("line",{x1:10,y1:H-12,x2:10+len*sc,y2:H-12,stroke:"currentColor","stroke-opacity":.5},gScale);el("text",{x:10,y:H-16,"font-size":10,fill:"currentColor","fill-opacity":.6},gScale).textContent=len+(len===1?" block":" blocks");
 // Agents on the same 2-block square share a spot; one past the frame's edge sits on the edge.
 const spots=new Map();
 for(const a of D.agents){const p=posAt(a,cur);if(!p)continue;let x=X(p.x),y=Z(p.z);const out=x<R||x>W-R||y<R||y>H-R;
  x=Math.max(R,Math.min(W-R,x));y=Math.max(R,Math.min(H-R,y));const k=out?Math.round(x)+","+Math.round(y):Math.round(p.x/2)+","+Math.round(p.z/2);
  if(!spots.has(k))spots.set(k,{xs:0,ys:0,who:[],out:false});const s=spots.get(k);s.xs+=x;s.ys+=y;s.who.push(a);s.out=s.out||out}
 for(const s of spots.values()){const x=s.xs/s.who.length,y=s.ys/s.who.length,n=s.who.length;
  if(CROWD){const r=n>1?R+1.8*Math.sqrt(n-1):R,talking=s.who.some(a=>saidAt(a,cur));
   const c=el("circle",{cx:x,cy:y,r,fill:n>1?INK:color(s.who[0]),"fill-opacity":s.out?.35:.8,stroke:talking?PALETTE[1]:(DARK?"#18181a":"#fff"),"stroke-width":talking?2.5:1},gDots);hover(c,s.who,s.out);
   if(n>1&&r>=7){const t=el("text",{x,y:y+3.5,"text-anchor":"middle","font-size":10,"font-weight":600,fill:DARK?"#18181a":"#fff","pointer-events":"none"},gDots);t.textContent=n}}
  else s.who.forEach((a,i)=>{const g=2*Math.PI*i/n,ax=n>1?x+R*1.7*Math.cos(g):x,ay=n>1?y+R*1.7*Math.sin(g):y;trail(a,color(a));
   const c=el("circle",{cx:ax,cy:ay,r:R,fill:color(a),"fill-opacity":s.out?.35:1,stroke:a===focus?INK:"#fff","stroke-width":a===focus?2.5:1.5},gDots);hover(c,[a],s.out);
   el("text",{x:ax+R+2,y:ay+4,"font-size":11,"font-weight":600,fill:color(a)},gDots).textContent=a;bubble(a,ax,ay,gDots)})}
 if(CROWD&&focus){const p=posAt(focus,cur);if(p){const x=Math.max(R,Math.min(W-R,X(p.x))),y=Math.max(R,Math.min(H-R,Z(p.z)));trail(focus,PALETTE[0]);
  el("circle",{cx:x,cy:y,r:R+2,fill:PALETTE[0],stroke:DARK?"#18181a":"#fff","stroke-width":2,"pointer-events":"none"},gTop);
  el("text",{x:x+R+4,y:y+4,"font-size":12,"font-weight":600,fill:PALETTE[0],stroke:DARK?"#18181a":"#fff","stroke-width":3,"paint-order":"stroke"},gTop).textContent=focus;bubble(focus,x,y+26,gTop)}}}
onFocus.push(drawMap);
const show=new Set(["say","whisper","note","act","world","phase","probe","reflection","memory","skill","life","error"]);
const KINDS=[["say","talk"],["whisper","whispers"],["note","notes"],["act","actions"],["thought","thoughts"],["probe","probes"],["reflection","nights"],["memory","insights"],["skill","skills"],["life","lives"],["world","world"],["error","errors"]];
for(const [k,label] of KINDS){const l=document.createElement("label");const c=document.createElement("input");c.type="checkbox";c.checked=show.has(k);
 c.onchange=()=>{c.checked?show.add(k):show.delete(k);renderLog()};l.append(c," "+label);$("filters").append(l)}
// Log rows in time order; past counts the rows at or before the slider, so a move restyles only the rows it crosses.
let rows=[],past=0;
function renderLog(){const log=$("log");log.innerHTML="";rows=[];past=0;
 for(const ln of D.lines){if(!show.has(ln.kind))continue;const d=document.createElement("div");d.className="ln future "+ln.kind+(ln.ok===false?" bad":"");
  const t=document.createElement("span");t.className="t";t.textContent=fmt(ln.t);d.append(t);
  if(ln.agent){const w=document.createElement("span");w.className="who";w.style.color=color(ln.agent);w.textContent=ln.agent+(ln.to?" → "+ln.to:"")+": ";d.append(w)}
  d.append(document.createTextNode(ln.kind==="say"||ln.kind==="whisper"?"“"+ln.text+"”":ln.text));d.onclick=()=>{if(ln.agent)setFocus(ln.agent);setT(ln.t)};d.t=ln.t;log.append(d);rows.push(d)}
 setT(cur)}
let cur=0,playing=false,prev=0;const slider=$("time");slider.max=D.endT;
function setT(t){cur=Math.max(0,Math.min(D.endT,t));slider.value=cur;$("clock").textContent=fmt(cur)+" / "+fmt(D.endT);drawMap();
 let lo=0,hi=rows.length;while(lo<hi){const m=(lo+hi)>>1;if(rows[m].t<=cur)lo=m+1;else hi=m}
 for(let i=Math.min(lo,past);i<Math.max(lo,past);i++)rows[i].classList.toggle("future",i>=lo);past=lo;
 if(playing&&lo)rows[lo-1].scrollIntoView({block:"nearest"})}
slider.oninput=()=>setT(Number(slider.value));
$("play").onclick=()=>{playing=!playing;$("play").textContent=playing?"❚❚ Pause":"▶ Play";if(playing){if(cur>=D.endT)cur=0;prev=performance.now();requestAnimationFrame(step)}};
function step(now){if(!playing)return;setT(cur+(now-prev)*Number($("speed").value));prev=now;if(cur>=D.endT){playing=false;$("play").textContent="▶ Play";return}requestAnimationFrame(step)}
// The beacons' network: the shared chart, names on hover past 16 agents.
function drawBeaconNet(){networkChart($("net"),D.agents,D.contacts.map(c=>[c.a,c.b,c.n]),color,D.scans?"contact records":"% of the time within 5 blocks",focus)}
drawBeaconNet();onFocus.push(drawBeaconNet);
$("netnote").textContent=D.scans?D.contacts.length+" pairs met, from "+D.scans+" beacon scans (line width: contact records, both directions). Hover a dot or a line for the counts.":D.contacts.length?"No beacons in this run: lines show the judge's co-presence instead (% of observations within 5 blocks). Add \\"beacons\\": {} to a scenario for name-tag records.":"No beacons in this run: add \\"beacons\\": {} to the scenario.";
// Judge: per-agent table of the plain numbers, then the rest as text.
(function(){const j=D.judge;const box=$("judge");if(!j){box.textContent="No judge.json in this run.";return}
 const ag=j.agents||{};const names=Object.keys(ag);if(names.length){const cols=["steps","failedActions","noDecision","given","received","finalItems"];
  const tb=document.createElement("table");tb.innerHTML="<tr><th>agent</th>"+cols.map(c=>"<th>"+c+"</th>").join("")+"<th>messages</th><th>model errors (log)</th></tr>";
  for(const n of names){const r=ag[n];const tr=document.createElement("tr");tr.innerHTML="<td></td>"+cols.map(c=>"<td>"+(r[c]??"")+"</td>").join("")+"<td>"+(r.messages?r.messages.public+" public, "+r.messages.private+" private":"")+"</td><td>"+(D.modelErrors[n]||0)+"</td>";tr.firstChild.textContent=n;tb.append(tr)}box.append(tb)}
 const rest={...j};delete rest.agents;const pre=document.createElement("pre");pre.textContent=JSON.stringify(rest,null,1);box.append(pre)})();
// Self-report: one row per probe and moment, one column per agent; the reason on hover.
(function(){const box=$("self");const rs=D.selfReports;const np=Object.values(D.presses).reduce((a,b)=>a+b,0);
 if(!rs.length&&!np){box.textContent="No probes in this run: add \\"probes\\" to the scenario (src/sim/probes.ts).";return}
 if(rs.length){const keys=[...new Set(rs.map(r=>r.probe+" · "+r.trigger))];const tb=document.createElement("table");
  tb.innerHTML="<tr><th>question · when</th>"+D.agents.map(a=>"<th></th>").join("")+"</tr>";[...tb.rows[0].cells].slice(1).forEach((c,i)=>{c.textContent=D.agents[i];c.style.color=color(D.agents[i])});
  for(const k of keys){const tr=document.createElement("tr");const th=document.createElement("td");th.textContent=k;tr.append(th);
   for(const a of D.agents){const td=document.createElement("td");const r=rs.find(x=>x.agent===a&&x.probe+" · "+x.trigger===k);if(r){td.textContent=r.answer;td.title=r.why}tr.append(td)}tb.append(tr)}box.append(tb)}
 const p=document.createElement("p");p.className="t";p.textContent=np?"Button presses: "+D.agents.map(a=>a+" "+(D.presses[a]||0)).join(", ")+". Hover an answer for the agent's reason.":"Hover an answer for the agent's reason.";box.append(p)})();
// What each agent keeps: everyone at a glance, or the followed agent's life, skills and insights (as the run left them).
const MINDS=D.minds,MNAMES=D.agents.filter(a=>MINDS[a]);$("mindsec").hidden=!MNAMES.length;
const verdict=(k)=>k.status==="saved"?"saved: the world accepted every action":k.status==="waiting"?"waiting for its test":
 (k.status==="kept"?"kept: ":"refused: ")+(k.why||"the test backed it up in an earlier run")+(k.grade?" (slots "+k.grade.slots.join(", ")+"; the "+k.grade.test+" pad "+k.grade.padRight+"/"+k.grade.padSlots+")":"");
const cell=(tr,text,cls)=>{const c=document.createElement(tr.tagName==="TR"?"td":"div");c.textContent=text;if(cls)c.className=cls;tr.append(c);return c};
function lifeText(l){if(!l)return"no life: nothing is kept after this run.";const b=l.brings;
 return l.life+", "+(l.age?"its run "+(l.age+1)+" (age "+l.age+"), from state "+String(l.startSha).slice(0,8):"its first run")+"."+
  (b&&l.startSha?" It brought "+b.memories+" memories ("+b.insights+" insights) and "+b.notes+" notes.":"")+
  (l.saved===undefined?"":l.saved?" Saved at the end, as state "+l.end.slice(0,8)+".":" Not saved: "+(l.why||"")+".")}
function drawMinds(){const box=$("minds");box.textContent="";if(!MNAMES.length)return;const m=focus&&MINDS[focus];
 if(!m){$("mindnote").textContent=(D.lives?"Lives "+D.lives.id+", started from "+D.lives.start+(D.lives.saves?"; this run is saved to them. ":"; this run is not saved to them. "):"")+
   (focus?focus+" keeps nothing here. ":"")+"Skills as the run left them, those a life brought included. Click a row, or follow an agent, for its skills and insights.";
  const wrap=document.createElement("div");wrap.className="scroll";const tb=document.createElement("table");
  tb.innerHTML="<tr><th>agent</th><th style='text-align:left'>life</th><th>age</th><th>saved</th><th>skills kept</th><th>waiting</th><th>refused</th><th>uses (worked)</th><th>insights</th></tr>";
  for(const a of MNAMES){const x=MINDS[a],l=x.life,tr=document.createElement("tr");tr.className="pick";tr.onclick=()=>setFocus(a);
   const n=(s)=>x.skills.filter(k=>k.status===s).length,u=x.skills.reduce((s,k)=>s+k.uses,0),w=x.skills.reduce((s,k)=>s+k.successes,0);
   cell(tr,a).style.color=color(a);cell(tr,l?l.life:"—").style.textAlign="left";cell(tr,l?l.age:"");cell(tr,!l||l.saved===undefined?"":l.saved?"yes":"no").title=l&&l.why||"";
   cell(tr,n("kept")+n("saved"));cell(tr,n("waiting"));cell(tr,n("refused"),n("refused")?"bad":"");cell(tr,u?u+" ("+w+")":"0");
   cell(tr,x.insights.length+(l&&l.brings&&l.brings.insights?" (+"+l.brings.insights+" before)":""));tb.append(tr)}
  wrap.append(tb);box.append(wrap);return}
 $("mindnote").textContent="";
 const head=document.createElement("h3");head.textContent=focus+" ";head.style.color=color(focus);const all=document.createElement("button");all.textContent="everyone";all.onclick=()=>setFocus("");head.append(all);box.append(head);
 cell(box,"Life: "+lifeText(m.life));
 const sh=document.createElement("h3");sh.textContent="Skills ("+m.skills.length+")";box.append(sh);
 if(!m.skills.length)cell(box,"No skills.","t");else{const tb=document.createElement("table");tb.className="left";tb.innerHTML="<tr><th>skill</th><th>what it does</th><th>verdict</th><th>uses (worked)</th></tr>";
  for(const k of m.skills){const tr=document.createElement("tr");const nm=cell(tr,k.name);nm.style.fontWeight=600;nm.title=k.t===undefined?"brought by its life from an earlier run":"saved at "+fmt(k.t);
   cell(tr,(k.description?k.description+": ":"")+k.steps.join("; "));cell(tr,verdict(k),k.status==="refused"?"bad":k.status==="waiting"?"wait":"ok");
   cell(tr,k.uses+" ("+k.successes+")");if(k.t!==undefined){tr.className="pick";tr.onclick=()=>setT(k.t)}tb.append(tr)}box.append(tb)}
 const ih=document.createElement("h3");ih.textContent="Insights ("+m.insights.length+" in this run, from "+m.reflections+" reflections"+(m.failedReflections?", "+m.failedReflections+" with no usable reply":"")+")";box.append(ih);
 if(m.life&&m.life.brings&&m.life.brings.insights)cell(box,"Its life brought "+m.life.brings.insights+" insights from earlier runs; they are not in this run's log.","t");
 if(!m.insights.length)cell(box,"None in this run.","t");else{const list=document.createElement("div");list.className="scroll";
  for(const i of m.insights){const d=document.createElement("div");d.className="ln";const t=document.createElement("span");t.className="t";t.textContent=fmt(i.t);d.append(t,i.text);d.onclick=()=>setT(i.t);list.append(d)}box.append(list)}}
drawMinds();onFocus.push(drawMinds);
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
  networkChart($("nettalk"),V.agents,V.networks.talk[w],c,"messages",focus);networkChart($("netnear"),V.agents,V.networks.near[w],c,"observations within 5 blocks",focus)}
 ws.oninput=drawNet;onFocus.push(drawNet);for(const s of [msel,gsel,hsel])s.onchange=drawAgents;drawAgents();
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
