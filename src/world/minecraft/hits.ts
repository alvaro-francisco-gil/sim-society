/**
 * Hits in the Minecraft world, as the server tells every client near them (the damage_event packet, Mineflayer's
 * entityHurt with its source): a player hit by a player is one hit, however many bodies were told of it. Each body
 * that noticed it is told (src/world/hits.ts), and the hit is logged with who noticed what.
 */
import { Vec3 } from "vec3";
import { solidBlocksOnLine } from "../beacons.js";
import { type Hit, perceive } from "../hits.js";
import type { RunLog } from "../../sim/log.js";
import { EYE, type MinecraftBody } from "./body.js";

type Entity = { type?: string; username?: string; position: Vec3 };

/** One hit reaches every body tracking it within a tick or two: told again within this long, it is the same hit. */
const SAME_HIT_MS = 400;

/** Watches every body for hits between players; returns the stop. */
export function watchHits(bodies: readonly MinecraftBody[], log: RunLog): () => void {
  const last = new Map<string, number>();
  const offs = bodies.map((told) => {
    const on = (entity: Entity | undefined, source: Entity | undefined) => {
      if (entity?.type !== "player" || source?.type !== "player" || !entity.username || !source.username || entity === source) return;
      const key = `${source.username}>${entity.username}`, now = Date.now();
      if (now - (last.get(key) ?? 0) < SAME_HIT_MS) return;
      last.set(key, now);
      const p = entity.position, hit: Hit = { by: source.username, victim: entity.username, at: { x: p.x, y: p.y + 1, z: p.z } };
      const onlookers = bodies.flatMap((b) => {
        const e = b.bot.entity;
        return e && b.bot.health > 0 ? [{ name: b.name, eye: { x: e.position.x, y: e.position.y + EYE, z: e.position.z }, yaw: e.yaw }] : [];
      });
      const solid = (x: number, y: number, z: number) => told.bot.blockAt(new Vec3(x, y, z))?.boundingBox === "block";
      const seen = perceive(hit, onlookers, (from, to) => solidBlocksOnLine(from, to, solid) === 0);
      for (const { name, how, by, victim } of seen) bodies.find((b) => b.name === name)?.feel({ how, ...(how === "heard" ? {} : { by, victim }) });
      log.event({ type: "hit", agent: hit.by, victim: hit.victim, at: hit.at, perceived: seen.map(({ name, how, distance }) => ({ name, how, distance })) });
    };
    told.bot.on("entityHurt", on as never);
    return () => told.bot.off("entityHurt", on as never);
  });
  return () => { for (const off of offs) off(); };
}
