import { type ChildProcess, spawn } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const SCRIPT = resolve("infra/models/serve-vllm.sh");

/** A SIM_HOME of its own and a fake vllm on PATH that says it served and exits: no GPU touched. */
function sandbox() {
  const d = mkdtempSync(join(tmpdir(), "serve-vllm-"));
  const bin = join(d, "bin"), home = join(d, "sim");
  mkdirSync(bin);
  writeFileSync(join(bin, "vllm"), "#!/bin/sh\necho \"served $2\"\nsleep \"${FAKE_SERVE_SECONDS:-0}\"\n");
  chmodSync(join(bin, "vllm"), 0o755);
  mkdirSync(home);
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, SIM_HOME: home, SIM_GPU_LOCK_HELD: "", HEAVY_JOB: "1" }; // HEAVY_JOB: the RAM was already waited for
  const lock = join(home, "gpu.lock");
  /** Another job holding the lock, in a process group of its own so it can be ended whole. */
  const hold = async () => {
    const h = spawn("flock", [lock, "sleep", "30"], { detached: true });
    holders.push(h);
    await new Promise((r) => setTimeout(r, 300));
    return () => process.kill(-h.pid!);
  };
  return { env, lock, hold };
}

/** Runs a command to its end, or reports it still running after ms. */
function run(cmd: string, args: string[], env: NodeJS.ProcessEnv, ms = 5000): Promise<{ out: string; err: string; done: boolean; child: ChildProcess }> {
  return new Promise((ok) => {
    const child = spawn(cmd, args, { env });
    let out = "", err = "";
    child.stdout.on("data", (b) => (out += b));
    child.stderr.on("data", (b) => (err += b));
    const t = setTimeout(() => ok({ out, err, done: false, child }), ms);
    child.on("exit", () => { clearTimeout(t); ok({ out, err, done: true, child }); });
  });
}

const holders: ChildProcess[] = [];
afterEach(() => { for (const h of holders.splice(0)) try { process.kill(-h.pid!); } catch { /* ended */ } });

describe("serve-vllm.sh and gpu.lock", () => {
  it("takes SIM_HOME's gpu.lock itself while it serves", async () => {
    const s = sandbox();
    const r = await run("sh", ["-c", `sh ${SCRIPT} & sleep 0.5; flock -n ${s.lock} true && echo free || echo held; wait; flock -n ${s.lock} true && echo "free after"`], { ...s.env, FAKE_SERVE_SECONDS: "1" });
    expect(r.done).toBe(true);
    expect(r.out).toMatch(/served Qwen\/Qwen3-4B-AWQ\s+held\s+free after/);
  });

  it("serves under a parent's flock on the same lock instead of waiting on it forever", async () => {
    const s = sandbox();
    const r = await run("flock", [s.lock, "sh", SCRIPT], s.env);
    expect(r).toMatchObject({ done: true });
    expect(r.out).toContain("served Qwen/Qwen3-4B-AWQ");
  });

  it("waits, and says so, while another job holds the lock", async () => {
    const s = sandbox();
    const release = await s.hold();
    const r = await run("sh", [SCRIPT], s.env, 1500);
    expect(r.done).toBe(false);
    expect(r.err).toContain("gpu.lock is held: waiting for it");
    release();
    const end = await new Promise<string>((ok) => { let out = ""; r.child.stdout!.on("data", (b) => (out += b)); r.child.on("exit", () => ok(out)); });
    expect(end).toContain("served");
  });

  it("serves beside a holder when told the lock is already held for it (a second model family)", async () => {
    const s = sandbox();
    await s.hold();
    const r = await run("sh", [SCRIPT], { ...s.env, SIM_GPU_LOCK_HELD: "1", LLM_MODEL: "AMead10/Llama-3.2-3B-Instruct-AWQ" });
    expect(r.done).toBe(true);
    expect(r.out).toContain("served AMead10/Llama-3.2-3B-Instruct-AWQ");
  });

  it("goes through heavy-job where it is installed", async () => {
    const s = sandbox();
    const fake = join(s.env.PATH.split(":")[0], "heavy-job");
    writeFileSync(fake, "#!/bin/sh\necho \"asked $*\" | cut -d- -f1-7\nwhile [ \"$1\" != -- ]; do shift; done\nshift\nexec \"$@\"\n");
    chmodSync(fake, 0o755);
    const r = await run("sh", [SCRIPT], s.env);
    expect(r.out).toContain("asked --name vllm --mem 5");
    expect(r.out).toContain("served Qwen/Qwen3-4B-AWQ");
  });
});
