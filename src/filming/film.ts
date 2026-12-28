/** Films a recorded run (docs/videos.md, "Footage"): its tape is played to a real Minecraft client, and still cameras watch the talk worth seeing. */
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { simHome } from "../env.js";
import type { RunEvent } from "../sim/log.js";
import { onStop } from "../sim/on-stop.js";
import { SPEECH_CHARS_PER_SECOND, recordedScenario } from "../sim/scenario.js";
import { type Moment, type Stand, type Subject, shown, stand } from "./camera.js";
import type { Line, Part } from "./edit.js";
import { read } from "./packets.js";
import { Player } from "./player.js";
import { Reel } from "./reel.js";
import { Screen } from "./screen.js";
import { type Shot, beatsOf, pick, scenes, shots } from "./shots.js";
import { readTape } from "./tape.js";

/** The game draws a new place, and bodies finish the steps they skipped, before a shot is used. */
const SETTLE_MS = 1800, FIRST_MS = 12_000, SAMPLE_MS = 500, POOR = 0.7, STAY = 0.9, TOGETHER = 7;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** `seconds` of film, chosen from the whole run or from the stretch and the people named. */
export interface Shoot { run: string; out: string; seconds: number; from?: number; to?: number; who?: string[] }
export interface Planned extends Shot { stand: Stand; shown: number }

export function plan(o: Shoot): { reel: Reel; planned: Planned[]; missed: string[] } {
  const dir = join(simHome(), "runs", o.run), reel = new Reel(readTape(dir));
  const scenario = recordedScenario((JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")) as { scenario: unknown }).scenario);
  const events = readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as RunEvent);
  const beats = beatsOf(events, scenario.speechCharsPerSecond ?? SPEECH_CHARS_PER_SECOND).filter((b) => b.from >= (o.from ?? 0) && b.until <= Math.min(o.to ?? Infinity, reel.length) && (!o.who || o.who.includes(b.agent)));
  const cut = pick(scenes(beats, reel), o.seconds * 1000).flatMap((s) => shots(s, reel)), planned: Planned[] = [], missed: string[] = [];
  for (const s of cut) {
    const moments: Moment[] = [];
    for (let t = s.from; t <= s.until; t += SAMPLE_MS) {
      const lead = reel.at(s.people[0], t);
      if (!lead) continue;
      // Whoever has walked off is no longer in the shot: a picture of two who are far apart shows neither.
      const together = (p: Subject) => Math.hypot(p.eye.x - lead.eye.x, p.eye.z - lead.eye.z) < TOGETHER && Math.abs(p.eye.y - lead.eye.y) < 3;
      const rest = reel.names.filter((n) => n !== lead.name).flatMap((n) => reel.at(n, t) ?? []), subjects = [lead, ...rest.filter((p) => s.people.includes(p.name) && together(p))];
      moments.push({ subjects, others: rest.filter((p) => !subjects.includes(p)) });
    }
    const last = planned.at(-1);
    // Someone who goes on with the same work is filmed from the same place: the wait between is a jump, not a new view.
    const stay = last && moments.length && [last, s].every((x) => x.people[0] === s.people[0] && x.beats.every((b) => b.does)) ? shown(reel, last.stand, moments) : 0;
    const found = !moments.length ? undefined : stay >= STAY ? { ...last!.stand, shown: stay } : stand(reel, moments, last?.stand), at = `${s.people.join(" and ")} at ${Math.round(s.from / 1000)} s`;
    if (!found || found.shown < POOR) { missed.push(`${at}: no still camera sees ${s.people[0]} for most of it, left out`); continue; }
    planned.push({ ...s, stand: found, shown: found.shown });
  }
  return { reel, planned, missed };
}

export async function film(o: Shoot): Promise<{ missed: string[]; lines: Line[]; parts: Part[] }> {
  const { reel, planned, missed } = plan(o), home = simHome();
  if (!planned.length) throw new Error(`nobody talks to anyone in what was asked for${missed.length ? `: ${missed.join("; ")}` : ""}`);
  mkdirSync(join(home, "film"), { recursive: true });
  const self = read("play", reel.frames.find((f) => f.phase === "play" && f.name === "login")!.bytes).entityId as number;
  const player = await Player.open(reel.frames, reel.names);
  let screen: Screen | undefined;
  const stopHandled = onStop(() => { screen?.kill(); player.close(); });
  try {
    screen = await Screen.open(home, player.port, () => player.joined, (s) => { screen = s; });
    player.look(self, planned[0].stand);
    await sleep(FIRST_MS);
    const t0 = Date.now(), stop = screen.record(o.out), lines: Line[] = [], parts: Part[] = [];
    let now = 0;
    for (const s of planned) {
      const lead = Math.max(now, s.from - SETTLE_MS), next = now && s.from - now < 50 ? s.from : lead;
      screen.check();
      player.skipTo(next);
      player.look(self, s.stand);
      // Whoever speaks in it, one who began in the shot before too.
      const heard = planned.flatMap((p) => p.beats).filter((b) => b.from < s.until && b.until > s.from).sort((a, b) => a.from - b.from), shown = new Set<string>();
      let began = 0;
      await player.play(next, s.until, (t) => {
        if (!began && t >= s.from) began = Date.now() - t0;
        // One name at a time: whoever began to speak last.
        const speaks = t < s.from ? undefined : heard.findLast((b) => b.text && t >= b.from && t <= b.until)?.agent;
        for (const n of reel.names) {
          const on = n === speaks;
          if (on !== shown.has(n)) { player.name(n, on); if (on) shown.add(n); else shown.delete(n); }
        }
      });
      const ended = Date.now() - t0;
      for (const b of heard) lines.push({ from: Math.max(began, began + b.from - s.from), until: Math.min(ended, began + b.until - s.from + 400), agent: b.agent, ...(b.text ? { text: b.text, ...(b.to ? { to: b.to } : {}) } : { does: b.does! }) });
      for (const n of shown) player.name(n, false);
      parts.push({ from: began, until: ended });
      now = s.until;
    }
    await stop();
    return { missed, lines, parts };
  } finally {
    stopHandled();
    await screen?.close();
    player.close();
  }
}
