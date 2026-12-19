import { gzipSync } from "node:zlib";

/** A tiny Sponge schematic written from a block function, for tests: never a downloaded build. */
export function makeSchem(version: 2 | 3, size: { width: number; height: number; length: number }, block: (x: number, y: number, z: number) => string): Buffer {
  const { width: W, height: H, length: L } = size;
  const palette = new Map<string, number>(), data: number[] = [];
  for (let y = 0; y < H; y++) for (let z = 0; z < L; z++) for (let x = 0; x < W; x++) {
    const s = `minecraft:${block(x, y, z)}`;
    let v = palette.get(s) ?? palette.set(s, palette.size).get(s)!;
    while (v >= 0x80) { data.push((v & 0x7f) | 0x80); v >>>= 7; }
    data.push(v);
  }
  const out: Buffer[] = [];
  const name = (s: string) => { const b = Buffer.from(s, "utf8"), n = Buffer.alloc(2); n.writeUInt16BE(b.length); out.push(n, b); };
  const tag = (t: number, n: string) => { out.push(Buffer.from([t])); name(n); };
  const short = (n: string, v: number) => { tag(2, n); const b = Buffer.alloc(2); b.writeInt16BE(v); out.push(b); };
  const int = (n: string, v: number) => { tag(3, n); const b = Buffer.alloc(4); b.writeInt32BE(v); out.push(b); };
  const end = () => out.push(Buffer.from([0]));
  const blocks = (paletteName: string, dataName: string) => {
    tag(10, paletteName);
    for (const [k, v] of palette) int(k, v);
    end();
    tag(7, dataName);
    const n = Buffer.alloc(4); n.writeInt32BE(data.length); out.push(n, Buffer.from(data));
  };
  if (version === 2) {
    tag(10, "Schematic");
    int("Version", 2); int("DataVersion", 3955); short("Width", W); short("Height", H); short("Length", L);
    blocks("Palette", "BlockData");
    end();
  } else {
    tag(10, "");
    tag(10, "Schematic");
    int("Version", 3); int("DataVersion", 3955); short("Width", W); short("Height", H); short("Length", L);
    tag(10, "Blocks"); blocks("Palette", "Data"); end();
    end();
    end();
  }
  return gzipSync(Buffer.concat(out));
}
