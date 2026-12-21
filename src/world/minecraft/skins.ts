/**
 * A role's skin (the institution's skins), shown without any outside service. The research server is offline: a
 * player's profile has no textures, so each client draws one of its 18 default skins, picked by the player's UUID
 * (Math.floorMod(uuid.hashCode(), 18), slim ones first; read from the 1.21.1 client). The kit's resource pack
 * replaces one wide default skin with the role's picture, and the plugin gives the role's holder, as they log in,
 * a UUID that picks that default and no one else in the run does (Paper's AsyncPlayerPreLoginEvent). A signed
 * Mojang texture would need an outside service to sign it.
 */
import { createHash } from "node:crypto";

const NAMES = ["alex", "ari", "efe", "kai", "makena", "noor", "steve", "sunny", "zuri"];
/** The client's default skins, in its order. */
export const DEFAULT_SKINS = [...NAMES.map((n) => `slim/${n}`), ...NAMES.map((n) => `wide/${n}`)];

/** Java's UUID.nameUUIDFromBytes: an MD5 name UUID, version 3. */
export function nameUuid(text: string): string {
  const b = createHash("md5").update(text, "utf8").digest();
  b[6] = (b[6] & 0x0f) | 0x30;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = b.toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** The UUID an offline server gives a name. */
export const offlineUuid = (name: string): string => nameUuid(`OfflinePlayer:${name}`);

/** Java's UUID.hashCode. */
function uuidHash(uuid: string): number {
  const h = BigInt(`0x${uuid.replace(/-/g, "")}`);
  const hilo = (h >> 64n) ^ (h & 0xffffffffffffffffn);
  return Number(BigInt.asIntN(32, (hilo >> 32n) ^ hilo));
}

/** The default skin a client draws for this UUID. */
export const defaultSkin = (uuid: string): string => DEFAULT_SKINS[((uuidHash(uuid) % 18) + 18) % 18];

export interface SkinProfile { name: string; uuid: string; texture: string; file: string }

/**
 * Who wears a skin and how: for each, a wide default skin nobody else in the run is drawn with, and a UUID that
 * picks it. everyone: every agent and person in the run. Throws when the run has more skins than free defaults.
 */
export function skinProfiles(everyone: readonly string[], wearers: readonly { name: string; file: string }[]): SkinProfile[] {
  const worn = wearers.map((w) => w.name);
  const taken = new Set(everyone.filter((n) => !worn.includes(n)).map((n) => defaultSkin(offlineUuid(n))));
  return wearers.map(({ name, file }) => {
    const texture = DEFAULT_SKINS.find((s) => s.startsWith("wide/") && !taken.has(s));
    if (!texture) throw new Error(`no default skin is free for ${name}'s skin: every wide one is someone's in this run`);
    taken.add(texture);
    for (let k = 0; ; k++) {
      const uuid = nameUuid(`sim-society skin:${name}:${k}`);
      if (defaultSkin(uuid) === texture) return { name, uuid, texture, file };
    }
  });
}

/** The commands that tell the kit, before anyone logs in, from a clean slate: who logs in under which UUID, and whose picture replaces which default. */
export const skinCommands = (profiles: readonly SkinProfile[]): string[] =>
  ["simkit noskins", ...profiles.map((p) => `simkit skin ${p.name} ${p.uuid} ${p.texture} ${p.file}`)];
