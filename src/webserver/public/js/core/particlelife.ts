/** What a particle looks like as it ages, and how a flame's light wavers. No page needed: the game, the particle editor's
 *  preview and the tests use the same. */

/** A particle that changes is drawn in this many steps, each from a picture baked once. */
export const LIFE_STEPS = 12;

interface Changing { color?: unknown; color_end?: unknown; size?: unknown; size_end?: unknown }

/** Whether it ends its life in another color or size than it starts with. */
export const changesOverLife = (p: Changing): boolean => (!!p.color_end && p.color_end !== p.color) || (Number(p.size_end) > 0 && Number(p.size_end) !== (Number(p.size) || 5));

/** The share of its life a particle takes to appear when none is set, and the share it takes to fade away. */
export const FADE_IN = 0.4, FADE_OUT = 0.4;

/** How much of a particle shows at this point of its life, 0 to 1: it appears over `fadeIn` of its life, and fades away. */
export function shownAt(lifetime: number, left: number, fadeIn: unknown = FADE_IN, fadeOut = FADE_OUT): number {
  const n = Number(fadeIn), appears = lifetime * (fadeIn === null || fadeIn === undefined || !Number.isFinite(n) ? FADE_IN : Math.min(1, Math.max(0, n))), age = lifetime - left;
  return Math.max(0, Math.min(age < appears ? age / appears : 1, left / (lifetime * fadeOut)));
}

/** The step a particle is at: 0 as it starts, LIFE_STEPS - 1 as it ends. */
export function lifeStep(lifetime: number, left: number): number {
  const age = lifetime > 0 ? 1 - left / lifetime : 0;
  return Math.min(LIFE_STEPS - 1, Math.max(0, Math.floor(age * LIFE_STEPS)));
}

const channels = (color: string): number[] | null => {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim())?.[1];
  if (!hex) return null;
  const six = hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex;
  return [0, 2, 4].map((at) => parseInt(six.slice(at, at + 2), 16));
};

/** A color between two. One that is not written as #rrggbb cannot be mixed: it changes half way. */
export function mixColor(from: string, to: string, share: number): string {
  const a = channels(from), b = channels(to);
  if (!a || !b) return share < 0.5 ? from : to;
  return `#${a.map((v, i) => Math.round(v + (b[i]! - v) * share).toString(16).padStart(2, "0")).join("")}`;
}

/** Its color and size at a step of its life. */
export function lookAt(p: Changing, step: number): { color: string; size: number } {
  const share = step / (LIFE_STEPS - 1), size = Number(p.size) || 5, end = Number(p.size_end) > 0 ? Number(p.size_end) : size;
  const color = String(p.color || "#ffffff");
  return { color: p.color_end ? mixColor(color, String(p.color_end), share) : color, size: size + (end - size) * share };
}

/** A number from 0 to 1 for a whole number: always the same one, with no pattern to it. */
function chance(n: number, seed: number): number {
  let h = Math.imul(n | 0, 374761393) ^ Math.imul(seed | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Drifts between chance values, one for each whole `at`, without a corner: it never repeats, as waves would. */
function drift(at: number, seed: number): number {
  const n = Math.floor(at), f = at - n, ease = f * f * f * (f * (f * 6 - 15) + 10);
  return chance(n, seed) + (chance(n + 1, seed) - chance(n, seed)) * ease;
}

/** How a flame wavers right now: `level` is how bright it is (1 at its brightest, 1 - amount at its dimmest), `x` and `y`
 *  how far it leans (-amount to amount). It burns near its brightest, breathes slowly, shivers a little, and now and then a
 *  draft takes it down for a moment. `seed` keeps two torches from moving together. */
export function flickerAt(seed: number, seconds: number, amount: number): { level: number; x: number; y: number } {
  const s = Math.trunc(seed) * 16, t = seconds + (Math.abs(seed) % 97) * 0.37;
  const breath = drift(t * 1.3, s), shiver = drift(t * 5.5, s + 1), draft = Math.max(0, drift(t * 2.1, s + 2) - 0.72) / 0.28;
  return {
    level: 1 - amount * (0.35 * breath + 0.25 * shiver + 0.4 * draft),
    x: amount * (1.4 * drift(t * 1.7, s + 3) + 0.6 * drift(t * 4.3, s + 4) - 1),
    y: amount * (1.4 * drift(t * 1.9, s + 5) + 0.6 * drift(t * 4.7, s + 6) - 1),
  };
}

/** The seconds one float up and down takes when a particle does not say. */
export const HOVER_TIME = 4;

/** px a hovering particle is below its place right now (less than 0 above it). All that hover as far and as slowly do it together,
 *  so what is made of several particles stays in one piece. */
export function hoverAt(particle: any, seconds: number): number {
  const far = Number(particle?.hover) || 0;
  if (far <= 0) return 0;
  const time = Number(particle.hover_time) > 0 ? Number(particle.hover_time) : HOVER_TIME;
  return Math.sin((seconds / time) * Math.PI * 2) * far;
}

/** px a particle of a wavering flame is aside of its way: none where it starts, the most at its tip. */
export const swayOf = (lean: { x: number } | null, size: number, lifetime: number, left: number): number => (lean && lifetime > 0 ? lean.x * size * 0.45 * (1 - left / lifetime) : 0);
