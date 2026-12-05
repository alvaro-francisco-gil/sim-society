/**
 * Mutual focus (Collins): who looks at whom, when two look at each other, and when two attend to
 * the same thing. Read from a run's log alone. Not the judge: these are signals to look at, with
 * their own version, and no experiment reports them as results until a judge takes them in.
 *
 * Gaze is geometric: an agent looks at another when the other stands within GAZE_CONE_DEG of where
 * it faces and within GAZE_BLOCKS. In Minecraft "where it faces" is the bot's yaw; in the text twin
 * it is the target of its last action (src/world/text/world.ts), so the two settings are comparable
 * only where actions set the facing in both. Attention is what an action is about: whom it is said
 * to, whom it is given to, the pad or grove it works on.
 */
import type { Action } from "../agent/actions.js";
import type { Observation } from "../agent/observation.js";
import type { RunEvent } from "../sim/log.js";
import { Look, addressee, angleTo } from "./look.js";

export const GAZE_CONE_DEG = 30;
export const GAZE_BLOCKS = 16;
/** A position older than this is not used to tell where an agent stands. */
export const STALE_MS = 10_000;
/** Two looks this close in time can be mutual. */
export const MUTUAL_WINDOW_MS = 5_000;
/** Two agents attending the same target within this window attend jointly. */
export const JOINT_WINDOW_MS = 10_000;

export interface AttentionAnalysis {
  /** "A>B": share of A's observations in which A looked at B. */
  gaze: Record<string, number>;
  /** "A|B": observations in which A and B were looking at each other. */
  mutualGaze: Record<string, number>;
  /** "A>B": actions of A about B (spoken to, whispered to, walked to, given to). */
  addressed: Record<string, number>;
  /** "A|B": times A and B attended the same third thing (a pad, the grove, another agent) within the window. */
  jointAttention: Record<string, number>;
  /** What the joint attention was about, by target. */
  jointTargets: Record<string, number>;
  /** Observations that carried a look, so a reader can tell "no gaze" from "no data". */
  lookSamples: number;
}

const pair = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const bump = (m: Record<string, number>, k: string, by = 1) => { m[k] = (m[k] ?? 0) + by; };
const round3 = (x: number) => Math.round(x * 1000) / 1000;

/** What an action is about: an agent, a pad (by where the actor stands) or the grove. */
export function attentionTarget(a: Action, at: { x: number; z: number } | undefined, others: { name: string; distance: number }[]): string | undefined {
  switch (a.action) {
    case "say": return addressee(a.text, others);
    case "whisper": case "go_to_player": case "give": return a.player;
    case "place_at": case "place_pattern": return at ? `pad@${Math.round(at.x / 5) * 5},${Math.round(at.z / 5) * 5}` : "pad";
    case "collect": return "grove";
    default: return undefined;
  }
}

export function analyzeAttention(events: RunEvent[]): AttentionAnalysis {
  const names = [...new Set(events.filter((e) => e.type === "join" && e.agent).map((e) => e.agent!))];
  const isAgent = (n: string) => names.includes(n);
  const pos = new Map<string, { x: number; z: number; t: number }>();
  const lastObs = new Map<string, Observation>();
  const looks = new Map<string, { x: number; z: number; look: Look; t: number }>();
  const samples: Record<string, number> = {}, gazeN: Record<string, number> = {}, mutual: Record<string, number> = {};
  const addressed: Record<string, number> = {}, joint: Record<string, number> = {}, jointTargets: Record<string, number> = {};
  const recent: { agent: string; target: string; t: number }[] = [];
  let lookSamples = 0;

  for (const e of events) {
    if (e.type === "observation" && e.agent) {
      const o = e.observation as Observation;
      pos.set(e.agent, { x: o.position.x, z: o.position.z, t: e.t });
      lastObs.set(e.agent, o);
      if (!o.look) continue;
      lookSamples++;
      bump(samples, e.agent);
      // The nearest agent inside the cone is the one looked at.
      const seen = [...pos.entries()]
        .filter(([n, p]) => n !== e.agent && isAgent(n) && e.t - p.t <= STALE_MS)
        .map(([n, p]) => ({ n, d: Math.hypot(p.x - o.position.x, p.z - o.position.z), ang: angleTo(o.look!, p.x - o.position.x, p.z - o.position.z) }))
        .filter((c) => c.d <= GAZE_BLOCKS && c.ang <= GAZE_CONE_DEG)
        .sort((a, b) => a.d - b.d)[0];
      looks.set(e.agent, { x: o.position.x, z: o.position.z, look: o.look, t: e.t });
      if (!seen) continue;
      bump(gazeN, `${e.agent}>${seen.n}`);
      // Mutual: the other's latest look, from where it stood, points back at this agent.
      const back = looks.get(seen.n);
      if (back && e.t - back.t <= MUTUAL_WINDOW_MS && angleTo(back.look, o.position.x - back.x, o.position.z - back.z) <= GAZE_CONE_DEG) bump(mutual, pair(e.agent, seen.n));
    } else if (e.type === "action" && e.agent) {
      const o = lastObs.get(e.agent);
      const target = attentionTarget(e.action as Action, o?.position, o?.nearbyPlayers ?? []);
      if (!target) continue;
      if (isAgent(target)) bump(addressed, `${e.agent}>${target}`);
      while (recent.length && e.t - recent[0].t > JOINT_WINDOW_MS) recent.shift();
      for (const r of recent) {
        if (r.agent === e.agent || r.target !== target || target === e.agent || target === r.agent) continue;
        bump(joint, pair(e.agent, r.agent));
        bump(jointTargets, isAgent(target) ? "an agent" : target.replace(/@.*/, ""));
      }
      recent.push({ agent: e.agent, target, t: e.t });
    }
  }
  const gaze: Record<string, number> = {};
  for (const [k, n] of Object.entries(gazeN)) gaze[k] = round3(n / samples[k.split(">")[0]]);
  return { gaze, mutualGaze: mutual, addressed, jointAttention: joint, jointTargets, lookSamples };
}
