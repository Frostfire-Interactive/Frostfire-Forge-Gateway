import { drawPlateText } from "./nameplatecache.js";
import { inScreenPixels, plateFont, plateNameSize, plateTextSize } from "./namesize.js";

// What stands under the feet of a character, in the letters of the plate over the head (overheadplate.ts): a player's guild, the title of a
// creature, and the name and title of an NPC, who has no plate.

/** A title as it is shown, "<Innkeeper>", or nothing. Brackets typed around it are not doubled. */
export function titleLine(title: unknown): string {
  const said = String(title ?? "").trim().replace(/^<(.*)>$/, "$1").trim();
  return said ? `<${said}>` : "";
}

/** How far it reaches from the x it is centered on, and how far below the y it is drawn at, in world pixels. */
export type PlateReach = { half: number; below: number };

/** The top of the letters is at (x, y) in the world, which is drawn at `zoom`. A `name` stands over the title. */
export function drawUnderFeet(context: CanvasRenderingContext2D, title: unknown, x: number, y: number, zoom: number, name: unknown = "", color = "gold"): PlateReach | null {
  const text = titleLine(title), called = String(name ?? "").trim();
  if (!text && !called) return null;
  const first = Math.round(plateNameSize() * 0.78), line = called ? first + plateTextSize() + 2 : Math.round(plateTextSize() * 0.78);
  let half = 0;
  context.save();
  context.shadowColor = "transparent";
  inScreenPixels(context, x, y, zoom, () => {
    if (called) half = drawPlateText(context, called, 0, first, plateFont(plateNameSize()), color);
    if (text) half = Math.max(half, drawPlateText(context, text, 0, line, plateFont(plateTextSize()), "#ffcf70"));
  });
  context.restore();
  // The last line, and its descenders under it.
  return { half: half / zoom, below: (text ? line : first) / zoom + 4 };
}
