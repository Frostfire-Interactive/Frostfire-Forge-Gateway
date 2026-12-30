/**
 * Player names drawn once and kept as images. A name drawn with a stroke and a blurred shadow is one of the slowest
 * things a 2D canvas does; with dozens of players in view it was drawn for each of them every frame. Now each name is
 * drawn once into a small canvas at the scale the world is drawn at, and each frame only stamps that image.
 */

/** Room around the text for its stroke and shadow, in world pixels. */
const PAD = 4;
/** Names kept: the least recently used goes first past this many. */
const MAX_KEPT = 512;

type Plate = { canvas: HTMLCanvasElement; originX: number; originY: number; width: number; height: number; half: number };

const kept = new Map<string, Plate>();

// A name drawn before its web font had loaded was drawn in a fallback font: drawn again once a font arrives.
if (typeof document !== "undefined") document.fonts?.addEventListener?.("loadingdone", () => kept.clear());

/** The scale the world is drawn at (device pixels to the world pixel), in quarter steps so a zoom easing does not redraw every frame. */
export function plateScale(context: CanvasRenderingContext2D, t: Pick<DOMMatrix, "a" | "b"> = context.getTransform()): number {
  const scale = Math.hypot(t.a, t.b) || 1;
  return Math.max(0.25, Math.round(scale * 4) / 4);
}

/** How wide a text is in a font, in px. */
export function plateWidthOf(context: CanvasRenderingContext2D, text: string, font: string): number {
  if (context.font !== font) context.font = font;
  return context.measureText(text).width;
}

/** Draws `text` centred on x, or beginning or ending there, with its baseline at y: a little bolder than the font is, with a dark edge all
 *  round, so that it reads on any ground. `t` is the canvas's transform, for one who has asked for it already
 *  (each time costs as much as the drawing). Returns its half width. */
export function drawPlateText(
  context: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  font: string,
  fill: string,
  side: "center" | "left" | "right" = "center",
  t: Pick<DOMMatrix, "a" | "b" | "c" | "d" | "e" | "f"> = context.getTransform(),
): number {
  const scale = plateScale(context, t);
  const key = `${scale}|${font}|${fill}|${text}`;
  let plate = kept.get(key);
  if (plate) {
    kept.delete(key);
    kept.set(key, plate);
  } else {
    plate = makePlate(text, font, fill, scale);
    kept.set(key, plate);
    if (kept.size > MAX_KEPT) kept.delete(kept.keys().next().value as string);
  }
  const left = x - plate.originX + (side === "left" ? plate.half : side === "right" ? -plate.half : 0), top = y - plate.originY;
  context.drawImage(plate.canvas, onPixel(left, t.a, t.b, t.e), onPixel(top, t.d, t.c, t.f), plate.width, plate.height);
  return plate.half;
}

/** A coordinate moved to the nearest whole pixel of the canvas: an image of small text stamped between pixels is blurred. */
export function onPixel(at: number, scale: number, skew: number, offset: number): number {
  if (!scale || skew || !Number.isFinite(offset)) return at;
  // (the hair keeps a place exactly between two pixels from going to one now and the other in the next frame)
  return (Math.round(at * scale + offset + 1e-3) - offset) / scale;
}

function makePlate(text: string, font: string, fill: string, scale: number): Plate {
  const canvas = document.createElement("canvas");
  const measure = canvas.getContext("2d")!;
  measure.font = font;
  const metrics = measure.measureText(text);
  // (a whole number, so that the letters begin on a whole pixel: between two, their stems were smeared over both)
  const half = Math.ceil(metrics.width / 2);
  const ascent = Math.ceil(metrics.actualBoundingBoxAscent || 14);
  const descent = Math.ceil(metrics.actualBoundingBoxDescent || 4);
  const width = half * 2 + PAD * 2;
  const height = ascent + descent + PAD * 2;
  canvas.width = Math.max(1, Math.ceil(width * scale));
  canvas.height = Math.max(1, Math.ceil(height * scale));
  const ctx = canvas.getContext("2d")!;
  ctx.scale(scale, scale);
  ctx.font = font;
  ctx.textAlign = "left";
  ctx.fillStyle = fill;
  ctx.lineJoin = "round";
  const originX = width / 2, originY = PAD + ascent, size = parseInt(font, 10) || 14;
  ctx.strokeStyle = "#000000";
  ctx.lineWidth = 1 + size * 0.15;
  ctx.strokeText(text, PAD, originY);
  ctx.strokeStyle = fill;
  ctx.lineWidth = size * 0.035;
  ctx.strokeText(text, PAD, originY);
  ctx.fillText(text, PAD, originY);
  return { canvas, originX, originY, width, height, half };
}
