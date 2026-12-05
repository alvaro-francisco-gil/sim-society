import { parseArgs } from "node:util";
import { env, loadEnv, simHome } from "../env.js";
import { LlmBackend } from "../llm/backend.js";
import { ClaudeCliBackend } from "../llm/claude-cli.js";
import { OpenAiCompatibleBackend } from "../llm/openai-compatible.js";
import { helloPolicy } from "../llm/scripted.js";
import { runInMinecraft, stage } from "./minecraft-run.js";
import { loadScenario } from "./scenario.js";
import { compareRuns, readTraces } from "./compare.js";
import { judgeRun } from "../judge/metrics.js";
import { writeView } from "./view.js";
import { readdirSync } from "node:fs";
import { join } from "node:path";

loadEnv();

const USAGE = `usage: pnpm sim stage <scenario.json> <snapshot-name> [--world <snapshot>]
       pnpm sim compare <run-id> <run-id>
       pnpm sim judge <run-id>
       pnpm sim view <run-id|last>      a replay of the run in the browser (view.html in its folder)
       pnpm sim run <scenario.json> [--backend openai|claude|scripted] [--seed N] [--reset]

  --backend openai    the self-hosted model server at LLM_BASE_URL (default)
  --backend claude    Claude through the logged-in Claude Code subscription (plumbing tests only)
  --backend scripted  a fixed policy, no model: a control, and a check of the world alone
  --world <snapshot>  restore a saved world first (pnpm mc:snapshot <name>): identical starts
  --reset             start from a freshly generated world (same seed) before the run`;

function backendFor(name: string): LlmBackend {
  if (name === "claude") return new ClaudeCliBackend(env("CLAUDE_MODEL", "haiku"));
  if (name === "scripted") return helloPolicy();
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
    options: { backend: { type: "string", default: "openai" }, seed: { type: "string", default: "0" }, reset: { type: "boolean", default: false }, world: { type: "string" }, help: { type: "boolean" } },
  });
  if (positionals[0] === "stage" && positionals[2]) {
    const hash = await stage(loadScenario(positionals[1]).scenario, positionals[2], values.world);
    console.log(`staged ${positionals[2]} (${hash}): run with --world ${positionals[2]}`);
    return;
  }
  const runDir = (id: string) => {
    if (id.includes("/")) return id;
    if (id !== "last") return join(simHome(), "runs", id);
    const runs = readdirSync(join(simHome(), "runs")).sort();
    if (!runs.length) throw new Error("there are no runs yet");
    return join(simHome(), "runs", runs.at(-1)!);
  };
  if (positionals[0] === "view" && positionals[1]) {
    console.log(`open in a browser: file://${writeView(runDir(positionals[1]))}`);
    return;
  }
  if (positionals[0] === "judge" && positionals[1]) {
    console.log(JSON.stringify(judgeRun(runDir(positionals[1])), null, 2));
    return;
  }
  if (positionals[0] === "compare" && positionals[2]) {
    for (const d of compareRuns(readTraces(runDir(positionals[1])), readTraces(runDir(positionals[2]))))
      console.log(`${d.agent}: ${d.firstDifferentStep ? `first differs at step ${d.firstDifferentStep}` : "same actions and results"}, ${d.sameFinalInventory ? "same" : "different"} final inventory, positions up to ${d.maxPositionGap.toFixed(1)} blocks apart`);
    return;
  }
  if (values.help || positionals[0] !== "run" || !positionals[1]) { console.log(USAGE); process.exit(values.help ? 0 : 2); }

  const { scenario, sha256 } = loadScenario(positionals[1]);
  const backend = backendFor(values.backend!);
  console.log(`${scenario.id}: ${scenario.agents.length} agents, ${backend.id}, up to ${scenario.budget.seconds} s`);
  const { dir, summaries } = await runInMinecraft({
    scenario, scenarioSha256: sha256, backend, label: values.backend!, seed: Number(values.seed), freshWorld: values.reset!, snapshot: values.world,
  });
  for (const s of summaries)
    console.log(`  ${s.name}: ${s.steps} steps, actions ${JSON.stringify(s.actions)}, ${s.failedActions} failed, ${s.noDecision} without a decision, inventory ${JSON.stringify(s.finalInventory)}`);
  const j = judgeRun(dir);
  console.log(`  judge v${j.judgeVersion}: gifts ${JSON.stringify(j.gifts)}, conversation ${JSON.stringify(j.conversation)}, together ${JSON.stringify(j.copresence)}, commons ${JSON.stringify(j.commons)}, inequality ${j.inequality}`);
  console.log(`log: ${dir}`);
  console.log(`replay: file://${writeView(dir)}`);
}

main().catch((e) => { console.error((e as Error).message); process.exit(1); });
