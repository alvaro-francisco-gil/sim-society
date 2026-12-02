import { parseArgs } from "node:util";
import { env, loadEnv } from "../env.js";
import { LlmBackend } from "../llm/backend.js";
import { ClaudeCliBackend } from "../llm/claude-cli.js";
import { OpenAiCompatibleBackend } from "../llm/openai-compatible.js";
import { helloPolicy } from "../llm/scripted.js";
import { runInMinecraft } from "./minecraft-run.js";
import { loadScenario } from "./scenario.js";

loadEnv();

const USAGE = `usage: pnpm sim run <scenario.json> [--backend openai|claude|scripted] [--seed N] [--reset]

  --backend openai    the self-hosted model server at LLM_BASE_URL (default)
  --backend claude    Claude through the logged-in Claude Code subscription (plumbing tests only)
  --backend scripted  a fixed policy, no model: a control, and a check of the world alone
  --reset             start from a fresh world (same seed) before the run`;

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
    options: { backend: { type: "string", default: "openai" }, seed: { type: "string", default: "0" }, reset: { type: "boolean", default: false }, help: { type: "boolean" } },
  });
  if (values.help || positionals[0] !== "run" || !positionals[1]) { console.log(USAGE); process.exit(values.help ? 0 : 2); }

  const { scenario, sha256 } = loadScenario(positionals[1]);
  const backend = backendFor(values.backend!);
  console.log(`${scenario.id}: ${scenario.agents.length} agents, ${backend.id}, up to ${scenario.budget.seconds} s`);
  const { dir, summaries } = await runInMinecraft({
    scenario, scenarioSha256: sha256, backend, label: values.backend!, seed: Number(values.seed), freshWorld: values.reset!,
  });
  for (const s of summaries)
    console.log(`  ${s.name}: ${s.steps} steps, actions ${JSON.stringify(s.actions)}, ${s.failedActions} failed, ${s.noDecision} without a decision, inventory ${JSON.stringify(s.finalInventory)}`);
  console.log(`log: ${dir}`);
}

main().catch((e) => { console.error((e as Error).message); process.exit(1); });
