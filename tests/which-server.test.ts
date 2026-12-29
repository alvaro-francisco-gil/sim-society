import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { holdPlaying, playing, roomToPlay } from "../src/sim/playing.js";
import { holdVillage } from "../src/sim/village-run.js";
import { here } from "../src/world/minecraft/which.js";

let home: string;
beforeEach(() => { home = mkdtempSync(join(tmpdir(), "servers-")); vi.stubEnv("SIM_HOME", home); vi.stubEnv("SIM_SERVER", ""); vi.stubEnv("SIM_LIVE", "/ram"); });
afterEach(() => vi.unstubAllEnvs());

describe("which research server", () => {
  it("is the first without a word, as it was when there was one", () => {
    expect(here()).toEqual({ slot: 1, container: "sim-society-mc", data: join(home, "minecraft"), live: "/ram/minecraft", lock: join(home, "server.lock"), port: 25565, rconPort: 25575, packPort: 25580 });
  });

  it("gives each its own container, world, ports and lock, whatever .env says of the first's", () => {
    vi.stubEnv("MINECRAFT_PORT", "30000");
    const all = ["1", "2", "3", "9"].map((n) => { vi.stubEnv("SIM_SERVER", n); return here(); });
    for (const k of ["container", "data", "live", "lock"] as const) expect(new Set(all.map((w) => w[k])).size).toBe(4);
    // 25566 is the play world's, 25567 the gateway's.
    expect(new Set([25566, 25567, ...all.flatMap((w) => [w.port, w.rconPort, w.packPort])]).size).toBe(14);
  });

  it("refuses a server that is no number", () => {
    for (const n of ["0", "10", "two"]) { vi.stubEnv("SIM_SERVER", n); expect(() => here()).toThrow(/SIM_SERVER/); }
  });
});

describe("a game for people", () => {
  it("does not open without the memory for it, and says what is using it", () => {
    expect(() => roomToPlay(() => "MemTotal: 32000000 kB\nMemAvailable:    3072000 kB\n")).toThrow(/3000 MB free of the 6000.*Using the most: .+ GB/);
    roomToPlay(() => "MemAvailable:    9216000 kB\n");
    vi.stubEnv("SIM_PEOPLE_RAM_MB", "2000");
    roomToPlay(() => "MemAvailable:    3072000 kB\n");
  });
});

describe("how long the server and a body wait for each other", () => {
  it("is the same on both sides", () => {
    const read = (f: string) => readFileSync(resolve(import.meta.dirname, "..", f), "utf8");
    const server = /playerconnection\.keepalive=(\d+)/.exec(read("infra/minecraft/compose.yml"))![1];
    expect(Number(/PATIENCE_MS = ([\d_]+)/.exec(read("src/world/minecraft/body.ts"))![1].replace(/_/g, ""))).toBe(Number(server) * 1000);
  });
});

describe("a village", () => {
  it("is lived by one run at a time, and one left by a dead run can be lived again", () => {
    const release = holdVillage("ours");
    expect(() => holdVillage("ours")).toThrow(/already/);
    holdVillage("other")();
    release();
    writeFileSync(join(home, "villages", "ours.lock"), "999999999");
    holdVillage("ours")();
    expect(existsSync(join(home, "villages", "ours.lock"))).toBe(false);
  });
});

describe("pnpm mc:with", () => {
  const script = resolve(import.meta.dirname, "../scripts/with-server.sh");
  const say = ["sh", "-c", "echo on $SIM_SERVER; exit 7"];
  const base = (more: Record<string, string> = {}) => { const e: NodeJS.ProcessEnv = { ...process.env, SIM_HOME: home, ...more }; if (!more.SIM_SERVER) delete e.SIM_SERVER; return e; };

  it("runs on the first when it is free, and passes on how the command ended", () => {
    const r = spawnSync("sh", [script, ...say], { env: base(), encoding: "utf8" });
    expect([r.stdout.trim(), r.status]).toEqual(["on 1", 7]);
  });

  it("waits rather than start a second one without the RAM for it", async () => {
    const holder = spawn("flock", [join(home, "server.lock"), "sleep", "1.5"], { stdio: "ignore" });
    await new Promise((r) => setTimeout(r, 300));
    const r = spawnSync("sh", [script, ...say], { env: base({ SIM_SERVER_RAM_MB: "99999999" }), encoding: "utf8" });
    expect(r.stderr).toMatch(/waiting for a research server; server 2 needs/);
    expect(r.stdout.trim()).toBe("on 1");
    holder.kill();
  }, 20_000);

  it("asks for more RAM while people play, and not for a run that died with its note", async () => {
    const ask = async () => {
      const holder = spawn("flock", [join(home, "server.lock"), "sleep", "1.5"], { stdio: "ignore" });
      await new Promise((r) => setTimeout(r, 300));
      const r = spawnSync("sh", [script, ...say], { env: base({ SIM_SERVER_RAM_MB: "90000000" }), encoding: "utf8" });
      holder.kill();
      return /server 2 needs (\d+)/.exec(r.stderr)?.[1];
    };
    const done = holdPlaying(home);
    expect(playing(home)).toEqual([process.pid]);
    expect(await ask()).toBe("90002000");
    done();
    writeFileSync(join(home, "playing", "999999999"), "");
    expect(playing(home)).toEqual([]);
    expect(await ask()).toBe("90000000");
  }, 20_000);
});
