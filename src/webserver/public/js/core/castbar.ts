import { drawPlateText, onPixel, plateWidthOf } from "./nameplatecache.js";
import { inScreenPixels, plateFont, plateTextSize, plateWidth } from "./namesize.js";
import { BAR_HIGH, drawPlateBar, TRACK, UNDER_BAR } from "./platebars.js";
import { snapWorld } from "./worldzoom.js";

// The player's own cast bar stands above the hotbar (ui.ts, #castbar), larger, in the same look. Everybody else's is part of the plate
// over their head. Every spell fills it with the same color; one that failed or was interrupted has its own.

export type CastState = "casting" | "failed" | "interrupted";

/** "acid_flask" as it is read: "Acid Flask". */
export const spellLabel = (spell: string): string => spell.split("_").map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");

/** As much of a name as fits, by `widthOf`: cut off with dots when it is too long. */
export function fitted(name: string, most: number, widthOf: (text: string) => number): string {
  if (widthOf(name) <= most) return name;
  let length = name.length;
  while (length > 1 && widthOf(`${name.slice(0, length).trimEnd()}...`) > most) length--;
  return `${name.slice(0, length).trimEnd()}...`;
}

const cuts = new Map<string, string>();
/** As much of a text as fits in `most`, measured once. */
export function cutTo(context: CanvasRenderingContext2D, text: string, most: number, font: string): string {
  const key = `${most}|${font}|${text}`;
  let cut = cuts.get(key);
  if (cut === undefined) {
    cut = fitted(text, most, (some) => plateWidthOf(context, some, font));
    // (measured while its font is still on its way, it would stay cut in the wrong place)
    if (document.fonts?.status === "loading") return cut;
    if (cuts.size > 1000) cuts.clear();
    cuts.set(key, cut);
  }
  return cut;
}

/** How high the one over a head is with the letters under it, in px of the screen. */
export const castBarHeight = (): number => BAR_HIGH + UNDER_BAR + Math.round(plateTextSize() * 0.78) + 3;

/** Draws the one over a head as the bar of health over it is: its middle at `x`, its top at `y` in the world, as wide as the plate, one
 *  size on the screen at every zoom. Under it are the spell's name on the left and the seconds left on the right. */
export function drawCastBar(context: CanvasRenderingContext2D, x: number, y: number, zoom: number, name: string, progress: number, state: CastState = "casting", left: number | null = null): void {
  const wide = plateWidth(), font = plateFont(plateTextSize());
  inScreenPixels(context, snapWorld(x), y, zoom, () => {
    context.shadowColor = "transparent";
    const t = context.getTransform(), from = onPixel(-wide / 2, t.a, t.b, t.e), top = onPixel(0, t.d, t.c, t.f), line = top + BAR_HIGH + UNDER_BAR + Math.round(plateTextSize() * 0.78);
    context.fillStyle = TRACK;
    context.fillRect(from - 1, top - 1, wide + 2, BAR_HIGH + 2);
    drawPlateBar(context, state, from, top, Math.round(wide * Math.max(0, Math.min(1, progress))), BAR_HIGH);
    const time = left === null ? 0 : drawPlateText(context, (Math.max(0, left) / 1000).toFixed(1), from + wide, line, font, "#ffffff", "right", t) * 2 + 5;
    drawPlateText(context, cutTo(context, name, wide - time, font), from, line, font, "#ffffff", "left", t);
  });
}
