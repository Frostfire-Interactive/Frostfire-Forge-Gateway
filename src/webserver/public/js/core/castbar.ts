import { drawPlateText, onPixel, plateWidthOf } from "./nameplatecache.js";
import { inScreenPixels, plateFont, plateTextSize, plateWidth } from "./namesize.js";
import { BAR_HIGH, drawPlateBar, TRACK } from "./platebars.js";
import { snapWorld } from "./worldzoom.js";

// The player's own cast bar stands above the hotbar (ui.ts, #castbar), larger, with the letters under it. Everybody else's is part of the plate
// over their head. Every spell fills it with the same color; one that failed or was interrupted has its own.

export type CastState = "casting" | "failed" | "interrupted";

/** "acid_flask" as it is read: "Acid Flask". */
export const spellLabel = (spell: string): string => spell.split("_").map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");

/** The seconds left of a cast as they are read, never wider than "0.0": past ten they are whole. */
export const secondsLeft = (ms: number): string => { const left = Math.max(0, ms) / 1000; return left < 9.95 ? left.toFixed(1) : `${Math.round(left)}`; };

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

/** How high the bar over a head is, in px of the screen: thinner than the one of health, in the middle of a row as high as that. */
const CAST_HIGH = 4, ROW_TO_BAR = Math.ceil((BAR_HIGH - CAST_HIGH) / 2);
/** From the top of that row down to the line its letters stand on, from the bar's ends in to them, and from its end to the time. The letters are higher
 *  than the bar: they stand out over and under it by as much. */
const lettersDown = (): number => Math.round((BAR_HIGH + plateTextSize() * 0.78) / 2);
const INSET = 4, BEFORE_TIME = 6;
/** How high the one over a head is with its letters, in px of the screen. */
export const castBarHeight = (): number => lettersDown() + 1;

/** Draws the one over a head in the look of the plate's bar of health: the plate's middle at `x`, its own top at `y` in the world, one size on
 *  the screen at every zoom. The bar begins at the plate's left end with the spell's name on it, and leaves room for the seconds left
 *  beside it, which end at the plate's right end. */
export function drawCastBar(context: CanvasRenderingContext2D, x: number, y: number, zoom: number, name: string, progress: number, state: CastState = "casting", left: number | null = null): void {
  const wide = plateWidth(), font = plateFont(plateTextSize());
  inScreenPixels(context, snapWorld(x), y, zoom, () => {
    context.shadowColor = "transparent";
    const t = context.getTransform(), from = onPixel(-wide / 2, t.a, t.b, t.e), top = onPixel(0, t.d, t.c, t.f), line = top + lettersDown();
    const long = wide - Math.ceil(plateWidthOf(context, "0.0", font)) - BEFORE_TIME;
    context.fillStyle = TRACK;
    context.fillRect(from - 1, top + ROW_TO_BAR - 1, long + 2, CAST_HIGH + 2);
    drawPlateBar(context, `${state}Soft`, from, top + ROW_TO_BAR, Math.round(long * Math.max(0, Math.min(1, progress))), CAST_HIGH);
    if (left !== null) drawPlateText(context, secondsLeft(left), from + wide, line, font, "#ffffff", "right", t);
    drawPlateText(context, cutTo(context, name, long - 2 * INSET, font), from + INSET, line, font, "#ffffff", "left", t);
  });
}
