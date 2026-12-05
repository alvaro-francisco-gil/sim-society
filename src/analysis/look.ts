/**
 * Where an agent looks, in Minecraft's convention (mineflayer's bot.lookAt): yaw 0 faces -z, and
 * yaw grows counter-clockwise; pitch 0 is level, positive up. Shared by both bodies and the analysis.
 */
export interface Look { yaw: number; pitch: number }

/** The yaw that faces from a point toward another, as mineflayer's lookAt computes it. */
export function yawToward(dx: number, dz: number): number { return Math.atan2(-dx, -dz); }

/** The unit vector a look points along. */
export function lookVector(l: Look): { x: number; y: number; z: number } {
  return { x: -Math.sin(l.yaw) * Math.cos(l.pitch), y: Math.sin(l.pitch), z: -Math.cos(l.yaw) * Math.cos(l.pitch) };
}

/** Degrees between where a look points, on the ground plane, and the direction to a point. */
export function angleTo(l: Look, dx: number, dz: number): number {
  const v = lookVector(l), h = Math.hypot(v.x, v.z), d = Math.hypot(dx, dz);
  if (h === 0 || d === 0) return 0;
  const cos = (v.x * dx + v.z * dz) / (h * d);
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}

/** Whom a spoken line is for: an agent it names, else the nearest one within reach. */
export function addressee(text: string, others: { name: string; distance: number }[], reach = 8): string | undefined {
  const named = others.find((o) => new RegExp(`\\b${o.name}\\b`, "i").test(text));
  if (named) return named.name;
  return others.filter((o) => o.distance <= reach).sort((a, b) => a.distance - b.distance)[0]?.name;
}
