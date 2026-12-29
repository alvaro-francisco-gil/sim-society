import { spawnSync } from "node:child_process";

/** What a research server takes: a 3 GB heap and what Java keeps beside it. */
const SERVER_GB = 3.5;

/**
 * On the shared PC, waits until a server fits in RAM with room to spare (homelab's `heavy-job`);
 * where that command is not installed (CI, a rented server) it starts at once.
 */
export function waitForRam(): void {
  const r = spawnSync("heavy-job", ["--name", "minecraft", "--mem", String(SERVER_GB), "--admit-only"], { stdio: ["ignore", "ignore", "inherit"] });
  if ((r.error as NodeJS.ErrnoException | undefined)?.code === "ENOENT") return;
  if (r.error || r.status !== 0) throw new Error(`no room in RAM for a server: ${r.error?.message ?? `heavy-job exited ${r.status}`}`);
}
