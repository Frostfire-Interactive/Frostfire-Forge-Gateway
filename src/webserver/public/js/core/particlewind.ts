// How the wind carries a particle that is affected by weather. Each particle is carried on its own: it takes a moment to
// catch the wind (so a stream bends away from where it is emitted rather than leaving in a straight line), some particles
// are lighter than others and go faster, and each one flutters across the wind on its own slow eddy, so a stream spreads
// into a drifting, wavering plume instead of a straight diagonal line. The wind also takes over from a particle's own
// motion: smoke that rises out of a chimney bends over and is carried off nearly level, as real smoke is, instead of
// rising at the same slant for its whole life. The gusts are the wind's own slow, uneven curve
// (windgust.ts), the one the wind streaks and wind sound follow.

/** How fast the wind carries a particle, in px per second for each mph (as before). */
export const WIND_PX_PER_MPH = 0.5;
/** How long a particle takes to catch most of a change in the wind, in seconds. */
const CATCH_SECONDS = 0.5;
/** How much faster a gust at its full strength carries particles. */
const GUST_BOOST = 0.6;
/** How far a particle's eddy swings it across the wind, as a share of the wind's speed. */
const FLUTTER = 0.55;
/** How fast a full wind takes over from a particle's own motion (per second), and the wind (mph) that is a full one. */
const TAKEOVER = 1.4, TAKEOVER_FULL_MPH = 15;
/** How much of its own emitted motion a particle keeps in a full wind: smoke still rises a little, a leaf still falls. */
const KEEP = 0.25;

/** The wind's direction as a unit step, x then y; none for a weather with no direction. */
const DIRECTIONS: Record<string, readonly [number, number]> = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };

/** What a particle keeps of the wind between frames. */
export interface WindCarried {
  localposition: { x: number; y: number };
  /** The wind's push on it now (px/s), eased toward what the wind would carry it at. */
  windVx?: number;
  windVy?: number;
  /** Its own draw of how light it is and how it flutters, 0 to 1. */
  windSeed?: number;
  /** Its own motion (px/s), which the wind takes over from; and that motion as it was emitted. */
  velocity?: { x: number; y: number };
  windV0x?: number;
  windV0y?: number;
}

/** A fresh particle has not caught the wind yet, and draws its own seed. */
export function resetWind(p: WindCarried, random: () => number = Math.random): void {
  p.windVx = 0;
  p.windVy = 0;
  p.windSeed = random();
  // (called once its own motion is set)
  p.windV0x = p.velocity?.x ?? 0;
  p.windV0y = p.velocity?.y ?? 0;
}

/** The push (px/s) the wind would carry a particle at now, along the wind and across it. */
export function windTarget(mph: number, direction: string | null, gust: number, seed: number, seconds: number): { x: number; y: number } {
  const dir = DIRECTIONS[String(direction ?? "").toLowerCase()];
  const speed = Math.max(0, Number(mph) || 0) * WIND_PX_PER_MPH;
  if (!dir || speed <= 0) return { x: 0, y: 0 };
  // lighter particles (a higher seed) are carried faster: 0.7 to 1.3 of the wind
  const weight = 0.7 + 0.6 * seed;
  // the gust, and a little of each particle's own unsteadiness along the wind
  const along = speed * weight * (1 + GUST_BOOST * Math.max(0, Math.min(1, gust))) * (1 + 0.15 * Math.sin(seconds * (1.1 + seed) + seed * 40));
  // its eddy: two slow swings of its own rate and phase, across the wind
  const rate = 0.9 + 1.4 * seed;
  const across = speed * FLUTTER * (Math.sin(seconds * rate + seed * 97) * 0.75 + Math.sin(seconds * rate * 2.3 + seed * 53) * 0.25);
  return { x: dir[0] * along - dir[1] * across, y: dir[1] * along + dir[0] * across };
}

/** Moves a particle on by the wind for `dt` seconds. `seconds` is the time now; `gust` the wind's gust now (0 to 1). */
export function carryByWind(p: WindCarried, mph: number, direction: string | null, gust: number, dt: number, seconds: number): void {
  if (p.windSeed === undefined) resetWind(p);
  const target = windTarget(mph, direction, gust, p.windSeed!, seconds);
  const k = 1 - Math.exp(-Math.max(0, dt) / CATCH_SECONDS);
  p.windVx = (p.windVx ?? 0) + (target.x - (p.windVx ?? 0)) * k;
  p.windVy = (p.windVy ?? 0) + (target.y - (p.windVy ?? 0)) * k;
  p.localposition.x += p.windVx * dt;
  p.localposition.y += p.windVy * dt;
  // The wind takes over from its own motion, down to a share of what it was emitted with.
  if (p.velocity) {
    const share = Math.min(1, Math.max(0, Number(mph) || 0) / TAKEOVER_FULL_MPH);
    const fade = Math.exp(-TAKEOVER * share * Math.max(0, dt));
    const floorX = (p.windV0x ?? 0) * (1 - (1 - KEEP) * share), floorY = (p.windV0y ?? 0) * (1 - (1 - KEEP) * share);
    p.velocity.x = floorX + (p.velocity.x - floorX) * fade;
    p.velocity.y = floorY + (p.velocity.y - floorY) * fade;
  }
}
