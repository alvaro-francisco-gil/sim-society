/** `pnpm video check|review|make <story.json>` and `pnpm video library`: docs/videos.md. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { simHome } from "../../src/env.js";
import { StoryError, check } from "./evidence.js";
import { writeLibrary } from "../../src/library.js";
import { make } from "./render.js";
import { storySchema } from "./story.js";

const [command, file] = process.argv.slice(2), home = simHome();

async function main(): Promise<number> {
  if (command === "library") { console.log(`file://${writeLibrary(home)}`); return 0; }
  if (!["check", "review", "make"].includes(command) || !file) { console.error("pnpm video check|review|make <story.json> | library"); return 2; }
  const parsed = storySchema.safeParse(JSON.parse(readFileSync(file, "utf8")));
  if (!parsed.success) throw new StoryError(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`));
  const checked = check(parsed.data, home);
  for (const [name, f] of Object.entries(checked.evidence.facts)) console.log(`  ${name} = ${f.value}`);
  if (command === "check") return 0;
  const made = await make(parsed.data, checked, home, { reviewOnly: command === "review" });
  console.log(`${Math.round(made.film.frames / 30)} s; frames to look at: ${join(made.dir, "review.png")}`);
  if (made.faults.length) { console.error(made.faults.join("\n")); return 1; }
  if (made.video) console.log(`${made.video}\nlibrary: file://${writeLibrary(home)}`);
  return 0;
}

main().then((code) => process.exit(code), (e: unknown) => { console.error(e instanceof StoryError ? e.message : e); process.exit(1); });
