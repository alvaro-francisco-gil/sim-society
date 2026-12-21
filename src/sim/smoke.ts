/**
 * The smoke check: two minutes in Minecraft before a long run with grounds, through the very paths the run uses.
 * One body is handed a meal (hunger's give), a quest piece (the project's hand), then walks from where it stands to
 * each patch's spot (the field guide's) and collects one block there, as an agent would. Anything that fails is
 * named and the run refuses to start (src/sim/minecraft-run.ts): a meal refused by a command the kit shadowed (#88,
 * #93) or a wood no walk reaches in time (run 20261221-151250) costs a 30-minute run otherwise.
 * Afterwards the body holds nothing and stands where it was; the caller refills the grounds.
 */
import type { Hand } from "./project.js";
import type { RunLog } from "./log.js";
import type { Action } from "../agent/actions.js";
import { type PlacedPatch, KIND_BLOCKS, dropOf } from "../world/grounds.js";

/** What the smoke check drives: a body as the run's. */
export interface SmokeBody {
  name: string;
  where(): { x: number; y: number; z: number };
  execute(a: Action, timeoutMs: number): Promise<{ ok: boolean; message: string }>;
  /** How many of an item it holds. */
  count(item: string): number;
}

export interface SmokeCheck {
  body: SmokeBody;
  patches: readonly PlacedPatch[];
  /** Hunger's give and its dish, when the run serves a meal. */
  meal?: { give: (name: string, items: Record<string, number>) => Promise<void> | void; dish: Record<string, number> };
  /** The project's hand and a piece's items, when the run has a team project. */
  piece?: { hand: Hand; items: Record<string, number> };
  /** An action's time, as the run gives agents. */
  timeoutMs: number;
  rcon: (cmd: string) => string;
  log: RunLog;
  sleep?: (ms: number) => Promise<void>;
}

/** Runs the check; returns what failed, in words ("the wood: you could not reach ..."), none when all passed. */
export async function smokeCheck(o: SmokeCheck): Promise<string[]> {
  const { body, rcon, log } = o, name = body.name, failed: string[] = [];
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const note = (step: string, output: string) => log.event({ type: "setup", command: `smoke ${step}`, output });
  const arrived = async (items: Record<string, number>) => {
    for (let i = 0; i < 30 && !Object.entries(items).every(([it, n]) => body.count(it) >= n); i++) await sleep(100);
    return Object.entries(items).filter(([it, n]) => body.count(it) < n).map(([it, n]) => `${n} ${it} (holds ${body.count(it)})`);
  };
  const start = body.where(), t0 = Date.now();
  try {
    if (o.meal) {
      await o.meal.give(name, o.meal.dish);
      const short = await arrived(o.meal.dish);
      note("meal", short.length ? `not handed: ${short.join(", ")}` : "handed");
      if (short.length) failed.push(`the meal: ${name} was not handed ${short.join(", ")}`);
    }
    if (o.piece) {
      o.piece.hand(name, o.piece.items, {});
      const short = await arrived(o.piece.items);
      note("quest piece", short.length ? `not handed: ${short.join(", ")}` : "handed");
      if (short.length) failed.push(`a quest piece: ${name} was not handed ${short.join(", ")}`);
    }
    rcon(`clear ${name}`);
    for (const p of o.patches) {
      const y = (p.pad?.y ?? Math.min(...p.cells.map((c) => c.y)) - 1) + 1;
      const walk = await body.execute({ action: "go_to", x: p.spot.x, y, z: p.spot.z }, o.timeoutMs);
      note(`walk to ${p.name}`, walk.message);
      if (!walk.ok) { failed.push(`${p.name}: ${walk.message}`); continue; }
      const item = dropOf(KIND_BLOCKS[p.kind][0]);
      const got = await body.execute({ action: "collect", block: item, count: 1 }, o.timeoutMs);
      note(`collect in ${p.name}`, got.message);
      if (!got.ok) failed.push(`${p.name}: collecting ${item}: ${got.message}`);
    }
  } finally {
    rcon(`clear ${name}`);
    rcon(`tp ${name} ${start.x} ${start.y} ${start.z}`);
    note("done", `${failed.length ? `${failed.length} failed` : "passed"} in ${Math.round((Date.now() - t0) / 1000)} s`);
  }
  return failed;
}
