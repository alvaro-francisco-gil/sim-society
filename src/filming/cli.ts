/** `pnpm film check [--accept]`, and `pnpm film <run|last> [--seconds 60] [--from <s>] [--to <s>] [--who A,B] [--title "The picnic"] [--out file] [--plan]`: docs/videos.md, "Footage". */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { writeLibrary } from "../library.js";
import { simHome } from "../env.js";
import { check } from "./check.js";
import { type Take, graph, longestTear, retime, tornFilter } from "./edit.js";
import { film, plan } from "./film.js";
import { subtitles } from "./subtitles.js";
import { TAPE_FILE } from "./tape.js";

const { positionals: [asked], values: v } = parseArgs({ allowPositionals: true, options: { seconds: { type: "string", default: "60" }, from: { type: "string" }, to: { type: "string" }, who: { type: "string" }, out: { type: "string" }, plan: { type: "boolean" }, accept: { type: "boolean" }, title: { type: "string" } } });
/** A picture that stands still for longer is seen to. */
const STILL_MS = 400;
const ms = (s: string | undefined) => (s === undefined ? undefined : Number(s) * 1000);

/** `last`: the newest run that was recorded (a run's name begins with its time). */
const runs = join(simHome(), "runs"), run = asked === "last" ? readdirSync(runs).sort().findLast((r) => existsSync(join(runs, r, TAPE_FILE))) : asked;

async function main(): Promise<void> {
  if (asked === "check") {
    const { lines, worse } = check(v.accept);
    console.log(lines.join("\n"));
    if (worse.length) throw new Error(`worse than before: ${worse.join("; ")}. If the new pictures are better all the same, look at them, then pnpm film check --accept`);
    return;
  }
  if (!run || !(Number(v.seconds) > 0) || [v.from, v.to].some((s) => s !== undefined && !Number.isFinite(Number(s)))) throw new Error("pnpm film <run|last> [--seconds 60] [--from <seconds>] [--to <seconds>] [--who Ana,Bruno] [--title \"The picnic\"] [--out file.mp4] [--plan]");
  const out = resolve(v.out ?? join(simHome(), "film", "takes", `${run}.mp4`)), raw = out.replace(/(\.\w+)?$/, ".raw.mp4"), ass = out.replace(/(\.\w+)?$/, ".ass");
  const shoot = { run, out: raw, seconds: Number(v.seconds), from: ms(v.from), to: ms(v.to), who: v.who?.split(",") };
  if (v.plan) {
    const { planned, missed } = plan(shoot);
    for (const s of planned) console.log(`${(s.from / 1000).toFixed(1)}-${(s.until / 1000).toFixed(1)} s  ${s.people.join(", ")} (${Math.round(s.shown * 100)} % in view)\n${s.beats.map((b) => `    ${b.agent}${b.to ? ` to ${b.to}` : ""}: ${b.text ?? b.does}`).join("\n")}`);
    return missed.forEach((m) => console.log(`  missed: ${m}`));
  }
  mkdirSync(dirname(out), { recursive: true });
  const { missed, lines, parts } = await film(shoot);
  const tear = longestTear(execFileSync("ffmpeg", ["-loglevel", "error", "-i", raw, "-vf", tornFilter, "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 28 }), parts);
  if (tear > STILL_MS) missed.push(`the picture stands still for ${(tear / 1000).toFixed(1)} s: the graphics card was too busy, film it again when it is free`);
  writeFileSync(ass, subtitles(retime(parts, lines), "Recorded as it happened; waits and repeats are cut"));
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", raw, "-filter_complex", `${graph(parts)};[cut]ass=${ass.replace(/([\\\\':,\\[\\];])/g, "\\\\$1")}[film]`, "-map", "[film]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-maxrate", "8M", "-bufsize", "16M", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out], { stdio: "inherit" });
  const { scenario, backend } = JSON.parse(readFileSync(join(runs, run, "manifest.json"), "utf8")) as { scenario: { id: string }; backend: string };
  const seconds = parts.reduce((n, p) => n + p.until - p.from, 0) / 1000;
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", String(seconds / 4), "-i", out, "-frames:v", "1", out.replace(/(\.\w+)?$/, ".png")]);
  writeFileSync(out.replace(/(\.\w+)?$/, ".json"), JSON.stringify({ run, title: v.title ?? scenario.id, scenario: scenario.id, date: `${run.slice(0, 4)}-${run.slice(4, 6)}-${run.slice(6, 8)}`, backend, seconds, missed, lines: retime(parts, lines) } satisfies Take, null, 2) + "\n");
  console.log(`${out}\nlibrary: file://${writeLibrary(simHome())}`);
  console.log("  Once Álvaro has watched it: his words go in docs/filming-lessons.md (the filming-runs skill)");
  for (const m of missed) console.log(`  missed: ${m}`);
}

main().then(() => process.exit(0), (e: Error) => { console.error(e.message); process.exit(1); });
