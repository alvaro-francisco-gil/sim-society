// The RCON connection, held in a worker thread so that rcon() in ./rcon.ts can stay synchronous:
// the caller blocks on a shared flag while this thread talks to the server (src/world/minecraft/rcon.ts).
// Plain JavaScript so that Node loads it as is, under tsx and vitest alike.
import { connect } from "node:net";
import { workerData } from "node:worker_threads";

const { port, host, rconPort, password } = workerData;
const AUTH = 3, EXEC = 2, SPLIT = 4096;

let socket, buffer = Buffer.alloc(0), nextId = 1, failure;
const handlers = new Map();

function send(id, type, body) {
  const b = Buffer.from(body, "utf8"), p = Buffer.alloc(14 + b.length);
  p.writeInt32LE(10 + b.length, 0);
  p.writeInt32LE(id, 4);
  p.writeInt32LE(type, 8);
  b.copy(p, 12);
  socket.write(p);
}

function fail(error) {
  failure = error;
  for (const h of handlers.values()) h.reject(error);
  handlers.clear();
}

function read(chunk) {
  buffer = Buffer.concat([buffer, chunk]);
  while (buffer.length >= 4 && buffer.length >= 4 + buffer.readInt32LE(0)) {
    const len = buffer.readInt32LE(0), id = buffer.readInt32LE(4);
    const body = buffer.subarray(12, 4 + len - 2).toString("utf8");
    buffer = buffer.subarray(4 + len);
    if (id === -1) { fail(new Error("RCON refused the password")); continue; }
    handlers.get(id)?.packet(body);
  }
}

const opened = new Promise((resolve, reject) => {
  socket = connect({ host, port: rconPort }, resolve);
  socket.setNoDelay(true);
  socket.on("data", read);
  socket.on("error", (e) => { fail(e); reject(e); });
  socket.on("close", () => fail(new Error("the RCON connection closed")));
});

/**
 * One request at a time: the server drops a connection whose read holds more than one packet. It
 * splits a reply into packets of 4,096 characters, so a shorter packet ends it; after a full one,
 * a moment's silence does.
 */
function request(type, body) {
  if (failure) return Promise.reject(failure);
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const parts = [];
    let wait;
    const done = () => { handlers.delete(id); resolve(parts.join("")); };
    handlers.set(id, {
      packet: (b) => { clearTimeout(wait); parts.push(b); if (b.length < SPLIT) done(); else wait = setTimeout(done, 50); },
      reject: (e) => { clearTimeout(wait); reject(e); },
    });
    send(id, type, body);
  });
}

const authed = opened.then(() => request(AUTH, password));

port.on("message", ({ command, signal }) => {
  authed.then(() => request(EXEC, command)).then(
    (output) => port.postMessage({ output }),
    (e) => port.postMessage({ error: e.message }),
  ).finally(() => { Atomics.store(signal, 0, 1); Atomics.notify(signal, 0); });
});
