/** The library: one page with every video, newest first, its question and the replays of the runs it shows. */
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Story } from "./story.js";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export function writeLibrary(home: string): string {
  const root = join(home, "videos"), out = join(root, "index.html");
  const films = readdirSync(root).filter((d) => existsSync(join(root, d, "video.mp4"))).map((d) => ({ d, ...(JSON.parse(readFileSync(join(root, d, "evidence.json"), "utf8")) as { story: Story; runs: string[]; seconds: number }) }))
    .sort((a, b) => b.story.date.localeCompare(a.story.date) || a.d.localeCompare(b.d));
  const card = (f: (typeof films)[number]) => `<article><video controls preload="none" poster="${f.d}/poster.png" src="${f.d}/video.mp4"></video>
<h2>${esc(f.story.title)}</h2><p>${esc(f.story.question)}</p>
<p class="meta">${f.story.date} · ${Math.floor(f.seconds / 60)}:${String(Math.round(f.seconds % 60)).padStart(2, "0")} · ${esc(f.story.model)} · ${f.story.status === "test" ? "test, not a finding" : "experiment"}</p>
<p class="meta">${f.runs.filter((r) => existsSync(join(home, "runs", r, "view.html"))).map((r, i) => `<a href="../runs/${r}/view.html">replay ${i + 1}</a>`).join(" · ")} · <a href="${f.d}/evidence.json">where each number comes from</a></p></article>`;
  writeFileSync(out, `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Experiment videos</title>
<style>body{margin:0;padding:40px clamp(16px,4vw,64px);background:#dfe7e4;color:#17262b;font:18px/1.5 system-ui,sans-serif}h1{font-size:40px;margin:0 0 32px}main{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,520px),1fr));gap:40px}video{width:100%;aspect-ratio:16/9;border-radius:8px;background:#17262b}h2{margin:12px 0 4px;font-size:26px}p{margin:4px 0}.meta{color:#4a5d62;font-size:16px}a{color:#17508a}</style>
<h1>Experiment videos</h1><main>${films.map(card).join("\n")}</main></html>\n`);
  return out;
}
