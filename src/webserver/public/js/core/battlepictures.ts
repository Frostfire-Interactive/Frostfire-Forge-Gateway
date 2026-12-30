import { headPicture } from "./bossheads.js";
import { drawMapSwirl } from "./mapswirl.js";
import type { BossMark } from "./worldmapdata.js";

/** The pictures in the battleground window: a place cut out of the map it is on, and the head of a creature. */

/** How much of the map around a place is shown (px of the world), and how far above it the middle lies: what stands at a place is drawn upward from it. */
const AROUND = 736, ABOVE = 80;
/** How often a picture that is not there yet is looked for, and how many times. */
const LOOK_MS = 150, LOOKS = 80;

export interface MapSize { name: string; width: number; height: number }
export interface Spot { x: number; y: number }

const spots = new Map<string, HTMLImageElement>();
/** The piece of a map with its corner at x, y. The assets server cuts it out, so no whole map is loaded for a small picture. */
function spotImage(name: string, x: number, y: number, wide: number): HTMLImageElement {
  const url = `${(window as any).__assetServerUrl || ""}/worldmap?name=${encodeURIComponent(name)}&spot=${x},${y},${wide}`;
  let image = spots.get(url);
  if (!image) {
    spots.set(url, (image = new Image()));
    // (asked for again the next time the window is drawn)
    image.onerror = () => { spots.delete(url); };
    image.src = url;
  }
  return image;
}

/** Looks for a picture until it is there, or `wanted` says that it is no longer needed. */
function until(there: () => boolean, wanted: () => boolean): Promise<void> {
  return new Promise((done) => {
    let looks = 0;
    const look = () => {
      if (there() || ++looks > LOOKS || (looks > 1 && !wanted())) return done();
      setTimeout(look, LOOK_MS);
    };
    look();
  });
}

/** A framed picture `size` px square, drawn by `draw` as soon as it can be. */
function framed(size: number, inside: number, draw: (ctx: CanvasRenderingContext2D, side: number) => boolean): HTMLElement {
  const frame = document.createElement("span"), canvas = document.createElement("canvas"), ctx = canvas.getContext("2d");
  frame.className = "item-frame battle-picture ui";
  frame.style.width = frame.style.height = `${size}px`;
  canvas.width = canvas.height = inside;
  frame.append(canvas);
  void until(() => !ctx || draw(ctx, inside), () => frame.isConnected);
  return frame;
}

function placeImage(map: MapSize, at: Spot): HTMLImageElement {
  const wide = Math.min(AROUND, map.width, map.height);
  const corner = (whole: number, middle: number) => Math.round(Math.max(0, Math.min(whole - wide, middle - wide / 2)));
  return spotImage(map.name, corner(map.width, at.x), corner(map.height, at.y - ABOVE), wide);
}
/** Loads the picture of a spot before it is shown. */
export const loadPlace = async (map: MapSize | null, at: Spot): Promise<void> => { if (map) await placeImage(map, at).decode().catch(() => {}); };
/** Loads a creature's head before it is shown. */
export const loadHead = (head: BossMark["sprite"]): Promise<void> => until(() => !!headPicture(head), () => true);

/** What stands around a spot of a map (px of the world). */
export function placePicture(map: MapSize | null, at: Spot, size: number): HTMLElement {
  const image = map && placeImage(map, at);
  return framed(size, size * 2, (ctx, side) => {
    if (!image) return true;
    if (!image.complete || !image.naturalWidth) return false;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, 0, 0, side, side);
    return true;
  });
}

/** The mark a dungeon or a raid has on the maps, `size` px square with its glow. */
export function swirlMark(raid: boolean, size: number): HTMLElement {
  const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d");
  canvas.className = "finder-mark ui";
  canvas.width = canvas.height = size * 2;
  canvas.style.width = canvas.style.height = `${size}px`;
  if (ctx) {
    ctx.scale(2, 2);
    drawMapSwirl(ctx, size / 2, size / 2, size / 2 - 3, raid, 0);
  }
  return canvas;
}

export function headFrame(head: BossMark["sprite"], size: number): HTMLElement {
  return framed(size, 64, (ctx, side) => {
    const picture = headPicture(head);
    if (!picture) return false;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(picture, 0, 0, side, side);
    return true;
  });
}
