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
export function plateScale(context: CanvasRenderingContext2D): number {
  const t = context.getTransform();
  const scale = Math.hypot(t.a, t.b) || 1;
  return Math.max(0.25, Math.round(scale * 4) / 4);
}

/** Draws `text` centred on x with its baseline at y, as fillText with this stroke and shadow would. Returns its half width. */
export function drawPlateText(
  context: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  font: string,
  fill: string,
  blur: number,
): number {
  const scale = plateScale(context);
  const key = `${scale}|${font}|${fill}|${blur}|${text}`;
  let plate = kept.get(key);
  if (plate) {
    kept.delete(key);
    kept.set(key, plate);
  } else {
    plate = makePlate(text, font, fill, blur, scale);
    kept.set(key, plate);
    if (kept.size > MAX_KEPT) kept.delete(kept.keys().next().value as string);
  }
  context.drawImage(plate.canvas, x - plate.originX, y - plate.originY, plate.width, plate.height);
  return plate.half;
}

function makePlate(text: string, font: string, fill: string, blur: number, scale: number): Plate {
  const canvas = document.createElement("canvas");
  const measure = canvas.getContext("2d")!;
  measure.font = font;
  const metrics = measure.measureText(text);
  const half = metrics.width / 2;
  const ascent = Math.ceil(metrics.actualBoundingBoxAscent || 14);
  const descent = Math.ceil(metrics.actualBoundingBoxDescent || 4);
  const width = Math.ceil(metrics.width) + PAD * 2;
  const height = ascent + descent + PAD * 2;
  canvas.width = Math.max(1, Math.ceil(width * scale));
  canvas.height = Math.max(1, Math.ceil(height * scale));
  const ctx = canvas.getContext("2d")!;
  ctx.scale(scale, scale);
  ctx.font = font;
  ctx.textAlign = "center";
  ctx.fillStyle = fill;
  ctx.strokeStyle = "black";
  ctx.shadowColor = "black";
  // A canvas shadow's blur is in device pixels, not scaled by the transform: the same figure as on the world canvas.
  ctx.shadowBlur = blur;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
  const originX = width / 2;
  const originY = PAD + ascent;
  ctx.strokeText(text, originX, originY);
  ctx.fillText(text, originX, originY);
  return { canvas, originX, originY, width, height, half };
}
