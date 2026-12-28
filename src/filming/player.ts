/** Plays a tape to one Minecraft client as if it were the server, at the run's own pace or skipping ahead, with a camera that is put where it is told. */
import minecraftData from "minecraft-data";
import protocol from "minecraft-protocol";
import type { Stand } from "./camera.js";
import { VERSION, read } from "./packets.js";
import type { Frame } from "./tape.js";

/** The recorder's own affairs, and what would lie over the picture. */
const HIDE = new Set(["position", "abilities", "camera", "respawn", "update_health", "experience", "set_title_text", "set_title_subtitle", "set_title_time", "action_bar", "boss_bar", "system_chat",
  "player_chat", "profileless_chat", "open_window", "teams", "scoreboard_objective", "scoreboard_display_objective", "scoreboard_score", "start_configuration", "select_known_packs", "store_cookie", "cookie_request", "player_remove"]);
const EYE = 1.62, SPECTATOR = 3, NIGHT_VISION = 15;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Viewer { state: string; write(name: string, params: object): void; writeRaw(b: Buffer): void; once(e: string, f: (...a: any[]) => void): void; on(e: string, f: (...a: any[]) => void): void; removeAllListeners(e: string): void }
interface Server { on(e: string, f: (c: Viewer) => void): void; close(): void; socketServer: { address(): { port: number } } }

/** A shirt each on the film alone, as the game gives several people one face; what a run dresses someone in goes over it. */
const SHIRTS = [0xd9622b, 0x2f6fbf, 0xe3b92c, 0x9a4bb8, 0xf2f2ee, 0xd64f7f, 0x2aa198, 0x6b4a2f, 0x4f9a3a], CHEST = 4;
const LEATHER = minecraftData(VERSION).itemsByName.leather_chestplate.id;
const team = (name: string) => `cam_${name}`.slice(0, 16);
const text = (value: string) => ({ type: "string", value });

export class Player {
  private viewer?: Viewer;
  private next = 0;
  private gone = false;
  private ids = new Map<string, string>();
  private constructor(private server: Server, private frames: readonly Frame[], private people: readonly string[]) {}

  static async open(frames: readonly Frame[], people: readonly string[]): Promise<Player> {
    const server = (protocol as unknown as { createServer(o: object): Server }).createServer({ host: "127.0.0.1", port: 0, version: VERSION, "online-mode": false, registryCodec: {}, maxPlayers: 1, hideErrors: true });
    const p = new Player(server, frames, people), setup = frames.filter((f) => f.phase === "configuration" && !HIDE.has(f.name));
    server.on("login", (c) => {
      c.on("end", () => { p.gone = true; });
      c.removeAllListeners("login_acknowledged"); // the library would send its own idea of the game's registries
      c.once("login_acknowledged", () => {
        c.state = "configuration";
        for (const f of setup) c.writeRaw(f.bytes);
        c.once("finish_configuration", () => { c.state = "play"; p.start(c); });
        c.write("finish_configuration", {});
      });
    });
    for (let i = 0; !server.socketServer?.address()?.port; i++) { if (i > 50) throw new Error("the tape's server did not open"); await sleep(50); }
    return p;
  }

  get port(): number { return this.server.socketServer.address().port; }
  get joined(): boolean { return !!this.viewer; }

  private start(c: Viewer): void {
    this.viewer = c;
    // The scene as the recorder first saw it, then the viewer as a spectator who sees in the dark, with no names over heads.
    const login = this.frames.findIndex((f) => f.phase === "play" && f.name === "login");
    this.next = login;
    this.skipTo(this.frames.find((f) => f.phase === "play" && f.name === "spawn_entity")?.t ?? this.frames[login].t);
    c.write("game_state_change", { reason: "change_game_mode", gameMode: SPECTATOR });
    for (const n of this.people) this.name(n, false, 0);
  }

  private send(until: number): void {
    if (this.gone) throw new Error("the camera's game left: see game.log in SIM_HOME/film");
    for (; this.next < this.frames.length && this.frames[this.next].t <= until; this.next++) {
      const f = this.frames[this.next];
      if (f.phase === "play" && !HIDE.has(f.name)) this.viewer!.writeRaw(f.bytes);
      if (f.name === "player_info") for (const d of read("play", f.bytes).data) if (d.player?.name) this.ids.set(d.uuid, d.player.name);
      if (f.name === "spawn_entity") this.dress(f);
    }
  }

  private dress(f: Frame): void {
    const { entityId, objectUUID } = read("play", f.bytes), i = this.people.indexOf(this.ids.get(objectUUID) ?? "");
    if (i < 0) return;
    const item = { itemCount: 1, itemId: LEATHER, addedComponentCount: 1, removedComponentCount: 0, components: [{ type: "dyed_color", data: { color: SHIRTS[i % SHIRTS.length], showTooltip: false } }], removeComponents: [] };
    this.viewer!.write("entity_equipment", { entityId, equipments: [{ slot: CHEST, item }] });
  }

  /** Everything up to a moment, at once. */
  skipTo(t: number): void { this.send(t); }

  /** From one moment to another as it went; `during` hears of each instant. */
  async play(from: number, until: number, during: (t: number) => void = () => {}): Promise<void> {
    for (const t0 = Date.now(); ; await sleep(20)) {
      const t = Math.min(until, from + Date.now() - t0);
      this.send(t); during(t);
      if (t >= until) return;
    }
  }

  /** Whether someone's name floats over their head. */
  name(who: string, shown: boolean, mode = 2): void {
    this.viewer!.write("teams", { team: team(who), mode, name: text(""), friendlyFire: 0, nameTagVisibility: shown ? "always" : "never", collisionRule: "never", formatting: 21, prefix: text(""), suffix: text(""), ...(mode === 0 ? { players: [who] } : {}) });
  }

  look(entity: number, s: Stand): void {
    this.viewer!.write("position", { x: s.from.x, y: s.from.y - EYE, z: s.from.z, yaw: s.yaw, pitch: s.pitch, flags: {}, teleportId: 1 });
    this.viewer!.write("entity_effect", { entityId: entity, effectId: NIGHT_VISION, amplifier: 0, duration: -1, flags: 0 });
  }

  close(): void { this.server.close(); }
}

