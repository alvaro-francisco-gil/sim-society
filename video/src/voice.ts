/** Sentences spoken by the open voice on the CPU (voice/speak.py), each kept by its text, so a changed story re-speaks only what changed. */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, renameSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const RELEASE = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0";
const MODEL = [
  ["kokoro-v1.0.onnx", "7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5"],
  ["voices-v1.0.bin", "bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d"],
] as const;
export const VOICE = { voice: "af_heart", speed: 1 };

function model(dir: string): void {
  mkdirSync(dir, { recursive: true });
  for (const [name, sha] of MODEL) {
    const path = join(dir, name);
    if (existsSync(path)) continue;
    execFileSync("curl", ["-sfL", "-o", `${path}.part`, `${RELEASE}/${name}`]);
    const got = execFileSync("sha256sum", [`${path}.part`], { encoding: "utf8" }).split(" ")[0];
    if (got !== sha) throw new Error(`${name}: downloaded file has another checksum (${got})`);
    renameSync(`${path}.part`, path);
  }
}

export interface Spoken { file: string; seconds: number }

export function speak(sentences: string[], home: string): Spoken[] {
  const dir = join(home, "voice"), cache = join(dir, "spoken");
  mkdirSync(cache, { recursive: true });
  const files = sentences.map((text) => join(cache, createHash("sha256").update(JSON.stringify([text, VOICE])).digest("hex").slice(0, 20) + ".wav"));
  const todo = [...new Map(files.map((out, i) => [out, { text: sentences[i], out, ...VOICE }])).values()].filter((j) => !existsSync(j.out));
  if (todo.length) {
    model(dir);
    const script = fileURLToPath(new URL("../voice/speak.py", import.meta.url));
    execFileSync("uv", ["run", "-q", script, dir], { input: JSON.stringify(todo), stdio: ["pipe", "inherit", "inherit"] });
  }
  return files.map((file) => ({ file, seconds: Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" })) }));
}
