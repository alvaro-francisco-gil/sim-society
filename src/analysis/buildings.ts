/**
 * Time in each building (src/world/buildings.ts), read from the log: from each of an agent's
 * observations to its next (the last to the end of the run), the agent is where that observation
 * put it. Not the judge.
 */
import type { RunEvent } from "../sim/log.js";
import { inside } from "../world/buildings.js";

export interface BuildingsAnalysis {
  /** Per agent, seconds inside each building by name, and outdoors. */
  seconds: Record<string, Record<string, number>>;
}

export function analyzeBuildings(events: RunEvent[]): BuildingsAnalysis | undefined {
  const rec = events.find((e) => e.type === "world" && Array.isArray(e.buildings));
  if (!rec) return undefined;
  const buildings = (rec.buildings as { name: string; bounds: { x1: number; z1: number; x2: number; z2: number } }[]).map((b) => ({ name: b.name, ...b.bounds }));
  const end = Math.max(...events.map((e) => e.t));
  const byAgent = new Map<string, { t: number; x: number; z: number }[]>();
  for (const e of events) {
    if (e.type !== "observation" || !e.agent) continue;
    const p = (e.observation as { position: { x: number; z: number } }).position;
    (byAgent.get(e.agent) ?? byAgent.set(e.agent, []).get(e.agent)!).push({ t: e.t, x: p.x, z: p.z });
  }
  const seconds: BuildingsAnalysis["seconds"] = {};
  for (const [agent, obs] of byAgent) {
    const tally: Record<string, number> = { outdoors: 0 };
    for (const b of buildings) tally[b.name] = 0;
    obs.forEach((o, i) => {
      const where = buildings.find((b) => inside(b, o))?.name ?? "outdoors";
      tally[where] += ((obs[i + 1]?.t ?? end) - o.t) / 1000;
    });
    seconds[agent] = Object.fromEntries(Object.entries(tally).map(([k, v]) => [k, Math.round(v * 10) / 10]));
  }
  return { seconds };
}
