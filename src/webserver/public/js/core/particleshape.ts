import { isCut, type CutShape } from "./particlecut.js";

/** What a particle without an image is drawn as: a soft round dot, a star (a glint with four points), a whole ring, or one of the
 *  shapes with a hard edge (particlecut.ts). */
export type ParticleShape = "round" | "star" | "ring" | CutShape;

export const shapeOf = (value: unknown): ParticleShape => (value === "star" || value === "ring" || isCut(value) ? value : "round");

/** Stars and rings are drawn this many times finer than the world's pixels, so their thin lines stay smooth when enlarged. */
export const FINE = 4;

/** How many times finer than the world's pixels a picture `side` px across is drawn. A small dot at the world's own pixels would
 *  be a blob of them once enlarged, larger than it is meant to be; a large one is soft enough without. */
export const finenessOf = (shape: ParticleShape, side: number): number => (shape !== "round" || side <= 14 ? FINE : side <= 32 ? 2 : 1);

type Rgb = [number, number, number];

/** How far a star's thin points are drawn in at the waist, as a share of its radius. */
const WAIST = 0.16;

/** Draws a star around the middle of a square picture whose half is `half`, its points reaching `radius`. */
export function drawStar(ctx: CanvasRenderingContext2D, half: number, radius: number, color: string): void {
  const waist = radius * WAIST;
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4, reach = i % 2 === 0 ? radius : waist * Math.SQRT2;
    const x = half + Math.cos(angle) * reach, y = half + Math.sin(angle) * reach;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
}

export interface Ring {
  /** The oval's width and height. */
  width: number;
  height: number;
  /** How thick the band is at the front. */
  thickness: number;
  color: Rgb;
  /** How far its glow reaches from the band, and how strong it is. */
  reach: number;
  glow: number;
}

/** The band's edges fade over this many pixels of the world. */
export const RING_SOFTNESS = 1.2;

const mix = (from: number, to: number, share: number): number => Math.round(from + (to - from) * share);

/** How far a ring looks tilted: 0 for a circle, towards 1 the flatter it is. */
const tiltOf = (ring: Ring): number => Math.min(1, Math.max(0, 1 - ring.height / Math.max(1, ring.width)));

/** The band's color from its back (0) to its front (1): a tilted ring is deeper at the back and catches the light at the front. */
export function ringShade(color: Rgb, tilt: number, at: number): Rgb {
  const towards = at * 2 - 1;
  return color.map((c) => (towards < 0 ? mix(c, (c * c * 0.94) / 255, Math.min(1, -towards * tilt * 1.6)) : mix(c, 255, towards * tilt))) as Rgb;
}

/** How far (u, v) is outside an oval around the middle, less than 0 within it. */
function outside(u: number, v: number, a: number, b: number): number {
  const slope = 2 * Math.hypot(u / (a * a), v / (b * b));
  return ((u / a) ** 2 + (v / b) ** 2 - 1) / Math.max(slope, 1 / Math.max(a, b));
}

const smooth = (t: number): number => { const s = Math.min(1, Math.max(0, t)); return s * s * (3 - 2 * s); };

/** A ring's pixels (red, green, blue, alpha) in a picture `size` of the world's pixels on a side, `fine` pixels to each. */
export function ringPixels(ring: Ring, size: number, fine = FINE, softness = RING_SOFTNESS): Uint8ClampedArray {
  const side = Math.round(size * fine), px = new Uint8ClampedArray(side * side * 4), half = size / 2, tilt = tiltOf(ring);
  const a = Math.max(1, ring.width / 2), b = Math.max(1, ring.height / 2);
  // seen from above and in front, the far side is thinner
  const front = ring.thickness, back = front * (1 - 0.7 * tilt);
  const innerA = Math.max(0.1, a - front * 0.95), innerB = Math.max(0.1, b - (front + back) / 2), shift = (back - front) / 2;
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const u = (x + 0.5) / fine - half, v = (y + 0.5) / fine - half;
      // less than 0 within the band
      const off = Math.max(outside(u, v, a, b), -outside(u, v - shift, innerA, innerB));
      const band = smooth(0.5 - off / softness);
      const near = ring.reach > 0 ? Math.max(0, 1 - Math.max(0, off) / ring.reach) : 0;
      const glow = Math.min(1, near * near * ring.glow * 0.5);
      const alpha = band + glow * (1 - band);
      if (alpha <= 0) continue;
      const shade = ringShade(ring.color, tilt, Math.min(1, Math.max(0, (v / b + 1) / 2))), i = (y * side + x) * 4;
      for (let c = 0; c < 3; c++) px[i + c] = (shade[c] * band + ring.color[c] * glow * (1 - band)) / alpha;
      px[i + 3] = alpha * 255;
    }
  }
  return px;
}

/** Draws a ring over the whole of a square picture `size` of the world's pixels on a side. */
export function drawRing(ctx: CanvasRenderingContext2D, ring: Ring, size: number): void {
  const image = ctx.createImageData(ctx.canvas.width, ctx.canvas.height, { colorSpace: "srgb" });
  image.data.set(ringPixels(ring, size, ctx.canvas.width / size));
  ctx.putImageData(image, 0, 0);
}
