import { isTouchScreen } from "./touchscreen.js";

/** The sizes of what stands over and under characters, in pixels of the screen: the same at every zoom of the world. Drawn in the world's
 *  own pixels it grew with it, and stood too big beside the characters. */

/** From the ground a character stands on down to the top of its title, in world pixels. */
export const UNDER_FEET = 6;
/** The same under players, whose guild stands a little further down. */
export const UNDER_PLAYER_FEET = 12;
const FONT = "'Comic Relief'";
/** What players and NPCs say over their heads is this size until the server says otherwise. */
const speech = { screen: 18, touch: 13 };

/** The sizes of what is said that the server sends, in screen pixels. Nonsense or nothing changes nothing. */
export function setSpeechSize(given: { screen?: unknown; touch?: unknown } | null | undefined): void {
  for (const on of ["screen", "touch"] as const) { const n = Number(given?.[on]); if (Number.isFinite(n) && n > 0) speech[on] = n; }
}
export const speechSize = (): number => (isTouchScreen() ? speech.touch : speech.screen);

/** The plate over a head: the size of the name on it and how wide it is, until the server says otherwise. */
const plate = { size: { screen: 17, touch: 12 }, width: { screen: 150, touch: 104 } };

/** The plate's sizes that the server sends, in screen pixels. Nonsense or nothing changes nothing. */
export function setPlateSize(given: { size?: any; width?: any } | null | undefined): void {
  for (const what of ["size", "width"] as const) for (const on of ["screen", "touch"] as const) { const n = Number(given?.[what]?.[on]); if (Number.isFinite(n) && n > 0) plate[what][on] = Math.round(n); }
}
const plateSizeOf = (what: "size" | "width"): number => plate[what][isTouchScreen() ? "touch" : "screen"];
export const plateNameSize = (): number => plateSizeOf("size");
/** Of what stands under the bars and under the feet. */
export const plateTextSize = (): number => Math.max(9, Math.round(plateNameSize() * 0.82));
/** The icons of the effects over a head and the time under them, in pixels of the screen: their size, the gap between two, the size of
 *  the time and of the number of stacks, and how high a row is with them. */
export const EFFECT = { icon: 14, gap: 2, time: 10, stacks: 8, row: 30 } as const;
/** An even number, so that both halves are whole pixels. */
export const plateWidth = (): number => Math.round(plateSizeOf("width") / 2) * 2;
export const plateFont = (px: number): string => `${px}px ${FONT}`;

/** Draws in screen pixels on the zoomed world: (0, 0) is the place (x, y) in the world. */
export function inScreenPixels(ctx: CanvasRenderingContext2D, x: number, y: number, zoom: number, draw: () => void): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1 / zoom, 1 / zoom);
  draw();
  ctx.restore();
}
