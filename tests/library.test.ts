import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import type { Take } from "../src/filming/edit.js";
import { writeLibrary } from "../src/library.js";

it("the library holds the narrated videos and the films of the game that are there", () => {
  const home = mkdtempSync(join(tmpdir(), "library-")), takes = join(home, "film", "takes"), video = join(home, "videos", "note");
  mkdirSync(takes, { recursive: true }); mkdirSync(video, { recursive: true });
  const take: Take = { run: "20261228-1-picnic", title: "The <picnic>", scenario: "picnic", date: "2026-12-28", backend: "m", seconds: 119.7, missed: [], lines: [] };
  for (const n of ["kept", "gone"]) writeFileSync(join(takes, `${n}.json`), JSON.stringify(take));
  writeFileSync(join(takes, "kept.mp4"), ""); writeFileSync(join(video, "video.mp4"), "");
  writeFileSync(join(video, "evidence.json"), JSON.stringify({ story: { title: "The wrong note", question: "Q?", date: "2026-12-27", model: "m", status: "test" }, runs: [], seconds: 61 }));
  const page = readFileSync(writeLibrary(home), "utf8");
  expect(page).toContain("The wrong note");
  expect(page).toContain("The &#60;picnic&#62;");
  expect(page).toContain("2:00");
  expect(page.match(/<article>/g)).toHaveLength(2);
});
