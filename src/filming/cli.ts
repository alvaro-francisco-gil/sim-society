/** `pnpm film <run> --from <s> --to <s> --who A,B [--out file] [--keep-set]`, and `pnpm film strike`: docs/videos.md. */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { simHome } from "../env.js";
import { graph, retime } from "./edit.js";
import { film, strike } from "./film.js";
import { subtitles } from "./subtitles.js";

const { positionals: [run], values: v } = parseArgs({ allowPositionals: true, options: { from: { type: "string" }, to: { type: "string" }, who: { type: "string" }, out: { type: "string" }, "keep-set": { type: "boolean" } } });

async function main(): Promise<void> {
  if (run === "strike") return console.log(strike() ? "the set is down" : "no set is standing");
  const from = Number(v.from) * 1000, to = Number(v.to) * 1000, who = v.who?.split(",") ?? [];
  if (!run || !(to > from) || !who.length) throw new Error("pnpm film <run> --from <seconds> --to <seconds> --who Ana,Bruno [--out file.mp4] [--keep-set] | strike");
  const out = resolve(v.out ?? join(simHome(), "film", "takes", `${run}-${v.from}-${v.to}-${who.join("-")}.mp4`));
  mkdirSync(dirname(out), { recursive: true });
  const raw = out.replace(/(\.\w+)?$/, ".raw.mp4"), ass = out.replace(/(\.\w+)?$/, ".ass");
  const { missed, lines, parts } = await film({ run, from, to, who, out: raw, keepSet: v["keep-set"] });
  writeFileSync(ass, subtitles(retime(parts, lines), "Acted out in Minecraft from the run's log"));
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", raw, "-filter_complex", `${graph(parts)};[cut]ass=${ass.replace(/([\\\\':,\\[\\];])/g, "\\\\$1")}[film]`, "-map", "[film]", "-c:v", "h264_nvenc", "-preset", "p5", "-cq", "30", "-maxrate", "8M", "-bufsize", "16M", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out], { stdio: "inherit" });
  console.log(out);
  for (const m of missed) console.log(`  missed: ${m}`);
}

main().then(() => process.exit(0), (e: Error) => { console.error(e.message); process.exit(1); });
