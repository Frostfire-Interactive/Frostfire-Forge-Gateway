import { isTouchScreen } from "./touchscreen.js";

/**
 * The size of the names under characters, and of the titles and guilds under those: in pixels of the screen, the same at
 * every zoom of the world. Drawn in the world's own pixels they grew with it, and stood too big beside the characters.
 */

/** The outline of names: faint, for their shadow already sets them off from the ground. */
export const NAME_OUTLINE = "rgba(0, 0, 0, 0.45)";

/** From the ground a character stands on down to the top of its name, in world pixels. */
export const UNDER_FEET = 6;
/** The same under players, whose name stands a little further down. */
export const UNDER_PLAYER_FEET = 8;
/** How long the bars under a name are, in world pixels: about two and a half times a character's width. */
export const BAR_LENGTH = 60;

const FONT = "'Comic Relief'";
/** Names are this size until the server says otherwise (the game settings): touch screens, which are small, have one of their own. */
const sizes = { screen: 21, touch: 12 };
let size = isTouchScreen() ? sizes.touch : sizes.screen;

/** The name sizes the server sends, in screen pixels. Nonsense or nothing changes nothing. */
export function setNameSize(given: { screen?: unknown; touch?: unknown } | null | undefined): void {
  const of = (value: unknown, otherwise: number) => { const n = Number(value); return Number.isFinite(n) && n > 0 ? n : otherwise; };
  sizes.screen = of(given?.screen, sizes.screen);
  sizes.touch = of(given?.touch, sizes.touch);
  size = isTouchScreen() ? sizes.touch : sizes.screen;
}

export const nameFont = (): string => `${size}px ${FONT}`;
export const titleFont = (): string => `${Math.round((size * 12) / 14)}px ${FONT}`;
/** From the top of a name's letters down to its baseline, and to the baseline of the title under it, in screen pixels. */
export const nameLine = (): number => Math.round((size * 11) / 14);
export const titleLineAt = (): number => nameLine() + Math.round((size * 16) / 14);

/** What players and NPCs say over their heads is this size until the server says otherwise. */
const speech = { screen: 18, touch: 13 };

/** The sizes of what is said that the server sends, in screen pixels. Nonsense or nothing changes nothing. */
export function setSpeechSize(given: { screen?: unknown; touch?: unknown } | null | undefined): void {
  for (const on of ["screen", "touch"] as const) { const n = Number(given?.[on]); if (Number.isFinite(n) && n > 0) speech[on] = n; }
}
export const speechSize = (): number => (isTouchScreen() ? speech.touch : speech.screen);

/** Draws in screen pixels on the zoomed world: (0, 0) is the place (x, y) in the world. */
export function inScreenPixels(ctx: CanvasRenderingContext2D, x: number, y: number, zoom: number, draw: () => void): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1 / zoom, 1 / zoom);
  draw();
  ctx.restore();
}

/** How tall the bars under a name are and how round their corners, in world pixels. */
const BAR_HEIGHT = 3, BAR_CORNER = 1;

/** A part of a bar under a name, in the color set on the canvas, with slightly rounded corners. */
export function fillBar(ctx: CanvasRenderingContext2D, x: number, y: number, length: number): void {
  if (!(length > 0)) return;
  ctx.beginPath();
  ctx.roundRect(x, y, length, BAR_HEIGHT, BAR_CORNER);
  ctx.fill();
}
