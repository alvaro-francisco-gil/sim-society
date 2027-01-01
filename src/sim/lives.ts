/**
 * Lives across runs (docs/memory.md). A scenario with `lives: { id }` gives each of its agents a life,
 * `<id>/<name>`, kept in SIM_HOME/lives, never in the repo: what the agent keeps (its notebook, and the
 * mind's parts that ask to be kept: a memory stream, skills). A run starts each agent from its life and,
 * when it started from the life's head, saves where the agent ended as the new head.
 *
 *   SIM_HOME/lives/<id>/<name>/life.json         who, the head, and `runs`: every run it lived through
 *   SIM_HOME/lives/<id>/<name>/states/<sha>.json  each state, by the sha256 of its JSON
 *
 * Only a scenario's agents have lives; people in a run (`humans`) never do.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

export const Lives = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  /** Where each life starts: "head", where its last saved run left it; "fresh", an empty life (the
   *  control); or a run id, the state each life had when that run started (a rerun). Only a run that
   *  starts from the head is saved. */
  start: z.string().regex(/^(head|fresh|[A-Za-z0-9_.-]+)$/).default("head"),
  /** The agents who have a life; all of the scenario's when absent. */
  agents: z.array(z.string()).min(1).optional(),
});
export type Lives = z.infer<typeof Lives>;

/** What a life keeps of an agent. */
export interface LifeState {
  notebook?: { notes: string[]; lost: number };
  /** The mind's parts' states, by part name (src/agent/mind.ts). */
  mind?: Record<string, unknown>;
}

/** One run a life lived through. */
export interface LifeRun {
  runId: string; scenarioId: string; setting: string; startedAt: string; endedAt: string;
  /** sha256 of the state the run started from (null: a new life) and ended with. */
  start: string | null; end: string;
}

/** life.json: the life's name, its head state, and its history, `runs`, oldest first. */
export interface LifeFile { life: string; lives: string; agent: string; head: string | null; runs: LifeRun[] }

/** What the manifest records per agent with a life, under `lives.agents`. */
export interface LifeStart {
  life: string;
  /** Runs this life lived before this one (0: its first). */
  age: number;
  /** sha256 of the state the agent started from; null for a new or fresh life. */
  startSha: string | null;
}

export function livesProblems(l: Lives, agents: string[], humans: string[]): string[] {
  const out: string[] = [];
  for (const n of l.agents ?? []) {
    if (humans.includes(n)) out.push(`${n} is a person: people never get a life`);
    else if (!agents.includes(n)) out.push(`${n} is not one of the agents`);
  }
  return out;
}

export function stateSha(s: LifeState): string {
  return createHash("sha256").update(JSON.stringify(s)).digest("hex");
}

function writeAtomic(path: string, text: string): void {
  writeFileSync(`${path}.tmp`, text);
  renameSync(`${path}.tmp`, path);
}

/** The lives of one run's agents: read at the start, saved at the end. */
export class RunLives {
  readonly starts: Record<string, LifeStart> = {};
  private states = new Map<string, LifeState>();
  readonly saves: boolean;

  /** livesDir: SIM_HOME/lives. runsDir: where a run named as `start` has its manifest. */
  constructor(readonly config: Lives, agents: string[], private livesDir: string, runsDir: string) {
    this.saves = config.start === "head";
    const from = config.start === "head" || config.start === "fresh" ? undefined : startsOf(join(runsDir, config.start, "manifest.json"), config.start);
    for (const agent of config.agents ?? agents) {
      const life = `${config.id}/${agent}`;
      const file = this.read(agent);
      if (from && !from[agent]) throw new Error(`${agent} had no life in run ${config.start}`);
      const start: LifeStart = from ? { ...from[agent], life } : config.start === "fresh" ? { life, age: 0, startSha: null } : { life, age: file?.runs.length ?? 0, startSha: file?.head ?? null };
      if (start.startSha) this.states.set(agent, JSON.parse(readFileSync(join(this.dir(agent), "states", `${start.startSha}.json`), "utf8")) as LifeState);
      this.starts[agent] = start;
    }
  }

  private dir(agent: string): string { return join(this.livesDir, this.config.id, agent); }
  private read(agent: string): LifeFile | undefined {
    const p = join(this.dir(agent), "life.json");
    return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) as LifeFile : undefined;
  }

  has(agent: string): boolean { return agent in this.starts; }
  /** The state the agent starts from; undefined for a new or fresh life. */
  state(agent: string): LifeState | undefined { return this.states.get(agent); }

  /** For the manifest. */
  manifest(): { id: string; start: string; saves: boolean; agents: Record<string, LifeStart> } {
    return { id: this.config.id, start: this.config.start, saves: this.saves, agents: this.starts };
  }

  /** Writes each agent's end state, and moves its life's head there when this run started from the
   *  head and nobody moved it meanwhile. Saved again later in the same run, the later state takes its place.
   *  Returns what happened per agent, for the log. */
  save(run: Omit<LifeRun, "start" | "end">, ends: Record<string, LifeState>): { agent: string; end: string; saved: boolean; why?: string }[] {
    return Object.entries(ends).filter(([a]) => this.has(a)).map(([agent, state]) => {
      const end = stateSha(state);
      if (!this.saves) return { agent, end, saved: false, why: `started from ${this.config.start}` };
      const dir = this.dir(agent);
      mkdirSync(join(dir, "states"), { recursive: true });
      writeAtomic(join(dir, "states", `${end}.json`), JSON.stringify(state, null, 2) + "\n");
      const file: LifeFile = this.read(agent) ?? { life: this.starts[agent].life, lives: this.config.id, agent, head: null, runs: [] };
      const start = this.starts[agent].startSha, last = file.runs.at(-1);
      if (last?.runId === run.runId && file.head === last.end) { file.runs.pop(); file.head = start; }
      if (file.head !== start) return { agent, end, saved: false, why: `another run moved the life to ${file.head} meanwhile; this end state is kept in states/ but is not the head` };
      file.runs.push({ ...run, start, end });
      file.head = end;
      writeAtomic(join(dir, "life.json"), JSON.stringify(file, null, 2) + "\n");
      return { agent, end, saved: true };
    });
  }
}

/** The lives' starts recorded in a run's manifest. */
function startsOf(manifestPath: string, runId: string): Record<string, LifeStart> {
  if (!existsSync(manifestPath)) throw new Error(`lives.start names run ${runId}, which is not in the runs folder`);
  const m = JSON.parse(readFileSync(manifestPath, "utf8")) as { lives?: { agents: Record<string, LifeStart> } };
  if (!m.lives) throw new Error(`run ${runId} had no lives`);
  return m.lives.agents;
}

/** Every life under SIM_HOME/lives/<id>, with its history: the population view's way in. */
export function readLives(livesDir: string, id: string): LifeFile[] {
  const dir = join(livesDir, id);
  if (!existsSync(dir)) return [];
  return readdirSync(dir).sort().map((a) => join(dir, a, "life.json")).filter((p) => existsSync(p)).map((p) => JSON.parse(readFileSync(p, "utf8")) as LifeFile);
}
