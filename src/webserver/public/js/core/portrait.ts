import { getLayerStillFrame } from "./layeredAnimation.js";

/** The head of a character's sprite, of a sheet of 64 x 64 frames. */
const CROP = { x: 16, y: 12, w: 32, h: 32 };
/** Layers that make up a head, drawn in this order. */
const LAYERS = ["head", "armor_helmet"];

/** Draws the head a layered character has, its helmet over it, `size` px a side from the canvas' corner. False while a sheet of it still loads. */
export function drawHead(ctx: CanvasRenderingContext2D, anim: any, size: number): boolean {
  // The head must be ready; a helmet is optional and drawn over it.
  if (!getLayerStillFrame(anim.layers?.head, "idle_down")) return false;
  for (const name of LAYERS) {
    const layer = anim.layers?.[name];
    if (!layer) continue;
    const still = getLayerStillFrame(layer, "idle_down");
    // A helmet whose sheet is still loading: try again next frame.
    if (!still) return false;
    const sx = (CROP.x / 64) * still.width, sy = (CROP.y / 64) * still.height;
    ctx.drawImage(still.image, sx, sy, (CROP.w / 64) * still.width, (CROP.h / 64) * still.height, 0, 0, size, size);
  }
  return true;
}

/** Draws a whole picture as large as fits in `size` px a side. False while it still loads. */
export function drawWhole(ctx: CanvasRenderingContext2D, img: HTMLImageElement, size: number): boolean {
  if (!img.complete || !img.naturalWidth) return false;
  const fit = Math.min(size / img.naturalWidth, size / img.naturalHeight), w = img.naturalWidth * fit, h = img.naturalHeight * fit;
  ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
  return true;
}
