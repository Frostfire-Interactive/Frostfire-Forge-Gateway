/** The particles there are to use, and the pictures they are drawn with. It needs nothing of the game's other parts, so whatever
 *  shows particles can import it: importing npc.ts for them pulls the whole client in before its page is ready. */

import { particleImage } from "./particleimages.js";
import { changesOverLife, lifeStep, lookAt, mixColor } from "./particlelife.js";
import { CUT_STEPS, CUT_WAYS, cutPixels, cutSide, isCut, throwsOpen } from "./particlecut.js";
import { movesOf, stretchOf, turnOf } from "./particlemotion.js";
import { queueSprite, queueTurned } from "./glowqueue.js";
import { drawRing, drawStar, finenessOf, shapeOf } from "./particleshape.js";
import { smoothContext } from "./smoothcanvas.js";
import { inSpriteView } from "./spriteview.js";

// Particle object pool to avoid GC pressure
class ParticlePool {
  private pool: any[] = [];
  private poolSize = 2000;

  constructor() {
    // Pre-allocate particles
    for (let i = 0; i < this.poolSize; i++) {
      this.pool.push({
        currentLife: 0,
        lifetime: 0,
        size: 0,
        color: 'white',
        opacity: 1,
        visible: true,
        velocity: { x: 0, y: 0 },
        gravity: { x: 0, y: 0 },
        localposition: { x: 0, y: 0 },
        weather: 'none',
        zIndex: 0
      });
    }
  }

  acquire(): any {
    return this.pool.length > 0 ? this.pool.pop() : this.createNew();
  }

  release(particle: any): void {
    if (this.pool.length < this.poolSize) {
      this.pool.push(particle);
    }
  }

  private createNew(): any {
    return {
      currentLife: 0,
      lifetime: 0,
      size: 0,
      color: 'white',
      opacity: 1,
      visible: true,
      velocity: { x: 0, y: 0 },
      gravity: { x: 0, y: 0 },
      localposition: { x: 0, y: 0 },
      weather: 'none',
      zIndex: 0
    };
  }
}

const particlePool = new ParticlePool();

const particleSpriteCache = new Map<string, ParticleSprite>();
/** A particle's picture: the square of `size` at (x, y) of a canvas, `half` of it to its middle. Small ones share a sheet
 *  (`shared`), and `fine` is how many of its pixels there are to one of `size`: the browser draws pictures from one canvas together, which costs a fraction of drawing each from its own. */
export type ParticleSprite = { canvas: HTMLCanvasElement; x: number; y: number; size: number; half: number; shared: boolean; blend: GlobalCompositeOperation; fine: number; /** the size of the shape it shows, for one that is cut (particlecut.ts) */ cut?: number };

const SHEET = 1024;
/** The largest picture put on a sheet. */
const SHEET_PICTURE = 128;
/** Empty pixels kept round each, so an enlarged one never picks up its neighbor. */
const SHEET_GAP = 2;
let sheet: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; x: number; y: number; row: number } | null = null;

/** Puts a finished picture on the sheet there is room on, or leaves it on its own canvas when it is large. */
function placed(picture: HTMLCanvasElement, size: number): Pick<ParticleSprite, "canvas" | "x" | "y" | "shared"> {
  if (size > SHEET_PICTURE) return { canvas: picture, x: 0, y: 0, shared: false };
  if (sheet && sheet.x + size > SHEET) { sheet.x = 0; sheet.y += sheet.row + SHEET_GAP; sheet.row = 0; }
  if (!sheet || sheet.y + size > SHEET) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = SHEET;
    sheet = { canvas, ctx: smoothContext(canvas)!, x: 0, y: 0, row: 0 };
  }
  const { canvas, x, y } = sheet;
  sheet.ctx.drawImage(picture, x, y);
  sheet.x += size + SHEET_GAP;
  sheet.row = Math.max(sheet.row, size);
  return { canvas, x, y, shared: true };
}

/** What the world's own canvas has besides a 2D canvas's ways (glworld/context.ts). */
type Squares = { drawSquare(source: HTMLCanvasElement, sx: number, sy: number, side: number, x: number, y: number, size: number): boolean };

/** Draws a particle's picture with its middle at (cx, cy). */
export function drawSprite(ctx: CanvasRenderingContext2D, s: ParticleSprite, cx: number, cy: number): void {
  if (!inSpriteView(cx, cy, s.half)) return;
  const side = s.size * s.fine, smooth = ctx.imageSmoothingEnabled;
  if (s.fine > 1) ctx.imageSmoothingEnabled = true;
  const quick = ctx as Partial<Squares>;
  if (!quick.drawSquare?.(s.canvas, s.x, s.y, side, cx - s.half, cy - s.half, s.size)) ctx.drawImage(s.canvas, s.x, s.y, side, side, cx - s.half, cy - s.half, s.size, s.size);
  if (s.fine > 1) ctx.imageSmoothingEnabled = smooth;
}

type Turns = { drawTurned(source: HTMLCanvasElement, sx: number, sy: number, side: number, cx: number, cy: number, length: number, width: number, cos: number, sin: number): boolean };

/** Draws one particle that is out, with its middle at (cx, cy), and queues it for the light when it glows (`glow`: the transform). */
export function drawParticle(ctx: CanvasRenderingContext2D, particle: any, p: any, s: ParticleSprite, cx: number, cy: number, glow: DOMMatrix | null, alpha: number): void {
  const big = p.big ?? 1;
  if (!isCut(particle.shape) || s.cut === undefined) {
    const shown = big === 1 ? s : { ...s, size: s.size * big, half: s.half * big, fine: s.fine / big };
    drawSprite(ctx, shown, cx, cy);
    if (glow) queueSprite(glow, shown, cx, cy, alpha);
    return;
  }
  // (one picture serves every size it has)
  const from = Number(particle.size) || 5, to = Number(particle.size_end) || from, left = Math.max(0, p.currentLife / p.lifetime), now = to + (from - to) * (throwsOpen(particle.shape) ? left * left * left : left);
  const width = s.size * (now / s.cut) * big, length = width * stretchOf(particle, p), angle = turnOf(particle, p);
  if (!inSpriteView(cx, cy, width / 2)) return;
  const side = s.size * s.fine, quick = ctx as Partial<Turns>, cos = Math.cos(angle), sin = Math.sin(angle);
  if (!quick.drawTurned?.(s.canvas, s.x, s.y, side, cx, cy, length, width, cos, sin)) {
    const smooth = ctx.imageSmoothingEnabled;
    ctx.save();
    ctx.transform(cos, sin, -sin, cos, cx, cy);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(s.canvas, s.x, s.y, side, side, -length / 2, -width / 2, length, width);
    ctx.restore();
    ctx.imageSmoothingEnabled = smooth;
  }
  if (glow) queueTurned(glow, s, cx, cy, length, width, angle, alpha);
}

function colorToRgba(color: string, alpha: number): string {
  return `rgba(${rgbOf(color).join(",")},${alpha})`;
}

export function rgbOf(color: string): [number, number, number] {
  let r = 255, g = 255, b = 255;
  if (color && color[0] === "#") {
    let hex = color.slice(1);
    if (hex.length === 3) hex = hex.split("").map((c) => c + c).join("");
    const n = parseInt(hex, 16);
    if (!isNaN(n)) { r = (n >> 16) & 0xff; g = (n >> 8) & 0xff; b = n & 0xff; }
  } else if (color) {
    const probe = document.createElement("canvas").getContext("2d")!;
    probe.fillStyle = color;
    const resolved = probe.fillStyle;
    if (resolved[0] === "#") {
      const n = parseInt(resolved.slice(1), 16);
      r = (n >> 16) & 0xff; g = (n >> 8) & 0xff; b = n & 0xff;
    }
  }
  return [r, g, b];
}

function addFeatheredStops(gradient: CanvasGradient, color: string): void {
  gradient.addColorStop(0, colorToRgba(color, 0.55));
  gradient.addColorStop(0.15, colorToRgba(color, 0.4));
  gradient.addColorStop(0.35, colorToRgba(color, 0.2));
  gradient.addColorStop(0.6, colorToRgba(color, 0.07));
  gradient.addColorStop(1, colorToRgba(color, 0));
}

function glowReach(radius: number, glowRadius: number): number {
  return glowRadius > 0 ? glowRadius : Math.max(6, radius * 2);
}

/** How far the halo of a static light is drawn. One that lights the ground (lightmap.ts) keeps it close: the ground shows its
 *  reach, and wide halos of lights that stand together would add up. */
function haloReach(particle: any): number {
  const reach = Number(particle.glow_radius) || 0;
  return Number(particle.ground_light) > 0 ? Math.min(reach, Number(particle.size) || 5) : reach;
}

/** A particle's Brightness: how much light the whole particle (core and glow) gives off; 1 = as drawn, 0 = none. */
function particleBrightness(particle: any): number {
  const v = particle?.brightness, n = Number(v);
  return v === null || v === undefined || v === "" || !Number.isFinite(n) ? 1 : Math.max(0, n);
}

function getParticleSprite(color: string, radius: number, glowIntensity: number, glowRadius: number = 0, brightness: number = 1, image: unknown = null, blend: unknown = "light", shape: unknown = "round", oval: { x: number; y: number } | null = null): ParticleSprite {
  const img = particleImage(image);
  // an image is always drawn as it is
  const normal = !!img || blend === "normal", drawn = img ? "round" : shapeOf(shape), star = drawn === "star", ring = drawn === "ring";
  const ringX = ring ? Number(oval?.x) || radius * 2 : 0, ringY = ring ? Number(oval?.y) || radius * 2 : 0;
  const key = `${color}|${radius}|${glowIntensity}|${glowRadius}|${brightness}|${img ? image : ""}|${normal ? "n" : "l"}${star ? "s" : ""}${ring ? `o${ringX}x${ringY}` : ""}`;
  const cached = particleSpriteCache.get(key);
  if (cached) return cached;

  // an image: its half extent (the longer side) takes the place of the dot's radius for the glow and the canvas
  const imgW = img ? Math.max(1, radius * 2) : 0, imgH = img ? Math.max(1, imgW * img.naturalHeight / img.naturalWidth) : 0;
  const body = img ? Math.max(imgW, imgH) / 2 : ring ? Math.max(ringX, ringY) / 2 : radius;

  const reach = glowIntensity > 0 ? glowReach(body, glowRadius) : 0;
  const outer = body + reach;
  const sizeCss = Math.ceil(2 * outer) + 2;
  const half = sizeCss / 2, fine = img ? 1 : finenessOf(drawn, sizeCss);

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, sizeCss * fine);
  canvas.height = Math.max(1, sizeCss * fine);
  const sctx = smoothContext(canvas)!;
  sctx.scale(fine, fine);
  sctx.globalCompositeOperation = "lighter";

  if (glowIntensity > 0 && !ring) {
    const halo = sctx.createRadialGradient(half, half, 0, half, half, outer);
    const edge = Math.min(0.95, body / outer);
    halo.addColorStop(0, colorToRgba(color, 0.5));
    halo.addColorStop(edge, colorToRgba(color, 0.32));
    halo.addColorStop(edge + (1 - edge) * 0.35, colorToRgba(color, 0.12));
    halo.addColorStop(edge + (1 - edge) * 0.7, colorToRgba(color, 0.03));
    halo.addColorStop(1, colorToRgba(color, 0));
    sctx.fillStyle = halo;
    const whole = Math.floor(glowIntensity), frac = glowIntensity - whole;
    for (let g = 0; g < whole + (frac > 0 ? 1 : 0); g++) {
      sctx.globalAlpha = g < whole ? 0.5 : frac * 0.5;
      sctx.fillRect(0, 0, sizeCss, sizeCss);
    }
  }

  // The particle itself: its image as it is (pixel art: not smoothed), or the feathered core.
  sctx.globalAlpha = 1;
  if (img) {
    sctx.globalCompositeOperation = "source-over";
    sctx.imageSmoothingEnabled = false;
    sctx.drawImage(img, half - imgW / 2, half - imgH / 2, imgW, imgH);
  } else if (ring) {
    drawRing(sctx, { width: ringX, height: ringY, thickness: radius * 2, color: rgbOf(color), reach, glow: glowIntensity }, sizeCss);
  } else if (star) {
    drawStar(sctx, half, radius, color);
  } else {
    const gradient = sctx.createRadialGradient(half, half, 0, half, half, radius);
    addFeatheredStops(gradient, color);
    sctx.fillStyle = gradient;
    sctx.beginPath();
    sctx.arc(half, half, radius, 0, Math.PI * 2);
    sctx.fill();
  }

  let out = canvas;
  if (brightness !== 1) {
    out = document.createElement("canvas");
    out.width = canvas.width;
    out.height = canvas.height;
    const bctx = smoothContext(out)!;
    bctx.globalCompositeOperation = "lighter";
    const whole = Math.floor(brightness), frac = brightness - whole;
    for (let b = 0; b < whole + (frac > 0 ? 1 : 0); b++) {
      bctx.globalAlpha = b < whole ? 1 : frac;
      bctx.drawImage(canvas, 0, 0);
    }
  }

  const sprite: ParticleSprite = { ...placed(out, sizeCss * fine), size: sizeCss, half, blend: normal ? "source-over" : "lighter", fine };
  particleSpriteCache.set(key, sprite);
  return sprite;
}

type SpritesByAge = (p?: { lifetime: number; currentLife: number }) => ParticleSprite;
const LOOKS = ["color", "color_end", "size", "size_end", "glow_intensity", "glow_radius", "brightness", "image", "blend", "shape", "spread", "core"] as const;
/** The pictures last worked out for a particle, with what they were made from: asked for every frame, by everything that has it. */
const madeFor = new WeakMap<object, { of: unknown[]; sprites: SpritesByAge }>();

/** The pictures of a particle by its age: one, or one for each step of a life in which it changes (particlelife.ts). */
function particleSprites(particle: any): SpritesByAge {
  const img = particleImage(particle.image), known = madeFor.get(particle);
  if (known && known.of[LOOKS.length] === img && LOOKS.every((k, i) => known.of[i] === particle[k])) return known.sprites;
  const sprites = spritesByAge(particle);
  madeFor.set(particle, { of: [...LOOKS.map((k) => particle[k]), img], sprites });
  return sprites;
}

/** The oval a ring follows, at a share of its full size. */
export const ovalOf = (particle: any, share = 1): { x: number; y: number } => ({ x: (Number(particle?.spread?.x) || 0) * share, y: (Number(particle?.spread?.y) || 0) * share });

const cuts = new Map<string, ParticleSprite[]>();

/** The pictures of a particle that is cut to a shape: every way it is cut and every step of its life, on one canvas. */
function cutSprites(particle: any): SpritesByAge {
  const size = Math.max(Number(particle.size) || 5, Number(particle.size_end) || 0), glow = Number(particle.glow_intensity) || 0, core = movesOf(particle).core;
  const reach = glow > 0 ? Math.min(2, (Number(particle.glow_radius) || size * 0.35) / (size / 2)) : 0, margin = Math.max(0.1, reach), bright = particleBrightness(particle);
  const color = String(particle.color || "#ffffff"), end = particle.color_end ? String(particle.color_end) : color, side = cutSide(particle.shape, size, margin);
  const key = [particle.shape, size, glow, reach, core, bright, color, end, particle.blend].join("|");
  let made = cuts.get(key);
  if (!made) {
    const canvas = document.createElement("canvas"), whole = size * (1 + margin);
    canvas.width = side * CUT_STEPS;
    canvas.height = side * CUT_WAYS;
    const ctx = canvas.getContext("2d")!, sheet = ctx.createImageData(canvas.width, canvas.height);
    made = [];
    for (let way = 0; way < CUT_WAYS; way++) for (let step = 0; step < CUT_STEPS; step++) {
      const share = step / (CUT_STEPS - 1), px = cutPixels({ shape: particle.shape, core, glow, reach, brightness: bright }, rgbOf(mixColor(color, end, share)), way, side, margin, share);
      for (let y = 0; y < side; y++) sheet.data.set(px.subarray(y * side * 4, (y + 1) * side * 4), ((way * side + y) * canvas.width + step * side) * 4);
      made.push({ canvas, x: step * side, y: way * side, size: whole, half: whole / 2, shared: true, blend: particle.blend === "normal" ? "source-over" : "lighter", fine: side / whole, cut: size });
    }
    ctx.putImageData(sheet, 0, 0);
    if (cuts.size > 200) cuts.clear();
    cuts.set(key, made);
  }
  const all = made;
  return (p?: any) => all[p ? (p.way ?? 0) * CUT_STEPS + Math.min(CUT_STEPS - 1, Math.max(0, Math.floor((1 - p.currentLife / p.lifetime) * CUT_STEPS))) : 0]!;
}

function spritesByAge(particle: any): SpritesByAge {
  if (isCut(particle.shape) && !particleImage(particle.image)) return cutSprites(particle);
  const size = Number(particle.size) || 5, reach = Number(particle.glow_radius) || 0;
  const make = (color: string, at: number) => getParticleSprite(color, at / 2, Number(particle.glow_intensity) || 0, reach * at / size, particleBrightness(particle), particle.image, particle.blend, particle.shape, ovalOf(particle, at / size));
  if (!changesOverLife(particle)) {
    const always = make(particle.color || "white", size);
    return () => always;
  }
  const made: ParticleSprite[] = [];
  return (p) => {
    const step = p ? lifeStep(p.lifetime, p.currentLife) : 0;
    if (made[step]) return made[step];
    const look = lookAt(particle, step);
    // (whole halves of a pixel, so few pictures are kept)
    return made[step] = make(look.color, Math.max(1, Math.round(look.size * 2) / 2));
  };
}

export { particlePool, getParticleSprite, haloReach, particleSprites, particleBrightness };
