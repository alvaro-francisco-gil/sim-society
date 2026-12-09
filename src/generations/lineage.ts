/**
 * Where a generation's weights came from. A generation's folder (SIM_HOME/generations/<name>) holds
 * its data set and its adapter; adapter/generation.json says what it was trained on. A run that
 * thinks with the adapter records it in its manifest, so a lineage can be followed: run → adapter →
 * the runs it was trained on → the adapters those runs thought with, and so on.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { simHome } from "../env.js";
import type { DatasetInfo, GenerationConfig } from "./data.js";

export const generationsDir = (): string => join(simHome(), "generations");
export const generationDir = (name: string): string => join(generationsDir(), name);
export const adapterDir = (name: string): string => join(generationDir(name), "adapter");

/** adapter/generation.json: written when the adapter is trained. */
export interface GenerationFile {
  name: string;
  base: string;
  /** The adapter's files' hash (adapterSha256), so a manifest names exactly these weights. */
  adapterSha256: string;
  dataset: Pick<DatasetInfo, "sha256" | "examples" | "rule" | "runs">;
  /** The adapters the training runs thought with: the generation before this one. */
  parents: string[];
  train: GenerationConfig["train"];
  /** What training measured: losses, peak GPU memory, time (train/lora.py). */
  metrics: Record<string, unknown>;
  trainedAt: string;
}

/** What a run's manifest says about an adapter one of its agents thought with. */
export interface AdapterRecord { name: string; sha256: string; base: string; datasetSha256: string; runs: string[]; parents: string[] }

/** The hash of an adapter's weights and config, in file-name order (generation.json is left out). */
export function adapterSha256(dir: string): string {
  const h = createHash("sha256");
  for (const f of readdirSync(dir).filter((f) => f.startsWith("adapter_")).sort()) h.update(f).update(readFileSync(join(dir, f)));
  return h.digest("hex");
}

/** Reads a trained adapter and checks its weights are the ones its generation.json names. */
export function adapterRecord(name: string, dir = adapterDir(name)): AdapterRecord {
  const file = join(dir, "generation.json");
  if (!existsSync(file)) throw new Error(`no trained adapter ${name}: ${file} is missing (pnpm gen train)`);
  const g = JSON.parse(readFileSync(file, "utf8")) as GenerationFile;
  const sha256 = adapterSha256(dir);
  if (sha256 !== g.adapterSha256) throw new Error(`adapter ${name} changed since it was trained (${sha256.slice(0, 12)} is not ${g.adapterSha256.slice(0, 12)})`);
  return { name: g.name, sha256, base: g.base, datasetSha256: g.dataset.sha256, runs: g.dataset.runs.map((r) => r.run), parents: g.parents };
}

/** The adapters a run's agents thought with, from its manifest (none for the base model). */
export function runAdapters(runDir: string): string[] {
  const m = JSON.parse(readFileSync(join(runDir, "manifest.json"), "utf8")) as { adapters?: Record<string, AdapterRecord> };
  return [...new Set(Object.values(m.adapters ?? {}).map((a) => a.name))];
}
