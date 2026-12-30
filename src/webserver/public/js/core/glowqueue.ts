import { inSpriteView } from "./spriteview.js";

/** `from`: the picture is this square of `img` (a sheet of small ones), or this part of it that is `high`, not the whole of it. */
/** `under`: it belongs to a character, so what covers that character covers it too (lightmap.ts). */
/** `own`: it is on the local player, who is not moved between two pixels as the world is (renderer.ts withPlayer). */
export type GlowDraw = { under?: boolean; own?: boolean; from?: { x: number; y: number; size: number; high?: number }; img: CanvasImageSource; m: DOMMatrix; x: number; y: number; w: number; h: number; a: number };

let queue: GlowDraw[] = [];

let glowing = true;
/** Whether it is dark enough for what glows to be drawn again: by day nothing is queued. */
export const isGlowing = (): boolean => glowing;
export function setGlowing(on: boolean): void {
  glowing = on;
}

let resting = false;
/** Whether the light is left as it is in this frame (lightrate.ts), so that nothing is queued for it. */
export function restGlows(on: boolean): void {
  resting = on;
}

/** What would be queued for the light by `draw`, which is not: it is a second picture of what is queued already. */
export function glowsOf(draw: () => void): GlowDraw[] {
  const held = queue;
  queue = [];
  try {
    draw();
    return queue;
  } finally {
    queue = held;
  }
}

/** Queues a part of a canvas (its size on the screen, too) that shines at (x, y) of the screen. */
export function queueShine(img: HTMLCanvasElement, from: { x: number; y: number }, x: number, y: number, w: number, h: number, a: number): void {
  if (glowing && !resting) queue.push({ img, m: new DOMMatrix(), x, y, w, h, a, under: true, own, from: { ...from, size: w, high: h } });
}

let under = false;
/** Whether what is queued from now on belongs to a character. */
export function glowsUnder(on: boolean): void {
  under = on;
}
let own = false;
/** Whether what is queued from now on is on the local player. */
export function glowsOwn(on: boolean): void {
  own = on;
}
/** Whether anything queued this frame has to be hidden where a roof or a tree covers it. */
export const anyUnder = (): boolean => queue.some((g) => g.under);

/** Queues one glowing sprite as just drawn: m is the drawing context's transform (getTransform(), once per batch). */
export function queueGlow(m: DOMMatrix, img: CanvasImageSource, x: number, y: number, w: number, h: number, a: number): void {
  if (glowing && !resting && a > 0.003) queue.push({ img, m, x, y, w, h, a, under, own });
}

/** Queues a glowing particle's picture (particlesprites.ts) as just drawn, with its middle at (cx, cy). */
export function queueSprite(m: DOMMatrix, s: { canvas: CanvasImageSource; x: number; y: number; size: number; half: number; shared: boolean; fine: number }, cx: number, cy: number, a: number): void {
  if (glowing && !resting && a > 0.003 && inSpriteView(cx, cy, s.half)) queue.push({ img: s.canvas, m, x: cx - s.half, y: cy - s.half, w: s.size, h: s.size, a, under, own, ...(s.shared ? { from: { x: s.x, y: s.y, size: s.size * s.fine } } : null) });
}

/** The same for one that is turned by `angle`, `length` by `width` large (particlecut.ts). */
export function queueTurned(m: DOMMatrix, s: { canvas: CanvasImageSource; x: number; y: number; size: number; fine: number }, cx: number, cy: number, length: number, width: number, angle: number, a: number): void {
  if (!glowing || resting || a <= 0.003 || !inSpriteView(cx, cy, Math.max(length, width) / 2)) return;
  const turned = DOMMatrix.fromMatrix(m).translateSelf(cx, cy).rotateSelf(angle * (180 / Math.PI));
  queue.push({ img: s.canvas, m: turned, x: -length / 2, y: -width / 2, w: length, h: width, a, under, own, from: { x: s.x, y: s.y, size: s.size * s.fine } });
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
  if (!resting) paints.push({ m, paint });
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
  if (!resting && a > 0.003) lights.push({ img, m, x, y, w, h, a });
}

/** This frame's light queue, emptied for the next frame. */
export function takeLights(): GlowDraw[] {
  const out = lights;
  lights = [];
  return out;
}
