/** The library: one page with every video, newest first, its question and the replays of the runs it shows; then the films of the game. */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Take } from "./filming/edit.js";

/** What the page needs of a story (video/src/story.ts). */
interface Story { title: string; question: string; date: string; model: string; status: string }

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

const clock = (s: number) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, "0")}`;

export function writeLibrary(home: string): string {
  const root = join(home, "videos"), out = join(root, "index.html");
  mkdirSync(root, { recursive: true });
  const films = readdirSync(root).filter((d) => existsSync(join(root, d, "video.mp4"))).map((d) => ({ d, ...(JSON.parse(readFileSync(join(root, d, "evidence.json"), "utf8")) as { story: Story; runs: string[]; seconds: number }) }))
    .sort((a, b) => b.story.date.localeCompare(a.story.date) || a.d.localeCompare(b.d));
  const card = (f: (typeof films)[number]) => `<article><video controls preload="none" poster="${f.d}/poster.png" src="${f.d}/video.mp4"></video>
<h2>${esc(f.story.title)}</h2><p>${esc(f.story.question)}</p>
<p class="meta">${f.story.date} · ${clock(f.seconds)} · ${esc(f.story.model)} · ${f.story.status === "test" ? "test, not a finding" : "experiment"}</p>
<p class="meta">${f.runs.filter((r) => existsSync(join(home, "runs", r, "view.html"))).map((r, i) => `<a href="../runs/${r}/view.html">replay ${i + 1}</a>`).join(" · ")} · <a href="${f.d}/evidence.json">where each number comes from</a></p></article>`;
  const shelf = join(home, "film", "takes"), takes = (existsSync(shelf) ? readdirSync(shelf) : []).filter((f) => f.endsWith(".json") && existsSync(join(shelf, f.replace(/json$/, "mp4"))))
    .map((f) => ({ f: `../film/takes/${encodeURIComponent(f.slice(0, -5))}`, ...(JSON.parse(readFileSync(join(shelf, f), "utf8")) as Take) })).sort((a, b) => b.run.localeCompare(a.run));
  const take = (t: (typeof takes)[number]) => `<article><video controls preload="none" poster="${t.f}.png" src="${t.f}.mp4"></video>
<h2>${esc(t.title)}</h2><p class="meta">${t.date} · ${clock(t.seconds)} · ${esc(t.backend)} · recorded as it happened</p>${existsSync(join(home, "runs", t.run, "view.html")) ? `<p class="meta"><a href="../runs/${t.run}/view.html">replay of the whole run</a></p>` : ""}</article>`;
  writeFileSync(out, `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Experiment videos</title>
<style>body{margin:0;padding:40px clamp(16px,4vw,64px);background:#dfe7e4;color:#17262b;font:18px/1.5 system-ui,sans-serif}h1{font-size:40px;margin:0 0 32px}main+h1{margin-top:64px}main{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,520px),1fr));gap:40px}video{width:100%;aspect-ratio:16/9;border-radius:8px;background:#17262b}h2{margin:12px 0 4px;font-size:26px}p{margin:4px 0}.meta{color:#4a5d62;font-size:16px}a{color:#17508a}</style>
<h1>Experiment videos</h1><main>${films.map(card).join("\n")}</main>${takes.length ? `<h1 id="game">In the game</h1><main>${takes.map(take).join("\n")}</main>` : ""}</html>\n`);
  return out;
}
