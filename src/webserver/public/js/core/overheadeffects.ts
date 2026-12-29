import { getCachedImage } from "./images.js";
import { config } from "../web/global.js";
import { NUMBER_FONT } from "./fonts.js";
import { formatDuration } from "./tooltip.js";
import { drawPlateText } from "./nameplatecache.js";
import { EFFECT, plateFont, plateWidth } from "./namesize.js";
import { snapWorld, unzoomAbout } from "./worldzoom.js";

// The icons of the effects on someone, right on the plate over their head (overheadplate.ts): in rows that begin where its bar does.

export interface HeadEffect { icon?: string | null; bad: boolean; stacks?: number; leftMs: number }

/** How many stand in a row: as many as the plate is wide. */
const aRow = (): number => Math.max(1, Math.floor((plateWidth() + EFFECT.gap) / (EFFECT.icon + EFFECT.gap)));
/** How much room they take, in pixels of the screen. */
export const effectsHigh = (many: number): number => Math.ceil(many / aRow()) * EFFECT.row;

/** Draws them over the top of a plate, which is at (x, y) in the world. */
export function drawHeadEffects(context: CanvasRenderingContext2D, effects: HeadEffect[], x: number, y: number): void {
  if (!effects.length) return;
  const { icon: size, gap, row: high } = EFFECT, most = aRow(), middle = snapWorld(x), top = snapWorld(y);
  context.save();
  context.imageSmoothingEnabled = false;
  context.shadowColor = "transparent";
  context.shadowBlur = 0;
  // (one size on the screen at any zoom, kept right on the plate)
  unzoomAbout(context, middle, top);
  const t = context.getTransform();
  effects.forEach((effect, i) => {
    const left = middle - plateWidth() / 2 + (i % most) * (size + gap), at = top - (Math.floor(i / most) + 1) * high;
    // (its edge, and what a picture that is not there yet leaves dark)
    context.fillStyle = effect.bad ? "#d85050" : "#6c97e0";
    context.fillRect(left - 1, at - 1, size + 2, size + 2);
    context.fillStyle = "#262320";
    context.fillRect(left, at, size, size);
    const image = getCachedImage(effect.icon || `${config.ASSET_SERVER_URL}/icon?name=missing_icon`);
    if (image.complete && image.naturalWidth > 0) context.drawImage(image, left, at, size, size);
    const stacks = Number(effect.stacks) || 1;
    if (stacks > 1) {
      context.font = `bold ${EFFECT.stacks}px ${NUMBER_FONT}`;
      context.textAlign = "right";
      context.fillStyle = "#ffd75e";
      context.strokeStyle = "black";
      context.lineWidth = 2;
      context.strokeText(`${stacks}`, left + size, at + size - 1);
      context.fillText(`${stacks}`, left + size, at + size - 1);
    }
    const seconds = Math.ceil(effect.leftMs / 1000);
    // (what would read "10m" and more is too wide to stand beside the next one's)
    if (seconds > 0 && seconds <= 540) drawPlateText(context, formatDuration(seconds), left + size / 2, at + size + EFFECT.time + 1, plateFont(EFFECT.time), "#ffffff", "center", t);
  });
  context.restore();
}
