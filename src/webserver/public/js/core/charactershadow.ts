/** The shadow of whoever stands in the world: players, NPCs, creatures. A soft one lies under the feet, fainter as it gets dark;
 *  their own outline falls over the ground, away from the sun or from the lights nearby. It is told what light there is (lightmap.ts) and imports nothing that
 *  needs the page: whoever draws a character imports this, and the page's parts must be ready before theirs. */

import { castBy, layOut, underFeet, type Cast, type CastLight } from "./castshadow.js";
import { paintSoft } from "./softpaint.js";
import { liveWeatherType } from "./liveweather.ts";

let strength = { day: 0.35, night: 0.12, lights: 0.85 };
/** What a shadow's length is multiplied by, and how blurred its edge is, in pixels. */
let length = 0.6, soft = 2.5;
/** How dark shadows are and how long (game settings, in percent), and how soft (in pixels). */
export function setShadowStrength(percent: { day?: unknown; night?: unknown; lights?: unknown; length?: unknown; softness?: unknown } | null | undefined): void {
  const number = (value: unknown, most: number, now: number) => (value !== null && value !== undefined && Number.isFinite(Number(value)) ? Math.min(most, Math.max(0, Number(value))) : now);
  length = number(percent?.length, 200, length * 100) / 100;
  const softness = number(percent?.softness, 10, soft);
  if (softness !== soft) outlines.clear();
  soft = softness;
  const share = (value: unknown, now: number) => (value !== null && value !== undefined && Number.isFinite(Number(value)) ? Math.min(1, Math.max(0, Number(value) / 100)) : now);
  strength = { day: share(percent?.day, strength.day), night: share(percent?.night, strength.night), lights: share(percent?.lights, strength.lights) };
}

let scene: { lights: CastLight[]; night: number; sun: Cast | null } = { lights: [], night: 0, sun: null };
/** What light there is, as of the frame just drawn: the lights on the ground, how dark it is (0 to 1), and the sun's shadow. */
export function setShadowScene(now: typeof scene): void { scene = now; }

/** One picture of someone, placed from the point on the ground they stand on. */
export interface FigurePart { image: HTMLImageElement; left: number; top: number; width: number; height: number }

/** The pictures of someone drawn in layers about a point `above` pixels over the ground, as they are this frame. */
export function figureOf(layers: any[], above: number, scale = 1): FigurePart[] {
  const parts: FigurePart[] = [];
  for (const layer of layers) {
    const frame = layer.frames[layer.currentFrame], image = frame?.imageElement;
    if (!image?.complete || !image.naturalWidth) continue;
    parts.push({ image, left: (-frame.width / 2 + (frame.offset?.x || 0)) * scale, top: (-frame.height / 2 + (frame.offset?.y || 0)) * scale - above, width: frame.width * scale, height: frame.height * scale });
  }
  return parts;
}

/** An outline, black, softened, thinning from the feet to the head. `x` and `y` are its corner from the point on the ground,
 *  `feet` where its lowest pixel is from there, `tall` how high it is. */
interface Outline { canvas: HTMLCanvasElement; x: number; y: number; feet: number; tall: number }
const KEPT = 600;
const outlines = new Map<string, Outline | null>();
const ids = new WeakMap<object, number>();
let nextId = 1;
const idOf = (image: object): number => { let id = ids.get(image); if (!id) ids.set(image, id = nextId++); return id; };

function outlineOf(parts: FigurePart[]): Outline | null {
  let key = "";
  for (const p of parts) key += `${idOf(p.image)},${p.left},${p.top},${p.width};`;
  const kept = outlines.get(key);
  if (kept !== undefined) return kept;
  if (outlines.size >= KEPT) outlines.clear();
  const made = bake(parts);
  outlines.set(key, made);
  return made;
}

function bake(parts: FigurePart[]): Outline | null {
  // (room for the blur to run out in)
  const room = Math.ceil(soft * 3) + 1;
  const left = Math.floor(Math.min(...parts.map((p) => p.left))) - room, top = Math.floor(Math.min(...parts.map((p) => p.top))) - room;
  const width = Math.ceil(Math.max(...parts.map((p) => p.left + p.width))) + room - left, height = Math.ceil(Math.max(...parts.map((p) => p.top + p.height))) + room - top;
  const flat = document.createElement("canvas"), canvas = document.createElement("canvas");
  flat.width = canvas.width = width;
  flat.height = canvas.height = height;
  const f = flat.getContext("2d", { willReadFrequently: true })!, g = canvas.getContext("2d")!;
  f.imageSmoothingEnabled = false;
  for (const p of parts) f.drawImage(p.image, p.left - left, p.top - top, p.width, p.height);
  const seen = f.getImageData(0, 0, width, height).data;
  let first = -1, last = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (seen[(y * width + x) * 4 + 3]! > 100) { if (first < 0) first = y; last = y; break; }
  if (first < 0) return null;
  f.globalCompositeOperation = "source-in";
  f.fillStyle = "#000";
  f.fillRect(0, 0, width, height);
  paintSoft(g, soft, "#000", () => g.drawImage(flat, 0, 0));
  g.globalCompositeOperation = "destination-in";
  const thins = g.createLinearGradient(0, last, 0, first);
  thins.addColorStop(0, "rgba(0,0,0,1)");
  thins.addColorStop(0.5, "rgba(0,0,0,0.6)");
  thins.addColorStop(1, "rgba(0,0,0,0.1)");
  g.fillStyle = thins;
  g.fillRect(0, 0, width, height);
  return { canvas, x: left, y: top, feet: top + last + 1, tall: last - first + 1 };
}

/** The soft shade under the feet, baked once. */
let shade: HTMLCanvasElement | null = null;
function underShade(): HTMLCanvasElement {
  if (shade) return shade;
  shade = document.createElement("canvas");
  shade.width = shade.height = 64;
  const g = shade.getContext("2d")!, fall = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [at, dark] of [[0, 1], [0.35, 0.85], [0.6, 0.45], [0.82, 0.12], [1, 0]] as const) fall.addColorStop(at, `rgba(0,0,0,${dark})`);
  g.fillStyle = fall;
  g.fillRect(0, 0, 64, 64);
  return shade;
}

function drawCast(ctx: CanvasRenderingContext2D, x: number, y: number, outline: Outline, cast: Cast, alpha: number): void {
  if (alpha < 0.01 || length <= 0) return;
  // (a big creature's is as much longer as it is taller than a player, about 45 pixels)
  const { across, along } = layOut(cast.angle, cast.length * length * Math.max(1, outline.tall / 45), outline.tall);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.globalAlpha *= Math.min(1, alpha);
  // (from a little above the lowest pixel, so it begins under the feet and not beside them)
  ctx.transform(across.x, across.y, -along.x, -along.y, x, y + outline.feet - 2);
  ctx.drawImage(outline.canvas, outline.x, outline.y - outline.feet);
  ctx.restore();
}

/** Draws the shadow of someone who stands at (x, y). `share` is less for what floats over the ground; without a figure
 *  nothing falls away from the light. */
export function drawCharacterShadow(ctx: CanvasRenderingContext2D, x: number, y: number, halfWidth = 15, halfHeight = 5, share = 1, figure: FigurePart[] = []): void {
  const storm = liveWeatherType() === "thunderstorm", dark = scene.night;
  const { cast, lit } = dark > 0.01 ? castBy(scene.lights, x, y) : { cast: null, lit: 0 };
  const sun = storm ? null : scene.sun, outline = (sun || cast) && figure.length ? outlineOf(figure) : null;
  if (outline && sun) drawCast(ctx, x, y, outline, sun, strength.day * sun.dark * share);
  if (outline && cast) drawCast(ctx, x, y, outline, cast, strength.lights * cast.dark * Math.min(1, dark * 1.5) * share);
  // (under a thunderstorm's cloud there is only the shadow that lights throw)
  const under = (storm ? strength.day * lit : underFeet(strength.day, strength.night, dark, lit)) * share;
  if (under < 0.01) return;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.globalAlpha *= Math.min(1, under * 1.4);
  ctx.drawImage(underShade(), x - halfWidth, y - halfHeight * 1.2, halfWidth * 2, halfHeight * 2.4);
  ctx.restore();
}
