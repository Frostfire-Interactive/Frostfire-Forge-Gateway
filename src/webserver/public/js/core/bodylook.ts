import { drawEyes, eyesIn, type Eyes } from "./bodyeyes.js";
import { drawSmoke } from "./bodysmoke.js";
import { artOf, pixelsOf, type Art } from "./pictureart.js";
import { isTouchScreen } from "./touchscreen.js";
import { glowsUnder, queueGlow } from "./glowqueue.js";
import { placeOn, sizeOf, unscaleBody } from "./playersize.js";

// How buffs change the character itself: colored all over, seen through, with light along its edge, flames about it and burning eyes. The server sends
// it with an effect as `body` (its systems/bodylook.ts). It comes and goes over a moment, never at once.

export interface Body { color: string; strength: number; transparency: number; edge?: string; edge_strength?: number; flames?: string; flames_light?: string; flames_light2?: string; flames_strength?: number; eyes?: string; eyes_strength?: number }
type Rgb = readonly [number, number, number];
/** A body as it is drawn: the colors, and the amounts from 0 to 1. `bright`: how much brighter than usual it is, in its own colors. */
export interface ShownBody { color: Rgb; tint: number; clear: number; edge: Rgb; rim: number; flames: Rgb; light: Rgb; light2: Rgb; fire: number; eyes: Rgb; burn: number; bright?: number }

/** ms from one look to the next. */
const CHANGE_MS = 350;
const TRANSPARENCY_MAX = 90;

/** What the effects that run make of a body: the newest color and the newest edge there are, and the greatest transparency. */
export function bodyOf(effects: unknown, now: number = Date.now()): Body | null {
  if (!Array.isArray(effects)) return null;
  const made: Body = { color: "", strength: 0, transparency: 0, edge: "", edge_strength: 0 };
  for (const { body, endTime } of effects) {
    if (!body || (typeof endTime === "number" && endTime <= now)) continue;
    if (body.color && body.strength > 0) Object.assign(made, { color: body.color, strength: body.strength });
    if (body.edge && body.edge_strength > 0) Object.assign(made, { edge: body.edge, edge_strength: body.edge_strength });
    if (body.flames && body.flames_strength > 0) Object.assign(made, { flames: body.flames, flames_light: body.flames_light, flames_light2: body.flames_light2, flames_strength: body.flames_strength });
    if (body.eyes && body.eyes_strength > 0) Object.assign(made, { eyes: body.eyes, eyes_strength: body.eyes_strength });
    made.transparency = Math.max(made.transparency, Math.min(TRANSPARENCY_MAX, Number(body.transparency) || 0));
  }
  return made.color || made.transparency || made.edge || made.flames || made.eyes ? made : null;
}

interface Change { to: string; from: ShownBody; at: number; shown: ShownBody }
/** A body that nothing changes. */
export const PLAIN: ShownBody = { color: [0, 0, 0], tint: 0, clear: 0, edge: [0, 0, 0], rim: 0, flames: [0, 0, 0], light: [0, 0, 0], light2: [0, 0, 0], fire: 0, eyes: [0, 0, 0], burn: 0 };
const changes = new WeakMap<object, Change>();

function rgb(hex: string | undefined, otherwise: Rgb): Rgb {
  const parts = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex ?? "");
  return parts ? [parseInt(parts[1]!, 16), parseInt(parts[2]!, 16), parseInt(parts[3]!, 16)] : otherwise;
}

/** A body in full. A color it has not is that of `was`, so one that goes fades out in its own color. */
const shownOf = (body: Body | null, was: ShownBody): ShownBody => ({
  color: rgb(body?.color, was.color), tint: body?.color ? Math.min(1, body.strength / 100) : 0, clear: (body?.transparency ?? 0) / 100,
  edge: rgb(body?.edge, was.edge), rim: body?.edge ? Math.min(1, (body.edge_strength ?? 0) / 100) : 0,
  flames: rgb(body?.flames, was.flames), light: rgb(body?.flames_light, was.light), light2: rgb(body?.flames_light2, was.light2),
  fire: body?.flames ? Math.min(1, (body.flames_strength ?? 0) / 100) : 0,
  eyes: rgb(body?.eyes, was.eyes), burn: body?.eyes ? Math.min(1, (body.eyes_strength ?? 0) / 100) : 0,
});

/** How `host` is drawn now, on its way to `body`; null when it is plain. */
export function bodyNow(host: object, body: Body | null, now: number = performance.now()): ShownBody | null {
  let change = changes.get(host);
  if (!change && !body) return null;
  const to = body ? `${body.color}|${body.strength}|${body.transparency}|${body.edge}|${body.edge_strength}|${body.flames}|${body.flames_light}|${body.flames_light2}|${body.flames_strength}|${body.eyes}|${body.eyes_strength}` : "";
  // (one that comes into view with a look has it already)
  if (!change) changes.set(host, (change = { to, from: shownOf(body, PLAIN), at: -Infinity, shown: PLAIN }));
  else if (change.to !== to) {
    const { shown } = change, goal = shownOf(body, shown);
    // from no color at all, the new color grows in: it is not mixed with an old one
    Object.assign(change, { to, at: now, from: { ...shown, color: shown.tint > 0 ? shown.color : goal.color, edge: shown.rim > 0 ? shown.edge : goal.edge } });
  }
  const { from } = change, goal = shownOf(body, from), share = Math.min(1, (now - change.at) / CHANGE_MS);
  const mix = (a: number, b: number) => a + (b - a) * share;
  const blend = (a: Rgb, b: Rgb): Rgb => [mix(a[0], b[0]), mix(a[1], b[1]), mix(a[2], b[2])];
  change.shown = { color: blend(from.color, goal.color), tint: mix(from.tint, goal.tint), clear: mix(from.clear, goal.clear), edge: blend(from.edge, goal.edge), rim: mix(from.rim, goal.rim),
    // (the flames change color at once: a loop of pictures is made for each)
    flames: goal.flames, light: goal.light, light2: goal.light2, fire: mix(from.fire, goal.fire), eyes: goal.eyes, burn: mix(from.burn, goal.burn) };
  if (share >= 1 && !body) {
    changes.delete(host);
    return null;
  }
  return change.shown;
}

/** `head`: it is the picture of the head, with the eyes in it. `source`: the same picture where its pixels are read from, when `image` is on the graphics card. */
export interface BodyPart { image: CanvasImageSource; x: number; y: number; width: number; height: number; head?: boolean; source?: CanvasImageSource }

/** How far the edge reaches, in px of the parts. */
const EDGE = 4;
const css = (color: Rgb): string => `rgb(${color.map(Math.round).join(", ")})`;

/** A character's parts as one picture. The same parts in the same places and colors are made once, for every step of a walk
 *  and for all who look alike. Those longest unused go first. */
interface Made { figure: HTMLCanvasElement; rim: HTMLCanvasElement | null; art: Art; eyes?: Eyes | null }
const kept = new Map<string, Made>();
const KEPT = isTouchScreen() ? 240 : 600;
let images = 0;
const names = new WeakMap<object, number>();
function nameOf(image: CanvasImageSource): number {
  let name = names.get(image);
  if (name === undefined) names.set(image, (name = ++images));
  return name;
}
/** (a color that is on its way in goes in steps, each of which is a picture) */
const stepped = (share: number): number => Math.ceil(share * 12) / 12;
let spare: HTMLCanvasElement | null = null;

/** The eyes in the picture of all its parts: those in the head that nothing over it covers. */
export function eyesOfAll(parts: BodyPart[], left: number, top: number, read = pixelsOf): Eyes | null {
  const at = parts.findIndex((p) => p.head), head = parts[at];
  if (!head) return null;
  const size = (p: BodyPart) => [Math.max(1, Math.round(p.width)), Math.max(1, Math.round(p.height))] as const;
  const [width, height] = size(head), over = parts.length > at + 1 ? new Uint8ClampedArray(width * height * 4) : null;
  for (const p of over ? parts.slice(at + 1) : []) {
    const [w, h] = size(p), data = read(p.source ?? p.image, w, h), dx = Math.round(p.x - head.x), dy = Math.round(p.y - head.y);
    for (let y = Math.max(0, dy); y < Math.min(height, dy + h); y++) for (let x = Math.max(0, dx); x < Math.min(width, dx + w); x++) {
      const i = (y * width + x) * 4 + 3;
      over![i] = Math.max(over![i]!, data[((y - dy) * w + x - dx) * 4 + 3]!);
    }
  }
  const eyes = eyesIn(read(head.source ?? head.image, width, height), width, height, over), x = Math.round(head.x - left), y = Math.round(head.y - top);
  return eyes && { pixels: eyes.pixels.map(([ex, ey, light]) => [ex + x, ey + y, light]), middles: eyes.middles.map(([ex, ey]) => [ex + x, ey + y]) };
}

/** Where the character is in the picture of all its parts. */
function artOfAll(parts: BodyPart[], left: number, top: number): Art {
  const all: Art = { left: Infinity, right: -Infinity, top: Infinity, feet: -Infinity };
  for (const p of parts) {
    const art = artOf(p.source ?? p.image, Math.max(1, Math.round(p.width)), Math.max(1, Math.round(p.height)));
    if (!art) continue;
    all.left = Math.min(all.left, p.x - left + art.left);
    all.right = Math.max(all.right, p.x - left + art.right);
    all.top = Math.min(all.top, p.y - top + art.top);
    all.feet = Math.max(all.feet, p.y - top + art.feet);
  }
  return all;
}

/** px above the soles between which the lit edge of the character, and a little of its feet, fade into the smoke, and how much of them does. */
const FADES = { figure: [10, 1, 0.45], rim: [26, 8, 1] } as const;

/** An empty canvas of that size, `old` again where there is one. */
function blank(old: HTMLCanvasElement | null | undefined, width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = old ?? document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext("2d")!;
  g.imageSmoothingEnabled = false;
  return [canvas, g];
}

function make(parts: BodyPart[], body: ShownBody, left: number, top: number, width: number, height: number): Made {
  const [figure, g] = blank(null, width, height);
  for (const p of parts) g.drawImage(p.image, p.x - left, p.y - top, p.width, p.height);
  if (body.tint > 0) {
    // the color takes the place of the character's own, and their light and dark stay
    const [colored, c] = blank(spare, width, height);
    spare = colored;
    c.drawImage(figure, 0, 0);
    for (const [how, fill] of [["saturation", "#000"], ["multiply", css(body.color)]] as const) {
      c.globalCompositeOperation = how;
      c.fillStyle = fill;
      c.fillRect(0, 0, width, height);
    }
    c.globalCompositeOperation = "destination-in";
    c.drawImage(figure, 0, 0);
    g.globalAlpha = body.tint;
    g.globalCompositeOperation = "source-atop";
    g.drawImage(colored, 0, 0);
  }
  const art = artOfAll(parts, left, top);
  let rim: HTMLCanvasElement | null = null;
  if (body.rim > 0) {
    const [canvas, r] = blank(null, width, height);
    rim = canvas;
    // light falls in over the edge of the character: what is outside them, softened, kept where they are
    const [outside, o] = blank(spare, width, height);
    spare = outside;
    o.fillStyle = css(body.edge);
    o.fillRect(0, 0, width, height);
    o.globalCompositeOperation = "destination-out";
    o.drawImage(figure, 0, 0);
    r.shadowColor = css(body.edge);
    r.shadowBlur = EDGE * 0.45;
    // (twice: once is too thin right at the edge)
    r.drawImage(outside, 0, 0);
    r.drawImage(outside, 0, 0);
    r.shadowColor = "transparent";
    r.globalCompositeOperation = "destination-in";
    r.drawImage(figure, 0, 0);
    // and out from it, around them
    const [around, a] = blank(outside, width, height);
    a.shadowColor = css(body.edge);
    a.shadowBlur = EDGE;
    a.drawImage(figure, 0, 0);
    a.shadowColor = "transparent";
    a.globalCompositeOperation = "destination-out";
    a.drawImage(figure, 0, 0);
    r.globalCompositeOperation = "source-over";
    r.globalAlpha = 0.6;
    r.drawImage(around, 0, 0);
  }
  if (body.fire > 0 && art.feet > 0) {
    for (const [canvas, [from, to, gone]] of [[figure, FADES.figure], [rim, FADES.rim]] as const) {
      const f = canvas?.getContext("2d");
      if (!f) continue;
      const thins = f.createLinearGradient(0, art.feet - from, 0, art.feet - to);
      thins.addColorStop(0, "rgba(0, 0, 0, 0)");
      thins.addColorStop(1, `rgba(0, 0, 0, ${gone * body.fire})`);
      f.globalAlpha = 1;
      f.globalCompositeOperation = "destination-out";
      f.fillStyle = thins;
      f.fillRect(0, art.feet - from, width, from + EDGE);
    }
  }
  return { figure, rim, art };
}

/** What may still be painted in this frame of the world (ms); without end outside of it. */
let time = Infinity;
let always: object | null = null;
/** The picture each character was drawn with last, and where its corner was. */
const last = new WeakMap<object, { made: Made; left: number; top: number; width: number; height: number }>();
const FRAME_MS = 2.5;

/** Between these two the world is drawn, and only so much of a frame goes into new pictures: a crowd that comes into view, or
 *  gets its look all at once, takes them over a few frames, and until then each keeps the one it has. Not `own`, the player's. */
export function beginBodies(own: object | null): void { time = FRAME_MS; always = own; }
export function endBodies(): void { time = Infinity; }

/**
 * Draws the parts of `host` as one picture, so what is behind shows through all of it alike, and not each part through the
 * others. Their places are px of the parts; `scale` and (x, y) put them on the canvas. `still`: a second picture of them, which
 * leaves their smoke as it is.
 */
export function drawBody(context: CanvasRenderingContext2D, host: object, parts: BodyPart[], body: ShownBody, x = 0, y = 0, scale = 1, still = false): void {
  if (parts.length === 0) return;
  let left = Math.floor(Math.min(...parts.map((p) => p.x))) - EDGE, top = Math.floor(Math.min(...parts.map((p) => p.y))) - EDGE;
  let width = Math.ceil(Math.max(...parts.map((p) => p.x + p.width))) - left + EDGE, height = Math.ceil(Math.max(...parts.map((p) => p.y + p.height))) - top + EDGE;
  const shown = { ...body, tint: stepped(body.tint), fire: stepped(body.fire) };
  const key = `${width}|${height}|${shown.tint}|${body.color.map(Math.round)}|${body.rim > 0}|${body.edge.map(Math.round)}|${shown.fire}|${parts.map((p) => `${nameOf(p.image)},${p.x - left},${p.y - top}`).join()}`;
  let made = kept.get(key);
  const before = last.get(host);
  const plainly = () => { for (const p of parts) context.drawImage(p.image, x + Math.round(p.x * scale), y + Math.round(p.y * scale), Math.round(p.width * scale), Math.round(p.height * scale)); };
  if (!made && time <= 0 && host !== always) {
    if (!before) return plainly();
    ({ made, left, top, width, height } = before);
  } else {
    if (made) kept.delete(key);
    else {
      const began = performance.now();
      made = make(parts, shown, left, top, width, height);
      if (body.burn > 0) made.eyes = eyesOfAll(parts, left, top);
      time -= performance.now() - began;
    }
    kept.set(key, made);
    if (kept.size > KEPT) kept.delete(kept.keys().next().value!);
    last.set(host, { made, left, top, width, height });
  }
  const alpha = context.globalAlpha, crisp = context.imageSmoothingEnabled;
  const now = performance.now();
  const at = [x + Math.round(left * scale), y + Math.round(top * scale), Math.round(width * scale), Math.round(height * scale)] as const;
  const matrix = body.rim > 0 ? context.getTransform() : null;
  const { art } = made;
  // (as wide as the character: the pictures are made for a player)
  const size = body.fire > 0 && art.feet > 0 ? Math.max(1, (art.feet - art.top) / 45) * scale * sizeOf(host) : 0;
  const colors = { dark: body.flames, light: body.light, light2: body.light2 };
  // (the smoke is of the world, not of the character: at another size too it stays where it was left)
  const from = placeOn(host, x, y, x + (left + (art.left + art.right) / 2) * scale, y + (top + art.feet) * scale);
  const smoke = (front: boolean) => {
    context.save();
    unscaleBody(context, host, x, y);
    // (smoke and light are smooth, whatever the character is drawn as)
    context.imageSmoothingEnabled = true;
    context.globalAlpha = alpha * body.fire;
    drawSmoke(context, host, colors, now, from.x, from.y, size, front, still);
    context.restore();
  };
  glowsUnder(true);
  if (size > 0) smoke(false);
  context.imageSmoothingEnabled = crisp;
  context.globalAlpha = alpha * (1 - body.clear);
  // (one that only has light on it is drawn as ever: at another size its pixels would shift as the light comes)
  if (body.tint > 0 || body.clear > 0 || body.fire > 0) context.drawImage(made.figure, ...at);
  else plainly();
  if (body.bright) {
    const { globalCompositeOperation, shadowColor } = context;
    context.globalCompositeOperation = "lighter";
    context.shadowColor = "transparent";
    context.globalAlpha = alpha * (1 - body.clear) * body.bright;
    context.drawImage(made.figure, ...at);
    context.globalCompositeOperation = globalCompositeOperation;
    context.shadowColor = shadowColor;
  }
  context.imageSmoothingEnabled = true;
  if (made.rim) {
    context.globalAlpha = alpha * body.rim;
    context.drawImage(made.rim, ...at);
    queueGlow(matrix!, made.rim, ...at, alpha * body.rim * 0.7);
  }
  if (size > 0) smoke(true);
  if (body.burn > 0) {
    if (made.eyes === undefined) made.eyes = eyesOfAll(parts, left, top);
    context.globalAlpha = alpha * body.burn;
    if (made.eyes) drawEyes(context, made.eyes, body.eyes, now, width, height, at);
  }
  glowsUnder(false);
  context.imageSmoothingEnabled = crisp;
  context.globalAlpha = alpha;
}
