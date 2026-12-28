/** Minecraft's packets by name, from their raw bytes: what a tape is made of (tape.ts). */
import protocol from "minecraft-protocol";
import minecraftData from "minecraft-data";

export const VERSION = "1.21.1";
export type Phase = "configuration" | "play";

interface Parser { proto: { parsePacketBuffer(type: string, b: Buffer): { data: { name: string; params: any } } } }
const make = (state: Phase) => (protocol as unknown as { createDeserializer(o: object): Parser }).createDeserializer({ state, isServer: false, version: VERSION, noErrorLogging: true });
const parsers: Partial<Record<Phase, Parser>> = {};
/** What a packet the server sent says. */
export const read = (phase: Phase, b: Buffer): any => (parsers[phase] ??= make(phase)).proto.parsePacketBuffer("packet", b).data.params;

const names = (phase: Phase): Record<string, string> => (minecraftData(VERSION) as any).protocol[phase].toClient.types.packet[1][0].type[1].mappings;
const table: Record<Phase, Record<string, string>> = { configuration: names("configuration"), play: names("play") };
/** A packet's name: its first byte is its number, as every packet of this version has a number under 128. */
export const nameOf = (phase: Phase, b: Buffer): string => table[phase][`0x${b[0].toString(16).padStart(2, "0")}`] ?? "unknown";
