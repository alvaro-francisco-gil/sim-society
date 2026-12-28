import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import { openBrowser, renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import type { Checked } from "./evidence.js";
import { type Measured, faults, reviewFrames } from "./review.js";
import { FPS, type Film, type Story } from "./story.js";
import { timeline } from "./timeline.js";
import { speak } from "./voice.js";

/** Browser tabs drawing at once: each needs about 400 MB, and other work shares this machine. */
export const tabs = (free = process.availableMemory(), cpus = availableParallelism()): number => Math.max(1, Math.min(8, Math.floor(cpus / 2), Math.floor(free / 6e8)));

export interface Made { dir: string; film: Film; faults: string[]; video?: string }

/** Speaks, reviews and renders a checked story into SIM_HOME/videos/<id>/. A film with faults is not rendered. */
export async function make(story: Story, checked: Checked, home: string, o: { reviewOnly?: boolean } = {}): Promise<Made> {
  const dir = join(home, "videos", story.id), work = join(dir, "work"), pub = join(work, "public"), shots = join(work, "review");
  rmSync(work, { recursive: true, force: true });
  mkdirSync(pub, { recursive: true }); mkdirSync(shots);
  const spoken = speak(checked.scenes.flatMap((s) => s.say), home).map((v) => { copyFileSync(v.file, join(pub, basename(v.file))); return { audio: basename(v.file), seconds: v.seconds }; });
  const scenes = checked.scenes.map((s, i) => {
    if (s.kind !== "footage") return s;
    const clip = `footage-${i}.mp4`;
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", String(s.start), "-t", String(s.seconds), "-i", s.clip, "-an", "-vf", "scale=1280:720", "-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p", "-r", String(FPS), join(pub, clip)]);
    return { ...s, clip };
  });
  const film = timeline({ id: story.id, title: checked.title, status: story.status, model: story.model }, scenes, spoken);
  const serveUrl = await bundle({ entryPoint: fileURLToPath(new URL("./film/index.tsx", import.meta.url)), publicDir: pub, outDir: join(work, "bundle"),
    webpackOverride: (c) => ({ ...c, resolve: { ...c.resolve, extensionAlias: { ".js": [".tsx", ".ts", ".js"] } } }) });
  const browser = await openBrowser("chrome", { logLevel: "error" }), n = tabs();
  try {
    const inputProps = { film, measure: false }, measured = { film, measure: true }, composition = await selectComposition({ serveUrl, id: "film", inputProps, puppeteerInstance: browser });
    const frames = reviewFrames(film), found: string[][] = frames.map(() => []);
    let next = 0;
    await Promise.all(Array.from({ length: n }, async () => {
      for (let i = next++; i < frames.length; i = next++) {
        let boxes: Measured[] | undefined;
        await renderStill({ logLevel: "error", composition: { ...composition, props: measured }, serveUrl, puppeteerInstance: browser, frame: frames[i], inputProps: measured, output: join(shots, `${String(i).padStart(3, "0")}.png`),
          onBrowserLog: (l) => { if (l.text.startsWith("MEASURE ")) boxes = JSON.parse(l.text.slice(8)) as Measured[]; } });
        found[i] = boxes ? faults(frames[i], boxes) : [`frame ${frames[i]}: nothing was measured`];
      }
    }));
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", "1", "-i", join(shots, "%03d.png"), "-vf", `scale=640:-1,tile=4x${Math.ceil(frames.length / 4)}:padding=8`, "-frames:v", "1", join(dir, "review.png")]);
    const all = found.flat();
    writeFileSync(join(dir, "evidence.json"), JSON.stringify({ story, ...checked.evidence, faults: all, seconds: film.frames / 30 }, null, 2) + "\n");
    if (all.length || o.reviewOnly) return { dir, film, faults: all };
    const video = join(dir, "video.mp4");
    await renderMedia({ composition, serveUrl, puppeteerInstance: browser, codec: "h264", outputLocation: video, inputProps, concurrency: n, imageFormat: "jpeg", jpegQuality: 90, crf: 20 });
    copyFileSync(join(shots, "000.png"), join(dir, "poster.png"));
    return { dir, film, faults: all, video };
  } finally { await browser.close({ silent: true }); }
}
