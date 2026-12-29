import { loadEnv } from "../../env.js";
import { down, dropSnapshot, health, listSnapshots, rcon, reset, restore, snapshot, up } from "./server.js";

loadEnv();
const [cmd, name] = process.argv.slice(2);
const USAGE = "usage: server-cli up [people] | down | reset | status | snapshot <name> | restore <name> | drop <name> | snapshots";
try {
  if (cmd === "up") { await up(name === "people" ? "people" : "agents"); console.log("Minecraft server is up on localhost."); }
  else if (cmd === "down") down();
  else if (cmd === "reset") { await reset(); console.log("Fresh world, same seed."); }
  else if (cmd === "status") console.log(`health: ${health()}${health() === "healthy" ? `\n${rcon("list")}` : ""}`);
  else if (cmd === "snapshot" && name) console.log(`snapshot ${name} saved (${await snapshot(name)})`);
  else if (cmd === "restore" && name) console.log(`world restored from ${name} (${await restore(name)})`);
  else if (cmd === "drop" && name) { dropSnapshot(name); console.log(`snapshot ${name} dropped`); }
  else if (cmd === "snapshots") console.log(listSnapshots().join("\n") || "no snapshots");
  else { console.error(USAGE); process.exit(2); }
} catch (e) { console.error((e as Error).message); process.exit(1); }
