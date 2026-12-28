/**
 * The camera's own screen and game: a hidden display on the GPU (sway with no monitor, an X server in it), the
 * Minecraft client Álvaro installed with Prism Launcher, joined to the server that plays a tape (player.ts),
 * and ffmpeg recording it. It reads Prism's game files and no account.
 */
import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { FOV } from "./camera.js";
import { VERSION } from "./packets.js";
import { CAMERA } from "./tape.js";

const DISPLAY = ":77", SIZE = "1920x1080";
const PRISM = join(homedir(), ".local/share/PrismLauncher");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function until(what: string, ms: number, test: () => boolean): Promise<void> {
  for (const t0 = Date.now(); !test(); await sleep(300)) if (Date.now() - t0 > ms) throw new Error(`${what} not after ${ms / 1000} s`);
}

interface Library { name: string; rules?: { action: string; os?: { name: string } }[] }

function classpath(): string {
  const libraries = ["org.lwjgl3/3.3.3", `net.minecraft/${VERSION}`].flatMap((f) => {
    const path = join(PRISM, "meta", `${f}.json`);
    if (!existsSync(path)) throw new Error(`no ${path}: open a Minecraft ${VERSION} instance once in Prism Launcher`);
    return (JSON.parse(readFileSync(path, "utf8")) as { libraries: Library[] }).libraries;
  });
  const here = (l: Library) => (l.rules ?? [{ action: "allow" }]).reduce((yes, r) => (!r.os || ["linux", "linux-x86_64"].includes(r.os.name) ? r.action === "allow" : yes), false);
  const jars = libraries.filter(here).map((l) => { const [g, a, v, c] = l.name.split(":"); return join(PRISM, "libraries", ...g.split("."), a, v, `${a}-${v}${c ? `-${c}` : ""}.jar`); });
  return [...jars, join(PRISM, "libraries/com/mojang/minecraft", VERSION, `minecraft-${VERSION}-client.jar`)].join(":");
}

const OPTIONS = { version: 3955, renderDistance: 8, simulationDistance: 5, maxFps: 60, enableVsync: false, guiScale: 2, gamma: 1, graphicsMode: 0, chatVisibility: 2, narrator: 0,
  soundCategory_master: 0, pauseOnLostFocus: false, skipMultiplayerWarning: true, onboardAccessibility: false, tutorialStep: "none", joinedFirstServer: true, bobView: false, fovEffectScale: 0, fov: (FOV - 70) / 40 };

/** The NVIDIA card's render node, when there is one: a second card would draw in software. */
function renderNode(): string | undefined {
  const n = readdirSync("/dev/dri").filter((d) => d.startsWith("renderD")).find((d) => readFileSync(`/sys/class/drm/${d}/device/vendor`, "utf8").trim() === "0x10de");
  return n && `/dev/dri/${n}`;
}

/** What the game needs on the card, in MB; with less it dies on the way up, or the picture comes torn. */
const CARD_MB = 1500;
function roomOnCard(): void {
  let free: number;
  try { free = Number(execFileSync("nvidia-smi", ["--query-gpu=memory.free", "--format=csv,noheader,nounits"], { encoding: "utf8" }).split("\n")[0]); } catch { return; } // no NVIDIA card: the game says so itself
  if (free < CARD_MB) throw new Error(`the graphics card has ${free} MB free and filming needs ${CARD_MB}: film when it is freer (pnpm gpu:status shows who has it); the recording keeps`);
}

export class Screen {
  private running: ChildProcess[] = [];
  private constructor(private dir: string) {}

  /** `opening` is handed the screen before anything runs on it, so a stop on the way can end it. */
  static async open(home: string, port: number, joined: () => boolean, opening: (s: Screen) => void): Promise<Screen> {
    const s = new Screen(join(home, "film")), runtime = join(s.dir, "runtime"), game = join(s.dir, "game");
    if (existsSync(`/tmp/.X11-unix/X${DISPLAY.slice(1)}`)) throw new Error(`the camera's screen ${DISPLAY} is already open: another film is being made`);
    roomOnCard();
    rmSync(runtime, { recursive: true, force: true });
    mkdirSync(runtime, { recursive: true, mode: 0o700 }); mkdirSync(game, { recursive: true });
    writeFileSync(join(game, "options.txt"), Object.entries(OPTIONS).map(([k, v]) => `${k}:${v}`).join("\n") + "\n");
    const conf = join(s.dir, "sway.conf");
    writeFileSync(conf, `output HEADLESS-1 resolution ${SIZE}\ndefault_border none\n`);
    const node = renderNode();
    opening(s);
    try {
      s.start("sway", ["--unsupported-gpu", "-c", conf], { XDG_RUNTIME_DIR: runtime, WLR_BACKENDS: "headless", WLR_LIBINPUT_NO_DEVICES: "1", ...(node ? { WLR_RENDER_DRM_DEVICE: node } : {}) });
      const socket = () => readdirSync(runtime).find((f) => /^wayland-\d+$/.test(f));
      await until("the hidden screen opened", 15_000, () => !!socket());
      s.start("Xwayland", [DISPLAY, "-geometry", SIZE, "-fullscreen", "-noreset", "-nolisten", "tcp"], { XDG_RUNTIME_DIR: runtime, WAYLAND_DISPLAY: socket()! });
      await until("its X server started", 15_000, () => existsSync(`/tmp/.X11-unix/X${DISPLAY.slice(1)}`));
      s.start("java", ["-Xmx1800M", "-cp", classpath(), "net.minecraft.client.main.Main", "--username", CAMERA, "--version", VERSION, "--gameDir", game, "--assetsDir", join(PRISM, "assets"),
        "--assetIndex", "17", "--uuid", "00000000000030008000000000000001", "--accessToken", "0", "--userType", "legacy", "--versionType", "release",
        "--width", SIZE.split("x")[0], "--height", SIZE.split("x")[1], "--quickPlayMultiplayer", `localhost:${port}`], { DISPLAY, WAYLAND_DISPLAY: "", XDG_SESSION_TYPE: "x11" }, game);
      await until("the camera joined the server", 120_000, () => { s.check(); return joined(); });
    } catch (e) { await s.close(); throw e; }
    return s;
  }

  private start(cmd: string, args: string[], env: NodeJS.ProcessEnv, cwd = this.dir): ChildProcess {
    const log = openSync(join(this.dir, `${cmd}.log`), "w"), p = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: ["ignore", log, log] });
    p.on("error", (e) => console.error(`${cmd}: ${e.message}`));
    this.running.push(p);
    return p;
  }

  check(): void {
    const gone = this.running.find((p) => p.exitCode !== null || p.signalCode !== null);
    if (gone) throw new Error(`${gone.spawnfile} stopped: see its log in ${this.dir}`);
  }

  /** On the processor: the card's encoder ran out of memory beside a model server (2026-12-28). Records the screen until the returned function is called. */
  record(out: string): () => Promise<void> {
    const p = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "x11grab", "-framerate", "30", "-video_size", SIZE, "-draw_mouse", "0", "-i", DISPLAY,
      "-c:v", "libx264", "-preset", "ultrafast", "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out], { stdio: ["pipe", "inherit", "inherit"] });
    const ended = new Promise<number | null>((r) => p.once("exit", r));
    return async () => { p.stdin!.end("q"); const code = await ended; if (code !== 0) throw new Error(`ffmpeg ended with ${code}`); };
  }


  /** Ends everything at once, for a process that is being stopped. */
  kill(): void { for (const p of this.running) p.kill(); }

  async close(): Promise<void> {
    for (const p of this.running.reverse()) {
      if (p.exitCode !== null || p.signalCode !== null) continue;
      const ended = new Promise((r) => p.once("exit", r));
      p.kill();
      await Promise.race([ended, sleep(5000).then(() => p.kill("SIGKILL"))]);
    }
  }
}
