import { spawnSync } from "node:child_process";

/**
 * On the shared PC, waits until a server of `gb` fits in RAM with room to spare (homelab's `heavy-job`);
 * where that command is not installed (CI, a rented server) it starts at once.
 */
export function waitForRam(gb: number): void {
  const r = spawnSync("heavy-job", ["--name", "minecraft", "--mem", String(gb), "--admit-only"], { stdio: ["ignore", "ignore", "inherit"] });
  if ((r.error as NodeJS.ErrnoException | undefined)?.code === "ENOENT") return;
  if (r.error || r.status !== 0) throw new Error(`no room in RAM for a server: ${r.error?.message ?? `heavy-job exited ${r.status}`}`);
}
