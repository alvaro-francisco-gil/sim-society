/**
 * One persistent RCON connection to the research server for every command, instead of a
 * `docker exec rcon-cli` per command (about 40 ms each). The connection lives in a worker thread
 * (rcon-worker.mjs) and the caller blocks until the reply, so rcon() stays synchronous as before.
 * The password is the one the image generated inside the container, read from it at connect time
 * and never logged; the port is published on 127.0.0.1 only (infra/minecraft/compose.yml).
 */
import { execFileSync } from "node:child_process";
import { MessageChannel, type MessagePort, Worker, receiveMessageOnPort } from "node:worker_threads";

const TIMEOUT_MS = 60_000;

interface Client { worker: Worker; port: MessagePort }
const clients = new Map<string, Client>();

function open(container: string, rconPort: number): Client {
  const props = execFileSync("docker", ["exec", container, "cat", "/data/server.properties"], { encoding: "utf8" });
  const password = props.match(/^rcon\.password=(.*)$/m)?.[1];
  if (!password) throw new Error(`no rcon.password in ${container}'s server.properties: is ENABLE_RCON on?`);
  const { port1, port2 } = new MessageChannel();
  const worker = new Worker(new URL("./rcon-worker.mjs", import.meta.url), {
    workerData: { port: port2, host: "127.0.0.1", rconPort, password }, transferList: [port2],
  });
  worker.unref();
  port1.unref();
  return { worker, port: port1 };
}

/** Drops the connection to a container's server; the next command opens a new one. */
export function closeRcon(container: string): void {
  const c = clients.get(container);
  if (!c) return;
  clients.delete(container);
  c.port.close();
  void c.worker.terminate();
}

function once(c: Client, command: string): { output?: string; error?: string; timedOut?: boolean } {
  const signal = new Int32Array(new SharedArrayBuffer(4));
  c.port.postMessage({ command, signal });
  if (Atomics.wait(signal, 0, 0, TIMEOUT_MS) === "timed-out") return { error: `no reply in ${TIMEOUT_MS / 1000} s`, timedOut: true };
  return receiveMessageOnPort(c.port)?.message ?? { error: "no reply" };
}

/** Vanilla commands the kit registers a command of the same name for (its plugin.yml): over RCON the kit's would
 *  answer instead ("/give is for the people in a run"), so the engine always means Minecraft's own. */
export const SHADOWED = ["give"] as const;
const shadowed = new RegExp(`(^|\\brun )(${SHADOWED.join("|")}) `, "g");

/** A command as the engine means it: a shadowed vanilla command, alone or after `execute ... run`, named as Minecraft's. */
export const vanilla = (command: string): string => command.replace(shadowed, "$1minecraft:$2 ");

/** Runs a server command over the container's RCON connection, reconnecting once if it dropped (a restart);
 *  never after a timeout, when the command may have run. */
export function rconCommand(container: string, rconPort: number, raw: string): string {
  const command = vanilla(raw);
  for (let attempt = 0; ; attempt++) {
    let c = clients.get(container);
    if (!c) clients.set(container, (c = open(container, rconPort)));
    const r = once(c, command);
    if (r.output !== undefined) return r.output.trim();
    closeRcon(container);
    if (attempt > 0 || r.timedOut) throw new Error(`rcon ${command.split(" ")[0]}: ${r.error}`);
  }
}
