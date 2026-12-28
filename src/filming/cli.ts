/** `pnpm film check [--accept]`, and `pnpm film <run|last> [--seconds 60] [--from <s>] [--to <s>] [--who A,B] [--out file] [--plan]`: docs/videos.md, "Footage". */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { simHome } from "../env.js";
import { check } from "./check.js";
import { graph, retime } from "./edit.js";
import { film, plan } from "./film.js";
import { subtitles } from "./subtitles.js";
import { TAPE_FILE } from "./tape.js";

const { positionals: [asked], values: v } = parseArgs({ allowPositionals: true, options: { seconds: { type: "string", default: "60" }, from: { type: "string" }, to: { type: "string" }, who: { type: "string" }, out: { type: "string" }, plan: { type: "boolean" }, accept: { type: "boolean" } } });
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
  if (!run || !(Number(v.seconds) > 0) || [v.from, v.to].some((s) => s !== undefined && !Number.isFinite(Number(s)))) throw new Error("pnpm film <run|last> [--seconds 60] [--from <seconds>] [--to <seconds>] [--who Ana,Bruno] [--out file.mp4] [--plan]");
  const out = resolve(v.out ?? join(simHome(), "film", "takes", `${run}.mp4`)), raw = out.replace(/(\.\w+)?$/, ".raw.mp4"), ass = out.replace(/(\.\w+)?$/, ".ass");
  const shoot = { run, out: raw, seconds: Number(v.seconds), from: ms(v.from), to: ms(v.to), who: v.who?.split(",") };
  if (v.plan) {
    const { planned, missed } = plan(shoot);
    for (const s of planned) console.log(`${(s.from / 1000).toFixed(1)}-${(s.until / 1000).toFixed(1)} s  ${s.people.join(", ")} (${Math.round(s.shown * 100)} % in view)\n${s.beats.map((b) => `    ${b.agent}${b.to ? ` to ${b.to}` : ""}: ${b.text ?? `gives ${b.item}`}`).join("\n")}`);
    return missed.forEach((m) => console.log(`  missed: ${m}`));
  }
  mkdirSync(dirname(out), { recursive: true });
  const { missed, lines, parts } = await film(shoot);
  writeFileSync(ass, subtitles(retime(parts, lines), "Recorded as it happened; waits and repeats are cut"));
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", raw, "-filter_complex", `${graph(parts)};[cut]ass=${ass.replace(/([\\\\':,\\[\\];])/g, "\\\\$1")}[film]`, "-map", "[film]", "-c:v", "h264_nvenc", "-preset", "p5", "-cq", "30", "-maxrate", "8M", "-bufsize", "16M", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out], { stdio: "inherit" });
  console.log(out);
  console.log("  Once Álvaro has watched it: his words go in docs/filming-lessons.md (the filming-runs skill)");
  for (const m of missed) console.log(`  missed: ${m}`);
}

main().then(() => process.exit(0), (e: Error) => { console.error(e.message); process.exit(1); });
