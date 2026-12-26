// The smoke a character leaves on its way (bodysmoke.ts) stays at the depth of the ground it was left on. The character goes on:
// once it is behind a tree, or in front of one who stands there, the smoke it left before that is not. Those wisps are drawn
// apart from it, among the characters by a line of their own, less what stands in front of them.

import { drawWisps, trailOf, wispAt, type Wisp } from "./bodysmoke.js";
import { groundLayer, hiddenLayer, playerLayer, type LayerCut } from "./groundlayers.js";
import { glowsUnder } from "./glowqueue.js";
import { tileArt } from "./reflection.js";

const GID_MASK = 0x0fffffff;
/** How many tiles a stack that shares one foot has at most (as glmap's). */
const STACK = 16;
/** px from the character's own line within which its smoke is at its depth. */
const NEAR = 3;
/** How much of a wisp's size, to each side of its middle, is seen, and how far one who stands reaches. */
const SEEN = 0.4, BODY = { across: 14, up: 44 } as const;

/** A tile that stands: where it lies, and its foot. What is over all characters stands in front of everything. */
export interface StandingTile { gid: number; x: number; y: number; foot: number }
/** One who stands among the characters. */
export interface Stands { x?: number; feet: number }
/** Smoke of one depth, away from its character. `over`: it lies over tiles that hide the character. */
export interface Trail { feet: number; over: boolean; draw: (on: CanvasRenderingContext2D) => void }

/** The standing tiles that touch a rect of the world, the lowest layer first. */
export function tilesIn(map: any, left: number, top: number, right: number, bottom: number): StandingTile[] {
  const size = Number(map?.chunkSize) || 0, tw = Number(map?.tilewidth) || 16, th = Number(map?.tileheight) || 16, out: StandingTile[] = [];
  if (!size || !map?.loadedChunks) return out;
  const cuts: LayerCut[] = map.layerCuts || [];
  const x0 = Math.floor(left / tw), x1 = Math.floor(right / tw), y0 = Math.floor(top / th), y1 = Math.floor(bottom / th);
  for (let cy = Math.floor(y0 / size); cy <= Math.floor(y1 / size); cy++) for (let cx = Math.floor(x0 / size); cx <= Math.floor(x1 / size); cx++) {
    const chunk: any = map.loadedChunks.get(`${cx}-${cy}`);
    if (!chunk?.layers) continue;
    const w = Number(chunk.width) || size, h = Number(chunk.height) || size, below: any = map.loadedChunks.get(`${cx}-${cy + 1}`);
    const layers = chunk.layers
      .filter((l: any) => l?.data && !hiddenLayer(l.name) && !groundLayer(Number(l.zIndex) || 0, cuts))
      .sort((p: any, q: any) => (Number(p.zIndex) || 0) - (Number(q.zIndex) || 0));
    for (const layer of layers) {
      const sorted = playerLayer(Number(layer.zIndex) || 0, cuts), under = sorted ? below?.layers?.find((l: any) => l.name === layer.name)?.data : null;
      const at = (column: number, row: number): number => (row < h ? layer.data[row * w + column] : row - h < h ? under?.[(row - h) * w + column] : 0) & GID_MASK;
      for (let ty = Math.max(y0, cy * size); ty <= Math.min(y1, cy * size + h - 1); ty++) for (let tx = Math.max(x0, cx * size); tx <= Math.min(x1, cx * size + w - 1); tx++) {
        const column = tx - cx * size, gid = at(column, ty - cy * size);
        if (!gid) continue;
        let last = ty - cy * size;
        if (sorted) for (let i = 0; i < STACK && at(column, last + 1); i++) last++;
        out.push({ gid, x: tx * tw, y: ty * th, foot: sorted ? (cy * size + last + 1) * th : Infinity });
      }
    }
  }
  return out;
}

/** Whether something with its foot at `foot` is between the two depths: in front of one of them only. */
const between = (foot: number, a: number, b: number): boolean => foot > Math.min(a, b) && foot <= Math.max(a, b);

/**
 * Sets the wisps of `host` that something parts from it aside, in groups of one depth: for each its line and its wisps. `feet` is the
 * line `host` is sorted by, `others` are those who stand near, `tilesOf` gives the standing tiles that touch a rect.
 */
export function partTrail(host: object, feet: number, now: number, others: readonly Stands[], tilesOf: (left: number, top: number, right: number, bottom: number) => StandingTile[], tile: { w: number; h: number }): Array<{ feet: number; over: boolean; wisps: Wisp[]; hiding: StandingTile[] }> {
  const trail = trailOf(host, feet, now);
  if (!trail) return [];
  const away: Array<{ wisp: Wisp; depth: number; left: number; right: number; top: number; bottom: number }> = [];
  const all = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
  for (const wisp of trail.wisps) {
    const depth = wisp.ground + trail.under;
    if (Math.abs(depth - feet) <= NEAR) continue;
    const { x, y, size } = wispAt(wisp, now), half = size * SEEN;
    const one = { wisp, depth, left: x - half, right: x + half, top: y - half, bottom: y + half };
    away.push(one);
    all.left = Math.min(all.left, one.left);
    all.right = Math.max(all.right, one.right);
    all.top = Math.min(all.top, one.top);
    all.bottom = Math.max(all.bottom, one.bottom);
  }
  if (!away.length) return [];
  const tiles = tilesOf(all.left, all.top, all.right, all.bottom);
  const people = others.filter((o) => o.x !== undefined && o.x + BODY.across > all.left && o.x - BODY.across < all.right && o.feet > all.top && o.feet - BODY.up < all.bottom);
  // (between two of these lines everything is at the same depth)
  const lines = [...new Set([...tiles.map((t) => t.foot), ...people.map((o) => o.feet)])].filter((line) => line !== Infinity).sort((a, b) => a - b);
  const groups = new Map<string, { feet: number; over: boolean; wisps: Wisp[]; hiding: StandingTile[] }>();
  for (const { wisp, depth, left, right, top, bottom } of away) {
    const byTile = tiles.some((t) => between(t.foot, depth, feet) && t.x < right && t.x + tile.w > left && t.y < bottom && t.y + tile.h > top);
    if (!byTile && !people.some((o) => between(o.feet, depth, feet) && o.x! - BODY.across < right && o.x! + BODY.across > left && o.feet - BODY.up < bottom && o.feet > top)) continue;
    wisp.apart = true;
    const over = byTile && depth > feet, step = lines.filter((line) => line <= depth).length, key = `${over}|${step}`;
    let group = groups.get(key);
    // (those in the scene are drawn before all that is in front of the character: only what is behind it is left to hide them)
    if (!group) groups.set(key, (group = { feet: depth, over, wisps: [], hiding: tiles.filter((t) => t.foot > depth && (over || t.foot <= feet)) }));
    group.wisps.push(wisp);
  }
  return [...groups.values()];
}

let sheet: CanvasRenderingContext2D | null = null;

/** Draws wisps less the tiles that hide them. */
function drawLess(on: CanvasRenderingContext2D, host: object, wisps: Wisp[], hiding: StandingTile[], now: number): void {
  const crisp = on.imageSmoothingEnabled;
  on.imageSmoothingEnabled = true;
  if (!hiding.length) drawWisps(on, host, wisps, now, true);
  else {
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const w of wisps) {
      const { x, y, size } = wispAt(w, now), half = size * 0.6;
      left = Math.min(left, Math.floor(x - half));
      right = Math.max(right, Math.ceil(x + half));
      top = Math.min(top, Math.floor(y - half));
      bottom = Math.max(bottom, Math.ceil(y + half));
    }
    const width = right - left, height = bottom - top;
    // (px of the world, as the tiles are: small, and drawn by the processor, so it is quick to send to the graphics card)
    sheet ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    const { canvas } = sheet;
    if (canvas.width < width || canvas.height < height) {
      canvas.width = Math.max(256, canvas.width, width);
      canvas.height = Math.max(256, canvas.height, height);
    }
    sheet.setTransform(1, 0, 0, 1, 0, 0);
    sheet.globalAlpha = 1;
    sheet.globalCompositeOperation = "source-over";
    sheet.clearRect(0, 0, canvas.width, canvas.height);
    sheet.translate(-left, -top);
    drawWisps(sheet, host, wisps, now, false);
    sheet.globalAlpha = 1;
    sheet.globalCompositeOperation = "destination-out";
    const th = Number(window.mapData?.tileheight) || 16;
    for (const t of hiding) {
      const art = tileArt(t.gid);
      // (one taller than its cell stands on the cell's bottom left)
      if (art) sheet.drawImage(art.img, art.sx, art.sy, art.w, art.h, t.x, t.y + th - art.h, art.w, art.h);
    }
    on.drawImage(canvas, 0, 0, width, height, left, top, width, height);
  }
  on.imageSmoothingEnabled = crisp;
}

/** The smoke of `host` that is to be drawn apart from it in this frame. Called before it is drawn. */
export function trailsOf(host: object, feet: number, others: readonly Stands[], now = performance.now()): Trail[] {
  const map = window.mapData as any;
  const tile = { w: Number(map?.tilewidth) || 16, h: Number(map?.tileheight) || 16 };
  return partTrail(host, feet, now, others, (...rect) => tilesIn(map, ...rect), tile).map((group) => ({
    feet: group.feet, over: group.over,
    draw: (on) => {
      glowsUnder(!group.over);
      drawLess(on, host, group.wisps, group.hiding, now);
      glowsUnder(false);
    },
  }));
}
