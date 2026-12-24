/** Which way a character's shadow falls, how long it is and how dark. No page needed: the game and the tests use the same. */

/** A light that throws shadows: where it stands on the ground, how far it reaches, how strong it is now (0 to 1). */
export interface CastLight { x: number; y: number; reach: number; power: number }

/** A shadow laid out from the feet: its direction (radians), its length in pixels, and how dark (0 to 1). */
export interface Cast { angle: number; length: number; dark: number }

/** Pixels: the longest a shadow gets, and how near a light's middle its shadow begins to shrink under the feet. */
const LONGEST = 44, UNDER = 6;

/** The one shadow that all the lights round (x, y) throw together, and how much light falls there (0 to 1). Each pushes away
 *  from itself, the nearer the harder, so walking from one to the next turns the shadow round, and between two alike it is gone. */
export function castBy(lights: readonly CastLight[], x: number, y: number): { cast: Cast | null; lit: number } {
  let px = 0, py = 0, all = 0, far = 0;
  for (const light of lights) {
    const dx = x - light.x, dy = y - light.y, away = Math.hypot(dx, dy);
    if (away >= light.reach) continue;
    const near = 1 - away / light.reach, push = light.power * near ** 1.5;
    all += push;
    far += push * away;
    if (away > 0) {
      const turn = push * (away / (away + UNDER));
      px += dx / away * turn;
      py += dy / away * turn;
    }
  }
  if (all <= 0) return { cast: null, lit: 0 };
  // (dark over most of the way to the light, and gone only where it no longer reaches)
  const left = 1 - Math.min(1, Math.hypot(px, py)), dark = 1 - left * left;
  const length = Math.min(LONGEST, 8 + (far / all) * 0.55);
  return { cast: dark < 0.02 ? null : { angle: Math.atan2(py, px), length, dark }, lit: Math.min(1, all) };
}

/** The shadow the sun throws, from how far it moves the map's own shadows (shadows.ts). */
export function castBySun(sun: { offsetX: number; offsetY: number; alpha: number }, full: number): Cast | null {
  const length = Math.hypot(sun.offsetX, sun.offsetY), dark = full > 0 ? Math.min(1, sun.alpha / full) : 0;
  return dark < 0.02 || length < 1 ? null : { angle: Math.atan2(sun.offsetY, sun.offsetX), length: Math.min(LONGEST, length * 2), dark };
}

/** How dark the shadow under the feet is: by day `day`, in the dark `night`, and up to `day` again where a light falls. */
export function underFeet(day: number, night: number, darkness: number, lit: number): number {
  const by = day + (night - day) * Math.min(1, Math.max(0, darkness));
  return by + Math.max(0, day - by) * Math.min(1, Math.max(0, lit));
}

/** How someone's outline is laid on the ground, `tall` pixels high: `across` is where a pixel to its right goes, `along` a pixel
 *  up from its feet. Falling up or down the screen it keeps its width; to a side it is as thin as a body seen from above. */
export function layOut(angle: number, length: number, tall: number): { across: { x: number; y: number }; along: { x: number; y: number } } {
  const cos = Math.cos(angle), sin = Math.sin(angle), steep = Math.abs(sin), share = length / Math.max(1, tall);
  return { across: { x: 0.35 + 0.65 * steep, y: -cos * (sin < 0 ? -1 : 1) * 0.45 * (1 - steep) }, along: { x: cos * share, y: sin * share } };
}
