// Stops a command before it starts when node_modules no longer matches pnpm-lock.yaml (after a `git pull`
// that changed dependencies), instead of crashing later on a missing package.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export function depsFresh(root) {
  let wanted;
  try {
    wanted = readFileSync(join(root, "pnpm-lock.yaml"), "utf8");
  } catch {
    return "pnpm-lock.yaml is missing";
  }
  let installed;
  try {
    installed = readFileSync(join(root, "node_modules", ".pnpm", "lock.yaml"), "utf8");
  } catch {
    return "the dependencies are not installed";
  }
  return installed === wanted ? null : "the installed dependencies are older than pnpm-lock.yaml";
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const problem = depsFresh(join(fileURLToPath(import.meta.url), "..", ".."));
  if (problem) {
    console.error(`${problem}: run \`pnpm install --frozen-lockfile\`, then this command again.`);
    process.exit(1);
  }
}
