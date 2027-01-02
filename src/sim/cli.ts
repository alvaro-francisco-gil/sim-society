import { parseArgs } from "node:util";
import { env, loadEnv, simHome } from "../env.js";
import { LlmBackend } from "../llm/backend.js";
import { acceptedAccount, chooseAccount } from "../llm/claude-account.js";
import { ClaudeCliBackend } from "../llm/claude-cli.js";
import { CappedBackend } from "../llm/call-cap.js";
import { OpenAiCompatibleBackend, REPLY_TOKENS } from "../llm/openai-compatible.js";
import { coursePolicy } from "./course-policy.js";
import { withRuleSeed } from "./course.js";
import { courseLine } from "../analysis/course.js";
import { arrive, liveOn, makeCopy, readVillage, saveVillage, villageDays, villageLines } from "./village-run.js";
import { daysLines } from "./village-days.js";
import { wildLines } from "../analysis/wild.js";
import { batteryLine } from "../analysis/battery.js";
import { withBatterySeed } from "../battery/battery.js";
import { batteryPolicy } from "../battery/policy.js";
import { helloPolicy } from "../llm/scripted.js";
import { UNDO_FILE, runInMinecraft, stage } from "./minecraft-run.js";
import { putBack } from "../world/minecraft/buildings.js";
import { FURNISHED, writeRoomsMap } from "../world/rooms.js";
import { rcon } from "../world/minecraft/server.js";
import { runInText } from "./text-run.js";
import { arrivalsReport } from "./arrivals.js";
import { CHARS_PER_TOKEN, loadScenario } from "./scenario.js";
import { compareRuns, pairs, readTraces } from "./compare.js";
import { judgeRun } from "../judge/metrics.js";
import { writeView } from "./view.js";
import { writeRunsIndex } from "./runs.js";
import { readdirSync, writeFileSync } from "node:fs";
import { analyzeRun, readEvents } from "../analysis/index.js";
import { daysOf, habitLines, onlyNew } from "../analysis/habit.js";
import { answersOf, echoLines } from "../analysis/echo.js";
import { keeperLines } from "../analysis/keepers.js";
import { leadLines, leadsOf } from "../analysis/lead.js";
import { recalledLines } from "../analysis/recalled.js";
import { ACTS, spreadLines, spreadOf } from "../analysis/spread.js";
import { basename, join } from "node:path";
import { readFileSync } from "node:fs";
import { runBranches } from "./branch-run.js";
import { firstMessageAt } from "./branch.js";
import { adapterRecord } from "../generations/lineage.js";
import { wholeNumber } from "./args.js";

loadEnv();

const USAGE = `usage: pnpm sim stage <scenario.json> <snapshot-name> [--world <snapshot>]
       pnpm sim compare <run-id> <run-id>
       pnpm sim judge <run-id>
       pnpm sim view <run-id|last>      a replay of the run in the browser (view.html in its folder)
       pnpm sim runs [<scenario|lives id|run-id>...]
                                        every run on one page, sortable, linking each replay (index.html in the runs
                                        folder); names given open its series panel on those runs
       pnpm sim analyze <run-id|last>   attention, rhythm and the spread of a skill (analysis.json; not the judge)
       pnpm sim spread <act> <village|run-id>...
                                        who began an act (cook, plant, store, give), and whether those who had seen it or been
                                        told of it began sooner than the others (docs/watching.md, "How an act spreads")
       pnpm sim habit <act> <village|run-id>...
                                        who did it each day, and whether doing it one day makes the next likelier
                                        (docs/watching.md, "Whether an act lasts")
       pnpm sim lead <act> <village|run-id>...
                                        whose doing it is followed by others (docs/watching.md, "Who is followed")
       pnpm sim keepers <act> <village|run-id>...
                                        on how few people it rests (docs/watching.md, "On whom an act rests")
       pnpm sim echo <village|run-id>...
                                        whose small words come back in the answers to them (docs/watching.md, "Who is echoed")
       pnpm sim recalled <run-id|last> [<words>...]
                                        in each phase, how much each memory stream brought back, and how often with these
                                        words in it (mind.stream.trace; docs/memory.md, "What came back")
       pnpm sim unbuild <run-id|last>   put back the blocks a killed run's buildings and zone fences changed (docs/buildings.md)
       pnpm sim arrivals <run-id|last>  who reached each period's room, and when (a wayfinding check, not the judge); meals and hunger
       pnpm sim rooms <file.schem>      the rooms map of a schematic, <file>.rooms.json beside it (docs/buildings.md)
       pnpm sim branch <run-id|last> --at <seconds|first-message:Name> [--remove Name]... [--say text]...
                    [--set path=value]... [--repeat N] [--no-control] [--backend ...] [--agent-model ...]
                                        a text run continued from a virtual time with one change (docs/branches.md)
       pnpm sim village <scenario.json> --id <name> [--days N] [--chapter N] [--world base] [--seed N] [--backend ...]
                    [--copy <new name> --from <day>] [--add <person.json>]... [--past-stuck]
                                        a village founded, or gone on with, for N more days, saved every --chapter days (3);
                                        --copy: a copy as it stood at a day's sunrise, to change (--add) and go on with;
                                        a day in which the world holds someone fast stops, unsaved, unless --past-stuck;
                                        with people (--set humans), N days at most: it goes on, saved each sunrise, while they play;
                                        without --days: who lives there, and what each day brought (docs/wild.md)
       pnpm sim run <scenario.json> [--backend openai|claude|scripted] [--seed N] [--reset]
                    [--setting minecraft|text] [--set path=value]... [--agent-model Name=model@baseUrl]...
                    [--adapter name] [--agent-adapter Name=name]... [--stand-in Name]

  --backend openai    the self-hosted model server at LLM_BASE_URL (default)
  --backend claude    Claude through the logged-in Claude Code subscription (it ignores seed and temperature);
                      CLAUDE_MODEL (haiku), and a cap it does not run without: CLAUDE_CALLS=<n>, over every run
                      naming the same CLAUDE_CALLS_FILE; a run that meets the cap ends in an error. It starts only on an
                      account of CLAUDE_ACCOUNTS (ghostaff,personal) far behind its week's pace (docs/model-check.md)
  --backend scripted  a fixed policy, no model: a control, and a check of the world alone
                      (a course has its own: one learner knows the rule, one guesses, docs/course.md)
  --world <snapshot>  restore a saved world first (pnpm mc:snapshot <name>): identical starts
  --reset             start from a freshly generated world (same seed) before the run
  --setting text      run in the text twin: no Minecraft server, no body, a virtual clock
                      (src/world/text/); minecraft is the default
  --set path=value    change the scenario for this run: --set teach.condition=manual --set teach.seed=3
  --agent-model Name=model@baseUrl   one agent thinks with another OpenAI-compatible server, e.g.
                      --agent-model Tomas=AMead10/Llama-3.2-3B-Instruct-AWQ@http://127.0.0.1:8001/v1
                      or with Claude: --agent-model Tomas=claude:haiku
  --adapter name      every agent thinks with a generation's LoRA adapter, served by vLLM beside the
                      base model (VLLM_LORA; docs/generations.md); --agent-adapter Name=name for one agent
  --stand-in Name     one agent stands in for a person: a scripted bot that never speaks and gives its
                      project piece only after a teammate spoke to it (src/llm/scripted.ts; a test)`;

function openAi(model: string, baseUrl: string, adapter?: string): LlmBackend {
  return new OpenAiCompatibleBackend({
    baseUrl, model, apiKey: env("LLM_API_KEY", "local"), adapter: adapter ? adapterRecord(adapter) : undefined,
    // How many model calls are in flight at once; a shared server may want fewer.
    concurrency: wholeNumber("LLM_CONCURRENCY", env("LLM_CONCURRENCY", "8"), 1),
    // Qwen3 thinks before answering unless told not to; one action does not need it.
    extraBody: /qwen3/i.test(model) ? { chat_template_kwargs: { enable_thinking: false } } : undefined,
  });
}

/** Claude on a subscription, never without a cap: CLAUDE_CALLS calls in all, over every run that counts in the
 *  same CLAUDE_CALLS_FILE (docs/model-check.md); and only on one far behind its week's pace, unless Álvaro accepted the run. */
function claude(model: string): LlmBackend {
  const max = wholeNumber("CLAUDE_CALLS (the most calls to Claude this test may make)", env("CLAUDE_CALLS"), 1);
  const accepted = env("CLAUDE_ACCEPTED", ""), account = accepted ? acceptedAccount(accepted) : chooseAccount(env("CLAUDE_ACCOUNTS", "ghostaff,personal").split(","), model);
  return new CappedBackend(new ClaudeCliBackend(model, account), max, env("CLAUDE_CALLS_FILE", join(simHome(), "claude-calls", `${process.pid}-${Date.now()}.log`)));
}

/** One agent's own model: "Name=model@baseUrl", or "Name=claude:model" on the subscription. */
function agentModel(spec: string): [string, LlmBackend] {
  const own = /^(\w+)=claude:([\w.-]+)$/.exec(spec);
  if (own) return [own[1], claude(own[2])];
  const m = /^(\w+)=(.+)@(https?:\/\/.+)$/.exec(spec);
  if (!m) throw new Error(`--agent-model is Name=model@baseUrl or Name=claude:model, not ${spec}`);
  return [m[1], openAi(m[2], m[3])];
}

function backendFor(name: string, adapter?: string): LlmBackend {
  if (adapter && name !== "openai") throw new Error("an adapter needs --backend openai: it is served by vLLM");
  if (name === "claude") return claude(env("CLAUDE_MODEL", "haiku"));
  if (name === "scripted") return helloPolicy();
  if (name === "openai") return openAi(env("LLM_MODEL"), env("LLM_BASE_URL"), adapter);
  throw new Error(`unknown backend ${name}`);
}

/** A run with people in it is answered before the others at a model server they share. */
function peopleFirst(scenario: { humans: readonly string[] }, backends: LlmBackend[]): void {
  if (scenario.humans.length) for (const b of backends) if (b instanceof OpenAiCompatibleBackend) b.first = true;
}

/** Whether an OpenAI-compatible server answers its model list. */
async function modelServerUp(baseUrl: string): Promise<boolean> {
  try { return (await fetch(`${baseUrl.replace(/\/$/, "")}/models`, { signal: AbortSignal.timeout(5000) })).ok; } catch { return false; }
}

/** Fails before the run when the model server does not serve an adapter the run asks for. */
async function checkServed(backends: LlmBackend[]): Promise<void> {
  const want = [...new Set(backends.filter((b) => b.adapter).map((b) => b.adapter!.name))];
  if (!want.length) return;
  const base = env("LLM_BASE_URL").replace(/\/$/, "");
  const res = await fetch(`${base}/models`).catch((e: Error) => { throw new Error(`${base}: ${e.message}`); });
  const served = ((await res.json()) as { data: { id: string }[] }).data.map((m) => m.id);
  const missing = want.filter((a) => !served.includes(a));
  if (missing.length) throw new Error(`${base} does not serve ${missing.join(", ")} (it serves ${served.join(", ")}): start it with VLLM_LORA (docs/generations.md)`);
}

/** Fails before the run when a prompt of mind.promptChars and its reply do not fit the context a server
 *  serves (vLLM reports max_model_len; a server that does not is not checked). */
async function checkContext(baseUrl: string, promptChars: number | null, thinkTokens = 0): Promise<void> {
  if (promptChars === null) return;
  const base = baseUrl.replace(/\/$/, "");
  const body = (await (await fetch(`${base}/models`)).json()) as { data: { max_model_len?: number | null }[] };
  const served = body.data.map((m) => m.max_model_len).find((n) => typeof n === "number");
  const template = 200; // the chat template's markup, about 6 tokens a message, measured on Qwen3
  const need = Math.ceil(promptChars / CHARS_PER_TOKEN) + template + REPLY_TOKENS + thinkTokens;
  if (served !== undefined && need > served) throw new Error(`${base} serves ${served} tokens of context; a prompt of mind.promptChars ${promptChars} characters with its reply may need ${need}: lower it (--set mind.promptChars=${(served - template - REPLY_TOKENS - thinkTokens) * CHARS_PER_TOKEN}) or serve more (VLLM_MAX_LEN)`);
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { backend: { type: "string", default: "openai" }, seed: { type: "string", default: "0" }, reset: { type: "boolean", default: false }, world: { type: "string" }, help: { type: "boolean" },
      set: { type: "string", multiple: true, default: [] }, at: { type: "string" }, remove: { type: "string", multiple: true, default: [] },
      say: { type: "string", multiple: true, default: [] }, adapter: { type: "string" }, "agent-adapter": { type: "string", multiple: true, default: [] }, repeat: { type: "string", default: "1" }, id: { type: "string" }, days: { type: "string" }, chapter: { type: "string", default: "3" }, copy: { type: "string" }, from: { type: "string" }, add: { type: "string", multiple: true, default: [] }, "past-stuck": { type: "boolean", default: false }, "no-control": { type: "boolean", default: false }, setting: { type: "string", default: "minecraft" }, "agent-model": { type: "string", multiple: true, default: [] }, "stand-in": { type: "string", multiple: true, default: [] } },
  });
  const seed = wholeNumber("--seed", values.seed!), repeat = wholeNumber("--repeat", values.repeat!, 1);
  // A run against a model server that is down still ends and is graded, all zeros (2026-12-09):
  // check that every server a run will call answers before it starts.
  if (positionals[0] === "run" || positionals[0] === "branch" || (positionals[0] === "village" && values.days)) {
    const urls = new Set<string>();
    if (values.backend === "openai") urls.add(env("LLM_BASE_URL"));
    for (const spec of values["agent-model"]!) { const u = /@(https?:\/\/.+)$/.exec(spec)?.[1]; if (u) urls.add(u); }
    for (const u of urls) if (!(await modelServerUp(u))) throw new Error(`nothing answers at ${u}/models: start the model server first (pnpm model:serve)`);
  }
  if (positionals[0] === "stage" && positionals[2]) {
    const hash = await stage(loadScenario(positionals[1]).scenario, positionals[2], values.world);
    console.log(`staged ${positionals[2]} (${hash}): run with --world ${positionals[2]}`);
    return;
  }
  const runDir = (id: string) => {
    if (id.includes("/")) return id;
    if (id !== "last") return join(simHome(), "runs", id);
    const runs = readdirSync(join(simHome(), "runs"), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
    if (!runs.length) throw new Error("there are no runs yet");
    return join(simHome(), "runs", runs.at(-1)!);
  };
  if (positionals[0] === "runs") {
    const series = positionals.slice(1);
    console.log(`open in a browser: file://${writeRunsIndex(join(simHome(), "runs"))}${series.length ? `#series=${encodeURIComponent(series.join(","))}` : ""}`);
    return;
  }
  if (positionals[0] === "view" && positionals[1]) {
    console.log(`open in a browser: file://${writeView(runDir(positionals[1]))}`);
    return;
  }
  if (positionals[0] === "judge" && positionals[1]) {
    console.log(JSON.stringify(judgeRun(runDir(positionals[1])), null, 2));
    return;
  }
  if (positionals[0] === "analyze" && positionals[1]) {
    const dir = runDir(positionals[1]), a = analyzeRun(dir);
    writeFileSync(join(dir, "analysis.json"), JSON.stringify(a, null, 2) + "\n");
    console.log(JSON.stringify(a, null, 2));
    return;
  }
  const villagesOf = (ids: readonly string[]) => ids.map((id) => ({ id, runs: (readVillage(id)?.chapters.map((c) => c.runId) ?? [id]).map((r) => { const dir = runDir(r); return { runId: basename(dir), dir }; }) }));
  const read = (runs: { runId: string; dir: string }[]) => runs.map(({ runId, dir }) => ({ runId, events: readEvents(dir) }));
  if (positionals[0] === "echo" && positionals[1]) {
    console.log(echoLines(onlyNew(villagesOf(positionals.slice(1))).map(({ id, runs }) => ({ id, answers: answersOf(read(runs)) }))).join("\n"));
    return;
  }
  if (["spread", "habit", "lead", "keepers"].includes(positionals[0]) && positionals[2]) {
    const act = ACTS[positionals[1]];
    if (!act) throw new Error(`the acts are ${Object.keys(ACTS).join(", ")}, not ${positionals[1]}`);
    const villages = villagesOf(positionals.slice(2));
    console.log((positionals[0] === "spread" ? spreadLines(act, villages.map(({ id, runs }) => ({ id, spread: spreadOf(read(runs), act) })))
      : positionals[0] === "lead" ? leadLines(act, onlyNew(villages).map(({ id, runs }) => leadsOf(id, read(runs), act)))
      : (positionals[0] === "keepers" ? keeperLines : habitLines)(act, onlyNew(villages).map(({ id, runs }) => ({ id, days: daysOf(read(runs), act) })))).join("\n"));
    return;
  }
  if (positionals[0] === "recalled" && positionals[1]) {
    console.log(recalledLines(readEvents(runDir(positionals[1])), positionals.slice(2)).join("\n"));
    return;
  }
  if (positionals[0] === "unbuild" && positionals[1]) {
    const undo = readFileSync(join(runDir(positionals[1]), UNDO_FILE), "utf8").trim().split("\n");
    rcon("simkit exam off"); // people at an exam's pads go back before the pads do
    putBack(undo, rcon);
    console.log(`put back the blocks under the run's buildings (${undo.length} commands)`);
    return;
  }
  if (positionals[0] === "arrivals" && positionals[1]) {
    console.log(arrivalsReport(runDir(positionals[1])));
    return;
  }
  if (positionals[0] === "rooms" && positionals[1]) {
    const { path, map } = writeRoomsMap(positionals[1]);
    const kinds: Record<string, number> = {};
    for (const r of map.spaces) kinds[r.kind] = (kinds[r.kind] ?? 0) + 1;
    console.log(`${map.levels.length} floor levels, ${map.spaces.length} indoor spaces, ${map.spaces.filter((r) => r.furniture >= FURNISHED).length} furnished; suggested ${JSON.stringify(kinds)}`);
    console.log(`wrote ${path}; names go in a file under scenarios/rooms/ (docs/buildings.md, "Room names")`);
    return;
  }
  if (positionals[0] === "compare" && positionals[2]) {
    for (const d of compareRuns(readTraces(runDir(positionals[1])), readTraces(runDir(positionals[2]))))
      console.log(`${d.agent}: ${d.firstDifferentStep ? `first differs at step ${d.firstDifferentStep}` : "same actions and results"}, ${d.sameFinalInventory ? "same" : "different"} final inventory, positions up to ${d.maxPositionGap.toFixed(1)} blocks apart`);
    return;
  }
  if (positionals[0] === "branch" && positionals[1]) {
    const parentDir = runDir(positionals[1]);
    if (!values.at) throw new Error("branch needs --at <seconds> (or --at first-message:Name)");
    let atSeconds = Number(values.at);
    const fm = /^first-message:(\w+)$/.exec(values.at);
    if (fm) {
      const events = readEvents(parentDir);
      const t = firstMessageAt(events, fm[1]);
      if (t === undefined) throw new Error(`${fm[1]} never said or whispered anything in that run`);
      atSeconds = t;
    }
    if (!Number.isFinite(atSeconds)) throw new Error(`--at is a number of seconds or first-message:Name, not ${values.at}`);
    const agentBackends: Record<string, LlmBackend> = {};
    for (const spec of values["agent-model"]!) {
      const [name, b] = agentModel(spec);
      agentBackends[name] = b;
    }
    const change = { remove: values.remove!, say: values.say!, set: values.set! };
    console.log(`branching ${parentDir} at ${atSeconds} s: ${JSON.stringify(change)}, ${values.repeat} per arm`);
    const results = await runBranches({
      parentDir, atSeconds, change, repeat, control: !values["no-control"],
      backend: backendFor(values.backend!), agentBackends: Object.keys(agentBackends).length ? agentBackends : undefined,
    });
    const parent = readTraces(parentDir);
    for (const r of results) {
      const d = compareRuns(parent, readTraces(r.dir)).filter((x) => x.firstDifferentStep).map((x) => `${x.agent}@${x.firstDifferentStep}`);
      const a = JSON.parse(readFileSync(join(r.dir, "analysis.json"), "utf8")) as { diffusion?: { summary: { agents: number; reached: number; exact: number } } };
      const diff = a.diffusion ? `, reached ${a.diffusion.summary.reached}/${a.diffusion.summary.agents}, exact ${a.diffusion.summary.exact}` : "";
      console.log(`  ${r.arm} k${r.salt}: checkpoint ${r.checkpointSha256?.slice(0, 12)}${r.divergences?.length ? `, REPLAY DIVERGED ${JSON.stringify(r.divergences[0])}` : ""}${diff}; differs from the parent from ${d.length ? d.join(" ") : "nowhere"}`);
      console.log(`    ${r.dir}`);
    }
    return;
  }
  if (positionals[0] === "village" && positionals[1]) {
    const { scenario: base } = loadScenario(positionals[1], values.set);
    if (!base.wild) throw new Error(`${base.id} is not an open world: a village needs wild (docs/wild.md)`);
    if (!values.id) throw new Error("a village has a name: --id <name>");
    let id = values.id;
    if (values.copy) {
      const from = readVillage(id);
      if (!from) throw new Error(`there is no village ${id}`);
      id = makeCopy(from, values.copy, wholeNumber("--from", values.from ?? "", 2)).id;
    }
    if (values.add!.length) {
      const v = readVillage(id);
      if (!v) throw new Error(`there is no village ${id}`);
      for (const f of values.add!) arrive(v, JSON.parse(readFileSync(f, "utf8")));
      saveVillage(v);
    }
    if (values.days) {
      const backend = backendFor(values.backend!, values.adapter);
      peopleFirst(base, [backend]);
      if (backend instanceof OpenAiCompatibleBackend) await checkContext(backend.baseUrl, base.mind.promptChars, base.mind.think?.tokens);
      await liveOn({ base, id, days: wholeNumber("--days", values.days, 1), chapterDays: wholeNumber("--chapter", values.chapter!, 1), seed, world: values.world ?? "base", backend, label: values.backend!, pastStuck: values["past-stuck"] });
    }
    const v = readVillage(id);
    console.log(v ? [...villageLines(v), ...daysLines(villageDays(v))].join("\n") : `there is no village ${id} yet: --days <n> founds it`);
    return;
  }
  if (values.help || positionals[0] !== "run" || !positionals[1]) { console.log(USAGE); process.exit(values.help ? 0 : 2); }

  const { scenario, sha256 } = loadScenario(positionals[1], values.set);
  const backend = values.backend === "scripted" && scenario.course ? coursePolicy(withRuleSeed(scenario.course, seed))
    : values.backend === "scripted" && scenario.battery ? batteryPolicy(withBatterySeed(scenario.battery, seed), scenario.agents.map((a) => a.name)) : backendFor(values.backend!, values.adapter);
  const agentBackends: Record<string, LlmBackend> = {};
  for (const spec of values["agent-model"]!) {
    const [name, b] = agentModel(spec);
    if (!scenario.agents.some((a) => a.name === name)) throw new Error(`${name} is not one of the scenario's agents`);
    agentBackends[name] = b;
  }
  for (const spec of values["agent-adapter"]!) {
    const m = /^(\w+)=([A-Za-z0-9][A-Za-z0-9._-]*)$/.exec(spec);
    if (!m) throw new Error(`--agent-adapter is Name=adapter, not ${spec}`);
    if (!scenario.agents.some((a) => a.name === m[1])) throw new Error(`${m[1]} is not one of the scenario's agents`);
    if (agentBackends[m[1]]) throw new Error(`${m[1]} has both --agent-model and --agent-adapter`);
    agentBackends[m[1]] = openAi(env("LLM_MODEL"), env("LLM_BASE_URL"), m[2]);
  }
  for (const n of values["stand-in"]!) {
    if (!scenario.agents.some((a) => a.name === n)) throw new Error(`${n} is not one of the scenario's agents`);
    if (agentBackends[n]) throw new Error(`${n} has both a model of its own and --stand-in`);
    agentBackends[n] = helloPolicy({ standIn: true });
  }
  peopleFirst(scenario, [backend, ...Object.values(agentBackends)]);
  await checkServed([backend, ...Object.values(agentBackends)]);
  for (const b of [backend, ...Object.values(agentBackends)]) if (b instanceof OpenAiCompatibleBackend) await checkContext(b.baseUrl, scenario.mind.promptChars, scenario.mind.think?.tokens);
  console.log(`${scenario.id} (${values.setting}): ${scenario.agents.length} agents, ${backend.id}${Object.keys(agentBackends).length ? ` (${Object.entries(agentBackends).map(([n, b]) => `${n}: ${b.id}`).join(", ")})` : ""}, up to ${scenario.budget.seconds} s`);
  if (values.setting !== "minecraft" && values.setting !== "text") throw new Error(`--setting is minecraft or text, not ${values.setting}`);
  if (values.setting === "text" && scenario.humans.length) throw new Error("people join with a Minecraft client: humans need --setting minecraft");
  if (values.world && scenario.humans.length) throw new Error("a staged snapshot places only agents; run people without --world");
  if (values.setting === "text" && scenario.record) throw new Error("a text run has no bodies to record: record needs --setting minecraft");
  if (values.setting === "text" && (values.world || values.reset)) throw new Error("--world and --reset are Minecraft's; the text twin has no world to restore");
  const common = { scenario, scenarioSha256: sha256, backend, agentBackends: Object.keys(agentBackends).length ? agentBackends : undefined, label: values.backend!, seed };
  const { dir, summaries } = values.setting === "text"
    ? await runInText(common)
    : await runInMinecraft({ ...common, freshWorld: values.reset!, snapshot: values.world });
  for (const s of summaries)
    console.log(`  ${s.name}: ${s.steps} steps, actions ${JSON.stringify(s.actions)}, ${s.failedActions} failed, ${s.noDecision} without a decision, ${s.llmErrors} model errors, inventory ${JSON.stringify(s.finalInventory)}`);
  const j = judgeRun(dir);
  console.log(`  judge v${j.judgeVersion}: gifts ${pairs(j.gifts)}, conversation ${pairs(j.conversation)}, together ${pairs(j.copresence)}, commons ${JSON.stringify(j.commons)}, inequality ${j.inequality}`);
  if (j.teaching) console.log(`  teaching (${j.teaching.condition}, seed ${j.teaching.seed}): ${JSON.stringify(j.teaching.mean)}, chance ${j.teaching.chance}, shifted chance ${j.teaching.shiftedChance}`);
  if (j.economy) console.log(`  economy: ${JSON.stringify(j.economy)}`);
  const an = analyzeRun(dir);
  if (an.chain) console.log(`  chain (${an.chain.mode}, analysis): ${an.chain.links.map((l) => `${l.agent} ${l.score}`).join(" → ")}, chance ${an.chain.summary.chance}`);
  if (an.course) console.log(`  course (analysis): ${courseLine(an.course)}`);
  if (an.battery) console.log(`  battery (analysis): ${batteryLine(an.battery)}`);
  if (an.wild) for (const l of wildLines(an.wild)) console.log(`  ${l}`);
  if (an.mood) console.log(`  mood (analysis): ${an.mood.samples} samples, r ${an.mood.r ?? "–"}${an.mood.baseline ? `, shuffled pairs ${an.mood.baseline.mean} [${an.mood.baseline.low}, ${an.mood.baseline.high}]` : ""}`);
  console.log(`log: ${dir}`);
  console.log(`replay: file://${writeView(dir)}`);
}

main().catch((e) => { console.error((e as Error).message); process.exit(1); });
