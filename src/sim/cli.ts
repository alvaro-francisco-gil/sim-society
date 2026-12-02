import { parseArgs } from "node:util";
import { join } from "node:path";
import { env, loadEnv, simHome } from "../env.js";
import { LlmBackend } from "../llm/backend.js";
import { ClaudeCliBackend } from "../llm/claude-cli.js";
import { OpenAiCompatibleBackend } from "../llm/openai-compatible.js";
import { ScriptedBackend } from "../llm/scripted.js";
import { MinecraftBody } from "../world/minecraft/body.js";
import { health, rcon, reset } from "../world/minecraft/server.js";
import { RunLog } from "./log.js";
import { runScenario } from "./run.js";
import { loadScenario } from "./scenario.js";

loadEnv();

const USAGE = `usage: pnpm sim run <scenario.json> [--backend openai|claude|scripted] [--seed N] [--reset]

  --backend openai    the self-hosted model server at LLM_BASE_URL (default)
  --backend claude    Claude through the logged-in Claude Code subscription (plumbing tests only)
  --backend scripted  a fixed policy, no model: a control, and a check of the world alone
  --reset             start from a fresh world (same seed) before the run`;

function backendFor(name: string): LlmBackend {
  if (name === "claude") return new ClaudeCliBackend(env("CLAUDE_MODEL", "haiku"));
  if (name === "scripted") {
    const policy = [
      '{"action":"say","text":"Hello, I am here."}',
      '{"action":"collect","block":"oak_log","count":2}',
      '{"action":"wait","seconds":3}',
    ];
    return new ScriptedBackend("hello-collect-wait", (_req, call) => policy[call % policy.length]);
  }
  if (name === "openai") {
    const model = env("LLM_MODEL");
    return new OpenAiCompatibleBackend({
      baseUrl: env("LLM_BASE_URL"), model, apiKey: env("LLM_API_KEY", "local"),
      // Qwen3 thinks before answering unless told not to; one action does not need it.
      extraBody: /qwen3/i.test(model) ? { chat_template_kwargs: { enable_thinking: false } } : undefined,
    });
  }
  throw new Error(`unknown backend ${name}`);
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { backend: { type: "string", default: "openai" }, seed: { type: "string", default: "0" }, reset: { type: "boolean", default: false }, help: { type: "boolean" } },
  });
  if (values.help || positionals[0] !== "run" || !positionals[1]) { console.log(USAGE); process.exit(values.help ? 0 : 2); }

  const { scenario, sha256 } = loadScenario(positionals[1]);
  const backend = backendFor(values.backend!);
  const seed = Number(values.seed);
  if (values.reset) await reset();
  if (health() !== "healthy") throw new Error("the Minecraft server is not running: pnpm mc:up");

  const t0 = Date.now();
  const stamp = new Date(t0).toISOString().replace(/[-:]/g, "").replace(/\..*/, "").replace("T", "-");
  const runId = `${stamp}-${scenario.id}-${values.backend}-s${seed}`;
  const log = new RunLog(join(simHome(), "runs", runId), t0);
  const version = env("MINECRAFT_VERSION", "1.21.1");

  const bodies: MinecraftBody[] = [];
  try {
    for (const a of scenario.agents) {
      bodies.push(await MinecraftBody.connect({ username: a.name, host: "127.0.0.1", port: Number(env("MINECRAFT_PORT", "25565")), version, t0 }));
      log.event({ type: "join", agent: a.name });
      await new Promise((r) => setTimeout(r, 500));
    }
    // Players keep their inventory between runs on the same world; every run starts empty-handed.
    for (const cmd of ["clear @a", "effect clear @a", "gamemode survival @a", ...scenario.setup]) log.event({ type: "setup", command: cmd, output: rcon(cmd) });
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
    }
    console.log(`run ${runId}: ${scenario.agents.length} agents, ${backend.id}, up to ${scenario.budget.seconds} s`);
    const summaries = await runScenario({
      scenario, scenarioSha256: sha256, backend, bodies, log, runId, seed, t0,
      world: { kind: "minecraft", version, worldSeed: env("MINECRAFT_SEED", "sim-society-0"), freshWorld: values.reset },
    });
    for (const s of summaries)
      console.log(`  ${s.name}: ${s.steps} steps, actions ${JSON.stringify(s.actions)}, ${s.failedActions} failed, ${s.noDecision} without a decision, inventory ${JSON.stringify(s.finalInventory)}`);
    console.log(`log: ${log.dir}`);
  } finally {
    for (const b of bodies) b.quit();
  }
}

main().catch((e) => { console.error((e as Error).message); process.exit(1); });
