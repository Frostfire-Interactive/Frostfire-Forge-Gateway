export type Facing = "up" | "down" | "left" | "right";
export interface Spot { x: number; y: number }
/** Where a particle sits for each way a character faces: null leaves it out, a missing one is its usual place. */
export type Directions = Partial<Record<Facing, Spot | null>>;

const FACINGS: Facing[] = ["up", "down", "left", "right"];

/** The way an animation faces, by the end of its name. A diagonal is the side it leans to; one with no direction keeps `last`. */
export function facingOf(animation: unknown, last: Facing = "down"): Facing {
  const end = String(animation ?? "").split("_").pop()!.toLowerCase();
  if (end.endsWith("left")) return "left";
  if (end.endsWith("right")) return "right";
  return end === "up" || end === "down" ? end : last;
}

/** The side of a character that is seen from behind them, north to south. */
export const otherWay = (facing: Facing): Facing => (facing === "up" ? "down" : facing === "down" ? "up" : facing);

/** A particle's directions as the server sent them, or null when it has none. */
export function directionsOf(raw: any): Directions | null {
  if (!raw || typeof raw !== "object") return null;
  const out: Directions = {};
  for (const facing of FACINGS) {
    if (raw[facing] === undefined) continue;
    out[facing] = raw[facing] ? { x: Number(raw[facing].x) || 0, y: Number(raw[facing].y) || 0 } : null;
  }
  return Object.keys(out).length > 0 ? out : null;
}

/** Where a particle sits on a character that faces `facing`: null when it is not drawn, undefined when it does not turn with them. */
export function spotFor(particle: any, facing: Facing | undefined): Spot | null | undefined {
  if (!facing || !particle?.directions) return undefined;
  const spot = particle.directions[facing];
  if (spot !== undefined) return spot;
  return { x: Number(particle.localposition?.x) || 0, y: Number(particle.localposition?.y) || 0 };
}
