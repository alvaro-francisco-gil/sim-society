import { join } from "node:path";
import { env, simHome } from "../env.js";
import { LlmBackend } from "../llm/backend.js";
import { MinecraftBody } from "../world/minecraft/body.js";
import { health, rcon, reset } from "../world/minecraft/server.js";
import { RunLog } from "./log.js";
import { AgentSummary, runScenario } from "./run.js";
import { Scenario } from "./scenario.js";

export interface MinecraftRunOptions {
  scenario: Scenario;
  scenarioSha256: string;
  backend: LlmBackend;
  /** Short label for the run id, e.g. the backend's CLI name. */
  label: string;
  seed: number;
  freshWorld: boolean;
}

export interface MinecraftRunResult { runId: string; dir: string; summaries: AgentSummary[] }

/** One run in the Minecraft world: join, set up, place, run every agent, leave. */
export async function runInMinecraft(o: MinecraftRunOptions): Promise<MinecraftRunResult> {
  const { scenario } = o;
  if (o.freshWorld) await reset();
  if (health() !== "healthy") throw new Error("the Minecraft server is not running: pnpm mc:up");

  const t0 = Date.now();
  const stamp = new Date(t0).toISOString().replace(/[-:]/g, "").replace(/\..*/, "").replace("T", "-");
  const runId = `${stamp}-${scenario.id}-${o.label}-s${o.seed}`;
  const log = new RunLog(join(simHome(), "runs", runId), t0);
  const version = env("MINECRAFT_VERSION", "1.21.1");

  const bodies: MinecraftBody[] = [];
  try {
    for (const a of scenario.agents) {
      bodies.push(await MinecraftBody.connect({ username: a.name, host: "127.0.0.1", port: Number(env("MINECRAFT_PORT", "25565")), version, t0 }));
      log.event({ type: "join", agent: a.name });
      await new Promise((r) => setTimeout(r, 500));
    }
    // Players keep their inventory between runs on the same world, and items dropped in
    // earlier runs still lie around: every run starts empty-handed on clean ground.
    for (const cmd of ["clear @a", "effect clear @a", "gamemode survival @a", "kill @e[type=item]", ...scenario.setup]) log.event({ type: "setup", command: cmd, output: rcon(cmd) });
    if (scenario.spread) {
      let x: number, z: number;
      if ("biome" in scenario.spread) {
        const cmd = `locate biome ${scenario.spread.biome}`;
        const out = rcon(cmd);
        log.event({ type: "setup", command: cmd, output: out });
        const m = out.match(/\[(-?\d+), [^,]+, (-?\d+)\]/);
        if (!m) throw new Error(`no ${scenario.spread.biome} found: ${out}`);
        [x, z] = [Number(m[1]), Number(m[2])];
      } else ({ x, z } = scenario.spread);
      // Only the scenario's agents are online, so @a is exactly them.
      const cmd = `spreadplayers ${x} ${z} 2 ${scenario.spread.radius} false @a`;
      const out = rcon(cmd);
      log.event({ type: "setup", command: cmd, output: out });
      if (!/^Spread/.test(out)) throw new Error(`could not place the agents: ${out}`);
      await new Promise((r) => setTimeout(r, 2000)); // let chunks arrive before the first look around
      for (const c of ["kill @e[type=item]", "clear @a"]) log.event({ type: "setup", command: c, output: rcon(c) });
    }
    const summaries = await runScenario({
      scenario, scenarioSha256: o.scenarioSha256, backend: o.backend, bodies, log, runId, seed: o.seed, t0,
      world: { kind: "minecraft", version, worldSeed: env("MINECRAFT_SEED", "sim-society-0"), freshWorld: o.freshWorld },
    });
    return { runId, dir: log.dir, summaries };
  } finally {
    for (const b of bodies) b.quit();
  }
}
