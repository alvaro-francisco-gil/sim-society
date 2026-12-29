/**
 * Which research server a command uses. Several can be up at once, each a slot with its own container, world, ports and
 * lock: `SIM_SERVER=2` names the second; without it, the first. `pnpm mc:with <command>` picks a free one. The model, the
 * snapshots, the runs and the villages are shared.
 */
import { join } from "node:path";
import { env, simHome } from "../../env.js";

export interface Which { slot: number; container: string; project?: string; data: string; lock: string; port: number; rconPort: number; packPort: number }

export function here(): Which {
  const asked = env("SIM_SERVER", "1"), slot = Number(asked);
  if (!/^[1-9]$/.test(asked)) throw new Error(`SIM_SERVER is a number from 1 to 9: ${asked}`);
  // The first keeps the names and ports it had when it was the only one, and .env may move only its ports.
  if (slot === 1) return {
    slot, container: "sim-society-mc", data: join(simHome(), "minecraft"), lock: join(simHome(), "server.lock"),
    port: Number(env("MINECRAFT_PORT", "25565")), rconPort: Number(env("MINECRAFT_RCON_PORT", "25575")), packPort: Number(env("SIM_KIT_PACK_PORT", "25580")),
  };
  const name = `sim-society-mc-${slot}`, first = 25600 + 10 * slot;
  return { slot, container: name, project: name, data: join(simHome(), `minecraft-${slot}`), lock: join(simHome(), `server-${slot}.lock`), port: first, rconPort: first + 1, packPort: first + 2 };
}
