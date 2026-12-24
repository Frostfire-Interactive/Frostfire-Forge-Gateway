/** `from`: the picture is this square of `img` (a sheet of small ones), not the whole of it. */
export type GlowDraw = { from?: { x: number; y: number; size: number }; img: CanvasImageSource; m: DOMMatrix; x: number; y: number; w: number; h: number; a: number };

let queue: GlowDraw[] = [];

/** Queues one glowing sprite as just drawn: m is the drawing context's transform (getTransform(), once per batch). */
export function queueGlow(m: DOMMatrix, img: CanvasImageSource, x: number, y: number, w: number, h: number, a: number): void {
  if (a > 0.003) queue.push({ img, m, x, y, w, h, a });
}

/** Queues a glowing particle's picture (particlesprites.ts) as just drawn, with its middle at (cx, cy). */
export function queueSprite(m: DOMMatrix, s: { canvas: CanvasImageSource; x: number; y: number; size: number; half: number; shared: boolean }, cx: number, cy: number, a: number): void {
  if (a > 0.003) queue.push({ img: s.canvas, m, x: cx - s.half, y: cy - s.half, w: s.size, h: s.size, a, ...(s.shared ? { from: s } : null) });
}

/** This frame's queue, emptied for the next frame. */
export function takeGlows(): GlowDraw[] {
  const out = queue;
  queue = [];
  return out;
}

export type ScenePaint = { m: DOMMatrix; paint: (ctx: CanvasRenderingContext2D) => void };
let paints: ScenePaint[] = [];

/** Queues something that must be seen in the dark (the ground a boss marks), painted again above the darkness as strongly
 *  as it is dark. */
export function queuePaint(m: DOMMatrix, paint: ScenePaint["paint"]): void {
  paints.push({ m, paint });
}

/** This frame's paints, emptied for the next frame. */
export function takePaints(): ScenePaint[] {
  const out = paints;
  paints = [];
  return out;
}

let lights: GlowDraw[] = [];

/** Queues light falling on the scene, as just placed: drawn on the colour-dodge layer, which brightens what the
 *  night darkened and keeps its texture (the lamps' light). The image's colour c gains 1 / (1 - c). */
export function queueLight(m: DOMMatrix, img: CanvasImageSource, x: number, y: number, w: number, h: number, a: number): void {
  if (a > 0.003) lights.push({ img, m, x, y, w, h, a });
}

/** This frame's light queue, emptied for the next frame. */
export function takeLights(): GlowDraw[] {
  const out = lights;
  lights = [];
  return out;
}
