import { loadEnv } from "../../env.js";
import { down, health, rcon, reset, up } from "./server.js";

loadEnv();
const cmd = process.argv[2];
try {
  if (cmd === "up") { await up(); console.log("Minecraft server is up on localhost."); }
  else if (cmd === "down") down();
  else if (cmd === "reset") { await reset(); console.log("Fresh world, same seed."); }
  else if (cmd === "status") console.log(`health: ${health()}${health() === "healthy" ? `\n${rcon("list")}` : ""}`);
  else { console.error("usage: server-cli up|down|reset|status"); process.exit(2); }
} catch (e) { console.error((e as Error).message); process.exit(1); }
