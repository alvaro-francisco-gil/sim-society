import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { loadEnv, simHome } from "../env.js";
import { DatasetInfo, GenerationConfig, buildDataset } from "./data.js";
import { GenerationFile, adapterDir, adapterRecord, adapterSha256, generationDir, runAdapters } from "./lineage.js";

loadEnv();

const USAGE = `usage: pnpm gen data <generation.json>      the training set: the selected steps of the generation's runs
       pnpm gen train <generation.json>     a LoRA adapter on it, under the GPU lock (train/, uv)
       pnpm gen lineage <run-id|adapter>    the generations behind a run or an adapter

A generation file: docs/generations.md. The adapter is served with VLLM_LORA (infra/models/serve-vllm.sh)
and used with pnpm sim run ... --adapter <name> or --agent-adapter Name=<name>.`;

const repo = resolve(import.meta.dirname, "..", "..");
const runDir = (id: string): string => (id.includes("/") ? id : join(simHome(), "runs", id));
const loadConfig = (file: string): GenerationConfig => GenerationConfig.parse(JSON.parse(readFileSync(file, "utf8")));

async function main(): Promise<void> {
  const [cmd, arg] = process.argv.slice(2);
  if (!arg) { console.log(USAGE); process.exit(2); }
  if (cmd === "data") {
    const cfg = loadConfig(arg);
    const info = await buildDataset(cfg, runDir, generationDir(cfg.name));
    for (const r of info.runs)
      console.log(`  ${r.run}: ${r.selected} steps of ${r.agents.join(", ") || "nobody"}; replayed ${r.replayed} of ${r.calls} calls${r.mismatched ? `, ${r.mismatched} prompts differ from the run's (the code changed since): left out` : ""}`);
    console.log(`${info.examples} examples, sha256 ${info.sha256.slice(0, 16)}: ${join(generationDir(cfg.name), "dataset.jsonl")}`);
    return;
  }
  if (cmd === "train") {
    const cfg = loadConfig(arg), dir = generationDir(cfg.name), out = adapterDir(cfg.name);
    const infoFile = join(dir, "dataset.json");
    if (!existsSync(infoFile)) throw new Error(`no data set for ${cfg.name}: pnpm gen data ${arg} first`);
    const info = JSON.parse(readFileSync(infoFile, "utf8")) as DatasetInfo;
    if (!info.examples) throw new Error(`the data set of ${cfg.name} is empty`);
    const t = cfg.train;
    const args = [join(simHome(), "gpu.lock"), "uv", "run", "--project", join(repo, "train"), "python", join(repo, "train", "lora.py"),
      "--data", join(dir, "dataset.jsonl"), "--out", out, "--base", t.base, "--rank", String(t.rank), "--alpha", String(t.alpha),
      "--steps", String(t.steps), "--lr", String(t.lr), "--grad-accum", String(t.gradAccum),
      "--max-len", String(t.maxLen), "--seed", String(t.seed)];
    console.log(`training ${cfg.name} on ${info.examples} examples (waits for the GPU lock)`);
    const r = spawnSync("flock", args, { stdio: "inherit" });
    if (r.status !== 0) throw new Error(`training failed (exit ${r.status})`);
    const metrics = JSON.parse(readFileSync(join(out, "train.json"), "utf8")) as Record<string, unknown>;
    const parents = [...new Set(info.runs.flatMap((x) => runAdapters(runDir(x.run))))];
    const g: GenerationFile = {
      name: cfg.name, base: t.base, adapterSha256: adapterSha256(out),
      dataset: { sha256: info.sha256, examples: info.examples, rule: info.rule, runs: info.runs }, parents, train: t, metrics,
      trainedAt: new Date().toISOString(),
    };
    writeFileSync(join(out, "generation.json"), JSON.stringify(g, null, 2) + "\n");
    console.log(`adapter ${cfg.name} (${g.adapterSha256.slice(0, 16)}): ${out}\nserve it: VLLM_LORA="${cfg.name}=${out}" pnpm model:serve`);
    return;
  }
  if (cmd === "lineage") {
    const seen = new Set<string>();
    const show = (adapters: string[], depth: number): void => {
      for (const a of adapters) {
        const rec = adapterRecord(a);
        console.log(`${"  ".repeat(depth)}${a} (${rec.sha256.slice(0, 12)}, data ${rec.datasetSha256.slice(0, 12)}) trained on ${rec.runs.join(", ")}`);
        if (seen.has(a)) continue;
        seen.add(a);
        show(rec.parents, depth + 1);
      }
    };
    const isRun = existsSync(join(runDir(arg), "manifest.json"));
    if (isRun) console.log(`${arg} thought with ${runAdapters(runDir(arg)).join(", ") || "the base model"}`);
    show(isRun ? runAdapters(runDir(arg)) : [arg], isRun ? 1 : 0);
    return;
  }
  console.log(USAGE);
  process.exit(2);
}

main().catch((e) => { console.error((e as Error).message); process.exit(1); });
