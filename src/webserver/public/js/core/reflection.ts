// Reflections: tiles the map editor's Reflect tab marks (still water, ice, polished floors) mirror whoever stands over
// them, and what stands beside them (trees, rocks, walls: the tiles on the layer sorted with the characters and the
// layers over them). Each frame the characters are drawn upside down about their feet, and the standing tiles about
// their object's foot, into a layer of their own, tinted and rippled, and that layer is shown on the cells whose top
// ground tile (the map's layers under the characters) reflects.

import { getVisibleLayersSorted, layersInPose } from "./layeredAnimation.js";
import { tilePixels } from "./tilepixels.js";
import { TileCopies } from "./tilesetpictures.js";
import { drawAgain, reachOf, type EffectSource } from "./effectparticles.js";
import { glowsOf, queueShine, type GlowDraw } from "./glowqueue.js";
import { groundLayer, hiddenLayer, type LayerCut } from "./groundlayers.js";

export { groundLayer };

const GID_MASK = 0x1fffffff;

// The tiles that reflect (kept by the server in tile_reflect).
/** tileset key -> the ids of its tiles that reflect */
export type TileReflectList = Record<string, number[]>;
let reflectList: TileReflectList = {};
let reflectRev = 0;
const reflectListeners = new Set<(list: TileReflectList) => void>();

/** The list as this client has it. */
export function getTileReflect(): TileReflectList {
  return reflectList;
}

/** Changes each time the list does. */
export function tileReflectRevision(): number {
  return reflectRev;
}

/** Take the list the server sent (TILE_REFLECT, at login and after a save). */
export function setTileReflect(data: unknown): void {
  reflectList = data && typeof data === "object" && !Array.isArray(data) ? (data as TileReflectList) : {};
  reflectRev++;
  for (const listen of reflectListeners) listen(reflectList);
}

export function onTileReflect(listen: (list: TileReflectList) => void): () => void {
  reflectListeners.add(listen);
  return () => reflectListeners.delete(listen);
}

/** The gids of the current map that reflect: the tiles on the list, by their tileset's key. */
export function reflectGids(tilesets: any[] | null | undefined, list: TileReflectList, keyOf: (ts: any) => string): Set<number> {
  const out = new Set<number>();
  for (const ts of tilesets ?? []) {
    const first = Number(ts?.firstgid) || 0;
    for (const id of list[keyOf(ts)] ?? []) if (Number.isInteger(id) && id >= 0) out.add(first + id);
  }
  return out;
}

/** The gid each cell of a rect reflects with, row by row from the cell `x0,y0`; 0 for one that does not reflect. */
export type ReflectCells = { x0: number; y0: number; across: number; down: number; gids: Int32Array };

/**
 * The cells (tile x, y) from `x0,y0` to `x1,y1` (inclusive) whose top ground tile reflects, with that tile; null when none
 * does. A cell with something laid over the water (a lily pad, a bridge) does not reflect.
 */
export function reflectCells(map: any, reflecting: Set<number>, x0: number, y0: number, x1: number, y1: number): ReflectCells | null {
  const size = Number(map?.chunkSize) || 0, across = x1 - x0 + 1, down = y1 - y0 + 1;
  if (!reflecting.size || !size || !map?.loadedChunks || across <= 0 || down <= 0) return null;
  const cuts: LayerCut[] = map.layerCuts || [], gids = new Int32Array(across * down);
  let any = false;
  for (let cy = Math.floor(y0 / size); cy <= Math.floor(y1 / size); cy++) {
    for (let cx = Math.floor(x0 / size); cx <= Math.floor(x1 / size); cx++) {
      const chunk: any = map.loadedChunks.get(`${cx}-${cy}`);
      if (!chunk?.layers) continue;
      const w = Number(chunk.width) || size, h = Number(chunk.height) || size, left = cx * size, top = cy * size;
      const layers: any[] = chunk.layers.filter((l: any) => l?.data && !hiddenLayer(l.name) && groundLayer(Number(l.zIndex) || 0, cuts))
        .sort((p: any, q: any) => (Number(q.zIndex) || 0) - (Number(p.zIndex) || 0)).map((l: any) => l.data);
      const right = Math.min(x1, left + w - 1), bottom = Math.min(y1, top + h - 1);
      for (let ty = Math.max(y0, top); ty <= bottom; ty++) {
        for (let tx = Math.max(x0, left); tx <= right; tx++) {
          const i = (ty - top) * w + tx - left;
          for (const data of layers) {
            const gid = data[i] & GID_MASK;
            if (!gid) continue;
            if (reflecting.has(gid)) { gids[(ty - y0) * across + tx - x0] = gid; any = true; }
            break;
          }
        }
      }
    }
  }
  return any ? { x0, y0, across, down, gids } : null;
}

/** Whether a cell is one that reflects. */
const reflectsAt = (cells: ReflectCells, tx: number, ty: number): boolean =>
  tx >= cells.x0 && ty >= cells.y0 && tx < cells.x0 + cells.across && ty < cells.y0 + cells.down && cells.gids[(ty - cells.y0) * cells.across + tx - cells.x0] !== 0;

/** How many rows lower than its own foot a stack of standing tiles takes the foot of one beside it: the sides of a tree's
 *  crown end a row or two over its trunk, and are mirrored about the trunk's foot with it. */
const FOOT_REACH = 2;

/**
 * The foot (the tile row under the last tile) each standing cell (by cellKey) is mirrored about. A column's unbroken
 * stack of standing tiles has its own foot, as the y-sort's (glmap's objectBase), or the lowest foot of a stack beside it
 * that it overlaps, no more than FOOT_REACH rows lower. So the whole of a tree is mirrored about one line, while two
 * things that only touch, a row of fence beside a tree, keep their own.
 */
export function standingFeet(standing: Iterable<number>): Map<number, number> {
  const rows = new Map<number, number[]>();
  for (const k of standing) {
    const [tx, ty] = cellOf(k);
    let list = rows.get(tx);
    if (!list) rows.set(tx, list = []);
    list.push(ty);
  }
  type Stack = { top: number; bottom: number; foot: number };
  const stacks = new Map<number, Stack[]>();
  for (const [tx, list] of rows) {
    list.sort((a, b) => a - b);
    const out: Stack[] = [];
    for (const ty of list) {
      const last = out[out.length - 1];
      if (last && ty === last.bottom + 1) last.bottom = ty;
      else if (!last || ty > last.bottom) out.push({ top: ty, bottom: ty, foot: 0 });
    }
    for (const s of out) s.foot = s.bottom + 1;
    stacks.set(tx, out);
  }
  // (a foot only ever moves down, and no further than FOOT_REACH under its stack: this settles)
  for (let pass = 0, moved = true; moved && pass < 64; pass++) {
    moved = false;
    for (const [tx, list] of stacks) {
      for (const s of list) {
        for (const side of [stacks.get(tx - 1), stacks.get(tx + 1)]) {
          for (const t of side ?? []) {
            if (t.top > s.bottom || t.bottom < s.top) continue;
            if (t.foot > s.foot && t.foot - (s.bottom + 1) <= FOOT_REACH) {
              s.foot = t.foot;
              moved = true;
            }
          }
        }
      }
    }
  }
  const feet = new Map<number, number>();
  for (const [tx, list] of stacks) for (const s of list) for (let ty = s.top; ty <= s.bottom; ty++) feet.set(cellKey(tx, ty), s.foot);
  return feet;
}

/**
 * The standing tiles (on the layer sorted with the characters and the layers over them: trees, rocks, walls, roofs) of
 * the cells from `x0,y0` to `x1,y1`, by cellKey: each cell's gids, the lowest layer first. Layers never drawn, and those
 * the map editor hides (`visible`), are left out.
 */
export function standingTiles(map: any, x0: number, y0: number, x1: number, y1: number, visible?: ((name: string) => boolean) | null): Map<number, number[]> {
  const out = new Map<number, number[]>();
  const size = Number(map?.chunkSize) || 0;
  if (!size || !map?.loadedChunks) return out;
  const cuts: LayerCut[] = map.layerCuts || [];
  for (let cy = Math.floor(y0 / size); cy <= Math.floor(y1 / size); cy++) {
    for (let cx = Math.floor(x0 / size); cx <= Math.floor(x1 / size); cx++) {
      const chunk: any = map.loadedChunks.get(`${cx}-${cy}`);
      if (!chunk?.layers) continue;
      const w = Number(chunk.width) || size, h = Number(chunk.height) || size;
      const layers = chunk.layers
        .filter((l: any) => l?.data && !hiddenLayer(l.name) && !groundLayer(Number(l.zIndex) || 0, cuts) && (!visible || visible(l.name)))
        .sort((p: any, q: any) => (Number(p.zIndex) || 0) - (Number(q.zIndex) || 0));
      if (!layers.length) continue;
      const ax = Math.max(x0, cx * size), bx = Math.min(x1, cx * size + w - 1);
      const ay = Math.max(y0, cy * size), by = Math.min(y1, cy * size + h - 1);
      for (let ty = ay; ty <= by; ty++) {
        for (let tx = ax; tx <= bx; tx++) {
          const i = (ty - cy * size) * w + (tx - cx * size);
          let gids: number[] | null = null;
          for (const l of layers) {
            const gid = l.data[i] & GID_MASK;
            if (gid) (gids ??= []).push(gid);
          }
          if (gids) out.set(cellKey(tx, ty), gids);
        }
      }
    }
  }
  return out;
}

/** Where a copy of a gid's tile is (tilesetpictures.ts), for the current map's tilesets (null: its picture is not there yet). */
export type TileArt = { img: CanvasImageSource; sx: number; sy: number; w: number; h: number };
let artFor = { tilesets: null as any, art: new Map<number, TileArt>(), copies: new TileCopies() };
export function tileArt(gid: number): TileArt | null {
  const map = window.mapData;
  const tilesets: any[] = map?.tilesets ?? [];
  if (artFor.tilesets !== map?.tilesets) artFor = { tilesets: map?.tilesets, art: new Map(), copies: new TileCopies() };
  const known = artFor.art.get(gid);
  if (known) return known;
  let index = -1;
  for (let i = 0; i < tilesets.length; i++) {
    const first = Number(tilesets[i]?.firstgid) || 0;
    if (first <= gid && (index < 0 || first > Number(tilesets[index].firstgid))) index = i;
  }
  const ts = tilesets[index];
  const img: any = ts ? map?.images?.[index] : null;
  if (!img || (!(img instanceof HTMLCanvasElement) && !img.complete)) return null;
  const w = Number(ts.tilewidth) || 16, h = Number(ts.tileheight) || 16;
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  const perRow = Math.floor((Number(ts.imagewidth) || iw) / w) || 1;
  const local = gid - Number(ts.firstgid);
  const sx = (local % perRow) * w, sy = Math.floor(local / perRow) * h;
  if (sx + w > iw || sy + h > ih) return null;
  const art = { ...(artFor.copies.copy(img, sx, sy, w, h) ?? { img, sx, sy }), w, h };
  artFor.art.set(gid, art);
  return art;
}

/** One who is mirrored: their sprite (layered, or one picture), where it is centred, its scale, and the line of its feet. */
export interface Mirrored {
  anim: any; image?: HTMLImageElement | null; x: number; y: number; scale: number; feet: number;
  /** Draws them as they are drawn in the world, in place of their bare pictures; `turned`: their layers seen from the other side. */
  figure?: (ctx: CanvasRenderingContext2D, turned: any[] | null) => void;
  /** The effects on them. */
  effects?: EffectSource[];
  /** Where the smoke about them reaches: left, top, right, bottom. */
  smoke?: readonly [number, number, number, number] | null;
  /** Where a height on them is, for one drawn larger or smaller than their pictures (`size`). */
  heightOn?: (at: number) => number;
  size?: number;
}
/** How far from them (px) what is about them is mirrored too: past the longest trail one on a fast mount leaves, or its end is cut. */
const ABOUT = 480;
/** Mirrored up into the water above them, what trails behind a character running toward it would lie far out on the water, ahead
 *  of them. Past the soles it fades out over this many px. */
const TRAIL = 30;
/** How far a character's body reaches to each side of its middle (px), for the water near it. */
const HALF = 12;
/** px round the pictures for the light along their edge (bodylook.ts). */
const EDGE = 6;

/** How strong the reflection is, its tint, and its ripple (px each way, waves per px, how fast). A light tint or a weak picture brings
 *  a dark body to just the brightness of the water: it can no longer be seen there. */
const ALPHA = 0.78;
const TINT = "rgba(120, 170, 215, 0.06)";
const RIPPLE_PX = 1, RIPPLE_FREQ = 0.35, RIPPLE_SPEED = 3;
/** The margin (tiles) round the view the cells are found for, and the grid its edges keep to. */
const SCAN_MARGIN = 8, SCAN_GRID = 16;

/** The reflections are drawn here side by side, then rippled into `rippled`, cut to the water, and shown. */
let scratch: HTMLCanvasElement | null = null;
let rippled: HTMLCanvasElement | null = null;
/** What shines of them, as `rippled`: the light draws it at the end of the frame. */
let shining: HTMLCanvasElement | null = null;
/** The standing tiles whose reflection falls on the cells, by the foot they are mirrored about (world px): each one's
 *  gid and the cell it is in. */
type StandingGroup = { foot: number; tiles: Array<[number, number, number]> };
let cells: { key: string; at: number; path: Path2D | null; water: ReflectCells | null; mask: HTMLCanvasElement | null; mx: number; my: number; mpx: number; mpy: number; standing: StandingGroup[] } =
  { key: "", at: 0, path: null, water: null, mask: null, mx: 0, my: 0, mpx: 1, mpy: 1, standing: [] };

/**
 * The standing tiles of the cells from `x0,y0` to `x1,y1` whose reflection, mirrored about their foot (standingFeet),
 * falls on a cell that `reflects`, grouped by that foot (tile rows).
 */
export function standingReflected(tiles: Map<number, number[]>, reflects: (tx: number, ty: number) => boolean): Array<{ foot: number; tiles: Array<[number, number, number]> }> {
  const feet = standingFeet(tiles.keys());
  const groups = new Map<number, Array<[number, number, number]>>();
  for (const [k, gids] of tiles) {
    const foot = feet.get(k);
    if (foot === undefined) continue;
    const [tx, ty] = cellOf(k);
    // (the row it is mirrored onto, and the one under it for a tile taller than its cell)
    const row = 2 * foot - ty - 1;
    if (!reflects(tx, row) && !reflects(tx, row + 1)) continue;
    let list = groups.get(foot);
    if (!list) groups.set(foot, list = []);
    for (const gid of gids) list.push([gid, tx, ty]);
  }
  return [...groups].map(([foot, list]) => ({ foot, tiles: list }));
}
/** A cell as one number, up to 1024 cells before the map's first. (Below 2^30 on any map there is: numbers beyond are many times
 *  slower to look up.) */
export const cellKey = (tx: number, ty: number): number => (ty + 1024) * 65536 + (tx + 1024);
const cellOf = (key: number): [number, number] => [(key % 65536) - 1024, Math.floor(key / 65536) - 1024];
let gidsFor: { tilesets: any; rev: number; gids: Set<number> } = { tilesets: null, rev: -1, gids: new Set() };

// Where on a reflective tile the water is. A shore tile is part water, part bank: only its water reflects. The water's
// colours are those of the reflective tiles in open water (all eight neighbours reflect too); a pixel of a reflective
// tile in one of those colours (or not drawn at all: the water under it shows) is water. Worked out at a coarse grid
// (MASK_PX world px a cell) and shown smoothed, so the reflection fades out toward the bank instead of stopping at a line.
const MASK_PX = 4;
/** How much of the colours of the open water's tiles make up its palette (the rest: a rock, a fleck of foam). */
const PALETTE_SHARE = 0.9;
/** The same, when no tile in view lies in open water (a narrow stream): the commonest colours of all its tiles. */
const PALETTE_SHARE_NARROW = 0.5;
/** A colour, quantized: near colours match. */
const quant = (r: number, g: number, b: number) => ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
let water: { map: any; rev: number; open: Set<number>; palette: Set<number> | null; masks: Map<number, Uint8Array | null> } =
  { map: null, rev: -1, open: new Set(), palette: null, masks: new Map() };
/** The colours making up `share` of the counted ones, commonest first. */
function commonest(counts: Map<number, number>, share: number): Set<number> {
  let total = 0;
  for (const n of counts.values()) total += n;
  const out = new Set<number>();
  let got = 0;
  for (const [key, n] of [...counts].sort((a, b) => b[1] - a[1])) {
    if (got >= share * total) break;
    out.add(key);
    got += n;
  }
  return out;
}
/**
 * The water palette, from the gids of open water (`open`), or failing those from all the reflective cells' gids by how
 * often each lies in view (`seen`). Null when no picture can be read: then every reflective tile is all water.
 */
export function waterPalette(open: Iterable<number>, seen: Map<number, number>, pixels = tilePixels): Set<number> | null {
  const counts = new Map<number, number>();
  const count = (gid: number, weight: number) =>
    pixels(gid, (r, g, b, a) => {
      if (a >= 128) {
        const k = quant(r, g, b);
        counts.set(k, (counts.get(k) ?? 0) + weight);
      }
    });
  let any = false;
  for (const gid of open) any = count(gid, 1) || any;
  if (any && counts.size) return commonest(counts, PALETTE_SHARE);
  for (const [gid, n] of seen) count(gid, n);
  return counts.size ? commonest(counts, PALETTE_SHARE_NARROW) : null;
}
/** Whether a colour is (near enough) one of the palette's. */
function inPalette(palette: Set<number>, r: number, g: number, b: number): boolean {
  const qr = r >> 3, qg = g >> 3, qb = b >> 3;
  for (let dr = -1; dr <= 1; dr++) {
    for (let dg = -1; dg <= 1; dg++) {
      for (let db = -1; db <= 1; db++) {
        const R = qr + dr, G = qg + dg, B = qb + db;
        if (R < 0 || G < 0 || B < 0 || R > 31 || G > 31 || B > 31) continue;
        if (palette.has((R << 10) | (G << 5) | B)) return true;
      }
    }
  }
  return false;
}
/**
 * A gid's tile as a coarse grid of how much of each cell (`mpx` x `mpy` px) is water, 0 to 255, row by row; null when
 * all of it is (or its picture cannot be read).
 */
export function waterMask(gid: number, palette: Set<number>, cols: number, rows: number, mpx: number, mpy: number, pixels = tilePixels): Uint8Array | null {
  const wet = new Uint16Array(cols * rows);
  let all = true;
  const read = pixels(gid, (r, g, b, a, x, y) => {
    const c = Math.min(cols - 1, Math.floor(x / mpx)), rw = Math.min(rows - 1, Math.floor(y / mpy));
    if (a < 128 || inPalette(palette, r, g, b)) wet[rw * cols + c]++;
    else all = false;
  });
  if (!read || all) return null;
  const out = new Uint8Array(cols * rows);
  for (let i = 0; i < out.length; i++) out[i] = Math.round((wet[i] / (mpx * mpy)) * 255);
  return out;
}

/** The sprite's frames, each with where it is drawn (world px), and the top and bottom of them all. */
/** The share of a frame's height above what it shows (its first row with a seen px), worked out once per picture. */
const blankAbove = new WeakMap<object, number>();
/** When a picture cannot be read (one from another site, without leave to read it): a character's frame is about this
 *  empty above its head. */
const BLANK_GUESS = 0.25;
let probe: CanvasRenderingContext2D | null = null;
function blankShare(img: CanvasImageSource, w: number, h: number): number {
  const held = blankAbove.get(img as object);
  if (held !== undefined) return held;
  let share = BLANK_GUESS;
  try {
    probe ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    if (probe && w > 0 && h > 0) {
      probe.canvas.width = w;
      probe.canvas.height = h;
      probe.clearRect(0, 0, w, h);
      probe.drawImage(img, 0, 0, w, h);
      const px = probe.getImageData(0, 0, w, h).data;
      let row = h;
      for (let i = 3; i < px.length; i += 4) {
        if (px[i] > 0) {
          row = Math.floor((i >> 2) / w);
          break;
        }
      }
      share = row / h;
    }
  } catch {
    // (kept as the guess)
  }
  blankAbove.set(img as object, share);
  return share;
}

/** The sprite's frames, each with where it is drawn (world px); the top and bottom of them all, and the top of what
 *  they show (the head, not the frame's empty space above it). */
function frames(m: Mirrored, layers?: any[] | null): { parts: Array<[CanvasImageSource, number, number, number, number]>; top: number; bottom: number; head: number } {
  const s = m.scale > 0 ? m.scale : 1;
  const parts: Array<[CanvasImageSource, number, number, number, number]> = [];
  let top = Infinity, bottom = -Infinity, head = Infinity;
  const add = (img: CanvasImageSource, w: number, h: number, ox: number, oy: number) => {
    const x = m.x - (w * s) / 2 + ox * s, y = m.y - (h * s) / 2 + oy * s;
    parts.push([img, x, y, w * s, h * s]);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y + h * s);
    head = Math.min(head, y + blankShare(img, w, h) * h * s);
  };
  if (m.anim?.layers) {
    for (const l of layers ?? getVisibleLayersSorted(m.anim)) {
      const frame: any = l.frames?.[l.currentFrame];
      const img = frame?.imageElement;
      if (!frame?.width || !frame?.height || !img?.complete) continue;
      add(img, frame.width, frame.height, frame.offset?.x || 0, frame.offset?.y || 0);
    }
  }
  if (!parts.length && m.image?.complete && m.image.naturalWidth) add(m.image, m.image.width, m.image.height, 0, 0);
  if (m.heightOn && parts.length) [top, bottom, head] = [m.heightOn(top), m.heightOn(bottom), m.heightOn(head)];
  return { parts, top, bottom, head };
}

/**
 * The poses a reflection mirrored up into the water above shows, best first: the other way along north and south, as
 * the side facing the water is what it mirrors (one facing the water sees their face, one with their back to it the
 * back of their head). A diagonal falls back to the straight pose. None for a pose facing east or west: that side is
 * the same either way.
 */
export function posesFacingBack(animationName: string): string[] {
  const split = animationName.lastIndexOf("_");
  if (split <= 0) return [];
  const base = animationName.substring(0, split), direction = animationName.substring(split + 1);
  const swap = direction.startsWith("up") ? "down" : direction.startsWith("down") ? "up" : "";
  if (!swap) return [];
  const turned = swap + direction.substring(direction.startsWith("up") ? 2 : 4);
  return turned === swap ? [`${base}_${swap}`] : [`${base}_${turned}`, `${base}_${swap}`];
}

/** The layers of one mirrored up into the water above, facing the other way (null: as they are). */
function turnedLayers(m: Mirrored): any[] | null {
  const anim = m.anim;
  if (!anim?.layers || typeof anim.currentAnimationName !== "string") return null;
  for (const pose of posesFacingBack(anim.currentAnimationName)) {
    const layers = layersInPose(anim, pose);
    if (layers) return layers;
  }
  return null;
}

/** Where the head of a layer is while its animation plays (px from the character's middle, at its lowest), by its frames. */
const layerHeads = new WeakMap<object, number>();

/** The top of what a character shows, at one height for the whole of an animation: `head` as it is now goes up and down with
 *  each breath, and a reflection that hung on it would jump, or come and go, while they stand still. */
function steadyHead(m: Mirrored, head: number): number {
  let top = Infinity;
  for (const l of (m.anim?.layers && getVisibleLayersSorted(m.anim)) || []) {
    if (!l.frames?.length) continue;
    let own = layerHeads.get(l.frames);
    if (own === undefined) {
      own = -Infinity;
      let all = true;
      for (const frame of l.frames as any[]) {
        const img = frame?.imageElement;
        if (!frame?.width || !frame?.height || !img?.complete) all = false;
        else own = Math.max(own, (frame.offset?.y || 0) - frame.height / 2 + blankShare(img, frame.width, frame.height) * frame.height);
      }
      if (all) layerHeads.set(l.frames, own);
    }
    if (own > -Infinity) top = Math.min(top, own);
  }
  if (top === Infinity) return head;
  const y = m.y + top * (m.scale > 0 ? m.scale : 1);
  return m.heightOn ? m.heightOn(y) : y;
}

/**
 * Where a character's reflection is mirrored from. The line of its feet when the water lies below them (the usual case,
 * and when they wade in it). The top of its head (`top`) when the water lies above them, as on a south shore: the
 * reflection rises from the head into the water behind them. Mirrored about the water's edge instead, it would float twice
 * the head's distance from that edge away, and the edge is often a tile line above the head (a shore tile that is not
 * marked to reflect). Water counts as soon as the reflection reaches it, so it comes into view from its edge as they
 * walk up to it, never all at once. `half`: how far they reach to each side.
 */
export function mirrorLine(feet: number, top: number, x: number, reflects: (x: number, y: number) => boolean, half = 0): number {
  if (reflects(x, feet + 4)) return feet;
  const head = Math.min(top, feet), tall = feet - head;
  // (how far the water is above the head: 0 for one standing on the shore, the water behind them)
  let above = Infinity, below = Infinity;
  for (let at = x - half; at <= x + half; at += 4) {
    for (let y = Math.floor(feet) - 1; y > head - Math.min(tall + TRAIL, above); y -= 2) if (reflects(at, y)) { above = Math.max(0, head - y); break; }
    for (let y = feet; y < feet + Math.min(tall, below); y += 2) if (reflects(at, y)) { below = y - feet; break; }
  }
  return above < below ? head : feet;
}

/**
 * Draws the reflections into `ctx` (set to world px: the map's offset translated, and the zoom), for `mirrored`, on the
 * reflective cells in view. Draws nothing when no cell in view reflects.
 */
/** The gids of the current map that reflect (kept until its tilesets or the list change). */
function gidsHere(keyOf: (ts: any) => string): Set<number> {
  const map = window.mapData;
  if (gidsFor.tilesets !== map?.tilesets || gidsFor.rev !== reflectRev) {
    gidsFor = { tilesets: map?.tilesets, rev: reflectRev, gids: reflectGids(map?.tilesets, reflectList, keyOf) };
  }
  return gidsFor.gids;
}

/** Whether any tile of the current map reflects: when none does, there is nothing to gather for drawReflections. */
export function mapReflects(keyOf: (ts: any) => string): boolean {
  return !!window.mapData && gidsHere(keyOf).size > 0;
}

/**
 * How much of each px of a rect of cells is water, 0 to 255, each cell `cols` x `rows` px, by the masks of their tiles
 * (waterMask; null: all water). Into `alpha` as it is, and into `soft` (the alpha of px without color) with each px the mean
 * of it and its eight neighbours, so no edge is a straight line. Both are to be clear before.
 */
export function softWater(water: ReflectCells, cols: number, rows: number, maskOf: (gid: number) => Uint8Array | null, alpha: Uint8Array, soft: Uint32Array): void {
  const { across, down, gids } = water, W = across * cols, H = down * rows;
  const masks = new Map<number, Uint8Array | null>();
  const full = new Uint8Array(across * down);
  for (let ty = 0, k = 0; ty < down; ty++) {
    for (let tx = 0; tx < across; tx++, k++) {
      const gid = gids[k]!;
      if (!gid) continue;
      let tile = masks.get(gid);
      if (tile === undefined) masks.set(gid, (tile = maskOf(gid)));
      if (!tile) full[k] = 1;
      for (let r = 0, at = ty * rows * W + tx * cols; r < rows; r++, at += W) {
        if (tile) for (let c = 0; c < cols; c++) alpha[at + c] = tile[r * cols + c]!;
        else alpha.fill(255, at, at + cols);
      }
    }
  }
  for (let ty = 0, k = 0; ty < down; ty++) {
    for (let tx = 0; tx < across; tx++, k++) {
      if (!gids[k]) continue;
      // out on the water nothing is to be softened
      if (tx > 0 && ty > 0 && tx < across - 1 && ty < down - 1 && full[k] && full[k - 1] && full[k + 1] && full[k - across] && full[k + across]
        && full[k - across - 1] && full[k - across + 1] && full[k + across - 1] && full[k + across + 1]) {
        for (let r = 0, at = ty * rows * W + tx * cols; r < rows; r++, at += W) soft.fill(0xff000000, at, at + cols);
        continue;
      }
      // (and a px round the cell, onto the land beside it)
      const ax = Math.max(0, tx * cols - 1), bx = Math.min(W - 1, (tx + 1) * cols);
      const ay = Math.max(0, ty * rows - 1), by = Math.min(H - 1, (ty + 1) * rows);
      for (let y = ay; y <= by; y++) {
        for (let x = ax; x <= bx; x++) {
          const at = y * W + x;
          if (soft[at]) continue;
          let sum = 0;
          for (let yy = Math.max(0, y - 1); yy <= Math.min(H - 1, y + 1); yy++) {
            for (let xx = Math.max(0, x - 1); xx <= Math.min(W - 1, x + 1); xx++) sum += alpha[yy * W + xx]!;
          }
          soft[at] = (Math.round(sum / 9) << 24) >>> 0;
        }
      }
    }
  }
}

/** The cells' water (softWater) as a canvas, one px for each MASK_PX x MASK_PX world px. Null when it cannot be worked out (the
 *  cells' rects are used then). */
let maskBuf: { alpha: Uint8Array; img: ImageData; soft: Uint32Array } | null = null;
function waterMaskCanvas(map: any, here: ReflectCells, tw: number, th: number): HTMLCanvasElement | null {
  const mpx = tw % MASK_PX === 0 ? MASK_PX : 1, mpy = th % MASK_PX === 0 ? MASK_PX : 1;
  const cols = tw / mpx, rows = th / mpy, { across, down, gids } = here;
  const W = across * cols, H = down * rows;
  if (W * H > 4_000_000) return null;
  if (water.map !== map || water.rev !== reflectRev) water = { map, rev: reflectRev, open: new Set(), palette: null, masks: new Map() };
  // how often each tile lies here, and which lie in open water
  const seen = new Map<number, number>();
  let grew = false;
  for (let ty = 0, k = 0; ty < down; ty++) {
    for (let tx = 0; tx < across; tx++, k++) {
      const gid = gids[k]!;
      if (!gid) continue;
      seen.set(gid, (seen.get(gid) ?? 0) + 1);
      if (water.open.has(gid) || tx === 0 || ty === 0 || tx === across - 1 || ty === down - 1) continue;
      if (gids[k - 1] && gids[k + 1] && gids[k - across - 1] && gids[k - across] && gids[k - across + 1] && gids[k + across - 1] && gids[k + across] && gids[k + across + 1]) {
        water.open.add(gid);
        grew = true;
      }
    }
  }
  if (grew || !water.palette) {
    water.palette = waterPalette(water.open, seen);
    water.masks.clear();
  }
  const palette = water.palette;
  if (!palette) return null;
  if (!maskBuf || maskBuf.img.width !== W || maskBuf.img.height !== H) {
    const img = new ImageData(W, H);
    maskBuf = { alpha: new Uint8Array(W * H), img, soft: new Uint32Array(img.data.buffer) };
  } else {
    maskBuf.alpha.fill(0);
    maskBuf.soft.fill(0);
  }
  softWater(here, cols, rows, (gid) => {
    let tile = water.masks.get(gid);
    if (tile === undefined) water.masks.set(gid, (tile = waterMask(gid, palette, cols, rows, mpx, mpy)));
    return tile;
  }, maskBuf.alpha, maskBuf.soft);
  const canvas = cells.mask ?? document.createElement("canvas");
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  canvas.getContext("2d")?.putImageData(maskBuf.img, 0, 0);
  return canvas;
}

export function drawReflections(ctx: CanvasRenderingContext2D, mirrored: Mirrored[], keyOf: (ts: any) => string, now = performance.now()): void {
  const map = window.mapData;
  if (!map) return;
  const gids = gidsHere(keyOf);
  if (!gids.size) return;

  // the world in view, from the canvas's own transform (its zoom and centring included)
  const canvas = ctx.canvas;
  const m = ctx.getTransform();
  if (!m.a || !m.d) return;
  const vx0 = -m.e / m.a, vy0 = -m.f / m.d, vx1 = (canvas.width - m.e) / m.a, vy1 = (canvas.height - m.f) / m.d;
  const tw = Number(map.tilewidth) || 16, th = Number(map.tileheight) || 16;
  // the cells are found for the view and a margin round it, on a grid: found again only once the view nears its edge
  const snap = (v: number, up: boolean) => (up ? Math.ceil(v / SCAN_GRID) : Math.floor(v / SCAN_GRID)) * SCAN_GRID;
  const x0 = snap(Math.floor(Math.min(vx0, vx1) / tw) - SCAN_MARGIN, false), y0 = snap(Math.floor(Math.min(vy0, vy1) / th) - SCAN_MARGIN, false);
  const x1 = snap(Math.floor(Math.max(vx0, vx1) / tw) + SCAN_MARGIN, true), y1 = snap(Math.floor(Math.max(vy0, vy1) / th) + SCAN_MARGIN, true);
  // (the map editor's paint and the layers it shows change the cells: found again when it says they changed)
  const tileEditor = (window as any).tileEditor;
  const edits = tileEditor?.isActive ? Number(tileEditor.editRevision) || 0 : -1;
  const key = `${map.name}|${x0},${y0},${x1},${y1}|${reflectRev}|${map.loadedChunks?.size ?? 0}|${edits}`;
  if (key !== cells.key) {
    const here = reflectCells(map, gids, x0, y0, x1, y1);
    const visible = tileEditor?.isActive && typeof tileEditor.isLayerVisible === "function" ? (name: string) => tileEditor.isLayerVisible(name) : null;
    const standing = here ? standingReflected(standingTiles(map, x0, y0, x1, y1, visible), (tx, ty) => reflectsAt(here, tx, ty)).map((g) => ({ foot: g.foot * th, tiles: g.tiles })) : [];
    const mask = here && waterMaskCanvas(map, here, tw, th);
    let path: Path2D | null = null;
    if (here && !mask) {
      path = new Path2D();
      for (let k = 0; k < here.gids.length; k++) if (here.gids[k]) path.rect((x0 + (k % here.across)) * tw, (y0 + Math.floor(k / here.across)) * th, tw, th);
    }
    cells = { key, at: now, path, water: here, mask, mx: x0 * tw, my: y0 * th, mpx: 1, mpy: 1, standing };
    cells.mpx = tw % MASK_PX === 0 ? MASK_PX : 1;
    cells.mpy = th % MASK_PX === 0 ? MASK_PX : 1;
  }
  const here = cells.water;
  if (!here) return;
  const reflects = (x: number, y: number) => reflectsAt(here, Math.floor(x / tw), Math.floor(y / th));
  // where the water is, to the px of a shore tile (its mask, as worked out for the cells), for the water's edge
  const maskW = cells.mask?.width ?? 0, maskH = cells.mask?.height ?? 0;
  const wet = (x: number, y: number) => {
    if (!cells.mask || !maskBuf || maskBuf.alpha.length !== maskW * maskH) return reflects(x, y);
    const i = Math.floor((x - cells.mx) / cells.mpx), j = Math.floor((y - cells.my) / cells.mpy);
    return i >= 0 && j >= 0 && i < maskW && j < maskH && maskBuf.alpha[j * maskW + i] >= 128;
  };
  /** Whether any cell of the world rect reflects. */
  const anyIn = (x0: number, y0: number, x1: number, y1: number) => {
    for (let ty = Math.floor(y0 / th); ty <= Math.floor(y1 / th); ty++) {
      for (let tx = Math.floor(x0 / tw); tx <= Math.floor(x1 / tw); tx++) if (reflectsAt(here, tx, ty)) return true;
    }
    return false;
  };

  // Each character whose reflection falls on a reflective cell, drawn upside down about its mirror line into its own
  // slot of one canvas (all first, then tinted at once: going back and forth between drawing into it and from it stalls
  // the browser), then shown on the reflective cells in rows that sway a little, as on water. The rest cost nothing but
  // the look-up.
  const row = Math.max(1, Math.round(Math.abs(m.d)));
  const sway = RIPPLE_PX * row;
  // Each slot's drawing, into the canvas set to world px (the slot's rect at its own place), mirrored as it is drawn.
  const shown: Slot[] = [];
  let width = 0, height = 0;

  // The standing tiles (trees, rocks, walls) first, in one slot of their own: whoever stands in front of them is nearer
  // the water, so their reflection lies over the tiles'. Each tile is mirrored about its object's foot.
  if (cells.standing.length) {
    const vw0 = Math.min(vx0, vx1), vw1 = Math.max(vx0, vx1), vh0 = Math.min(vy0, vy1), vh1 = Math.max(vy0, vy1);
    const groups: Array<{ foot: number; draws: Array<[TileArt, number, number]> }> = [];
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (const g of cells.standing) {
      const draws: Array<[TileArt, number, number]> = [];
      for (const [gid, tx, ty] of g.tiles) {
        const art = tileArt(gid);
        if (!art) continue;
        // (a tile taller or wider than its cell stands on the cell's bottom left, as in Tiled)
        const x = tx * tw, y = (ty + 1) * th - art.h;
        const my0 = 2 * g.foot - (y + art.h), my1 = 2 * g.foot - y;
        if (x + art.w < vw0 || x > vw1 || my1 < vh0 || my0 > vh1) continue;
        draws.push([art, x, y]);
        left = Math.min(left, x);
        right = Math.max(right, x + art.w);
        top = Math.min(top, my0);
        bottom = Math.max(bottom, my1);
      }
      if (draws.length) groups.push({ foot: g.foot, draws });
    }
    if (groups.length) {
      // its rect on the canvas, in whole device px, no bigger than the canvas
      const dx0 = Math.max(-sway, Math.floor(Math.min(m.a * left + m.e, m.a * right + m.e)) - sway);
      const dx1 = Math.min(canvas.width + sway, Math.ceil(Math.max(m.a * left + m.e, m.a * right + m.e)) + sway);
      const dy0 = Math.max(0, Math.floor(Math.min(m.d * top + m.f, m.d * bottom + m.f)));
      const dy1 = Math.min(canvas.height, Math.ceil(Math.max(m.d * top + m.f, m.d * bottom + m.f)));
      const w = dx1 - dx0, h = dy1 - dy0;
      if (w > 0 && h > 0) {
        shown.push({
          paint: (r) => {
            for (const g of groups) {
              r.save();
              r.translate(0, 2 * g.foot);
              r.scale(1, -1);
              for (const [art, x, y] of g.draws) r.drawImage(art.img, art.sx, art.sy, art.w, art.h, x, y, art.w, art.h);
              r.restore();
            }
          },
          dx0, dy0, w, h, slot: width,
        });
        width += w;
        height = Math.max(height, h);
      }
    }
  }

  for (const who of mirrored) {
    let { parts, top: spriteTop, bottom: spriteBottom, head } = frames(who);
    if (!parts.length) continue;
    let left = Infinity, right = -Infinity;
    for (const [, x, , w] of parts) {
      left = Math.min(left, x);
      right = Math.max(right, x + w);
    }
    // (none near: nothing to look for)
    const tall = who.feet - Math.min(head, who.feet) + 8;
    const line = anyIn(left, who.feet - 2 * tall - TRAIL, right, who.feet + tall) ? mirrorLine(who.feet, steadyHead(who, head), who.x, wet, HALF) : who.feet;
    let turnedTo: any[] | null = null;
    // (mirrored up into the water above them: the side facing it, so the face of one looking into it)
    if (line !== who.feet) {
      const turned = turnedLayers(who);
      const back = turned ? frames(who, turned) : null;
      if (back?.parts.length) {
        ({ parts, top: spriteTop, bottom: spriteBottom } = back);
        turnedTo = turned;
      }
    }
    if (turnedTo) {
      left = Infinity;
      right = -Infinity;
      for (const [, x, , w] of parts) {
        left = Math.min(left, x);
        right = Math.max(right, x + w);
      }
    }
    if (who.size) [left, right] = [who.x + (left - who.x) * who.size, who.x + (right - who.x) * who.size];
    // what is about them, as far as it reaches
    if (who.figure) {
      left -= EDGE;
      right += EDGE;
      spriteTop -= EDGE;
      spriteBottom += EDGE;
    }
    for (const effect of who.effects ?? []) {
      const { across, up, down } = reachOf(effect, who.x, who.y, ABOUT);
      left = Math.min(left, who.x - across);
      right = Math.max(right, who.x + across);
      spriteTop = Math.min(spriteTop, who.y - up);
      spriteBottom = Math.max(spriteBottom, who.y + down);
    }
    if (who.smoke) {
      left = Math.min(left, Math.max(who.x - ABOUT, who.smoke[0]));
      spriteTop = Math.min(spriteTop, Math.max(who.y - ABOUT, who.smoke[1]));
      right = Math.max(right, Math.min(who.x + ABOUT, who.smoke[2]));
      spriteBottom = Math.max(spriteBottom, Math.min(who.y + ABOUT, who.smoke[3]));
    }
    // (where it is gone, and where it begins to fade)
    const fade: [number, number] | undefined = line !== who.feet && spriteBottom > who.feet ? [2 * line - who.feet - TRAIL, 2 * line - who.feet] : undefined;
    if (fade) spriteBottom = Math.min(spriteBottom, who.feet + TRAIL);
    // (mirrored about the line, the sprite spans from 2 line - its bottom to 2 line - its top)
    const wy0 = 2 * line - spriteBottom, wy1 = 2 * line - spriteTop;
    if (!anyIn(left, wy0, right, wy1)) continue;
    // its rect on the canvas, in whole device px
    const dx0 = Math.floor(Math.min(m.a * left + m.e, m.a * right + m.e)) - sway, dx1 = Math.ceil(Math.max(m.a * left + m.e, m.a * right + m.e)) + sway;
    const dy0 = Math.floor(Math.min(m.d * wy0 + m.f, m.d * wy1 + m.f)), dy1 = Math.ceil(Math.max(m.d * wy0 + m.f, m.d * wy1 + m.f));
    const w = dx1 - dx0, h = dy1 - dy0;
    if (w <= 0 || h <= 0 || dx1 < 0 || dy1 < 0 || dx0 > canvas.width || dy0 > canvas.height) continue;
    const drawn = parts;
    shown.push({
      paint: (r) => {
        r.translate(0, 2 * line);
        r.scale(1, -1);
        for (const effect of who.effects ?? []) drawAgain(effect, r, false, !!turnedTo);
        if (who.figure) who.figure(r, turnedTo);
        else for (const [img, x, y, pw, ph] of drawn) r.drawImage(img, x, y, pw, ph);
        for (const effect of who.effects ?? []) drawAgain(effect, r, true, !!turnedTo);
      },
      dx0, dy0, w, h, slot: width, fade,
    });
    width += w;
    height = Math.max(height, h);
  }
  if (!shown.length) return;

  scratch = roomFor(scratch, width, height);
  rippled = roomFor(rippled, width, height);
  const r = scratch.getContext("2d");
  if (!r) return;
  r.setTransform(1, 0, 0, 1, 0, 0);
  r.clearRect(0, 0, width, height);
  r.imageSmoothingEnabled = false;
  const shines: Array<{ slot: Slot; glows: GlowDraw[] }> = [];
  for (const s of shown) {
    const glows = glowsOf(() => within(r, s, m, () => s.paint(r)));
    if (glows.length) shines.push({ slot: s, glows });
  }
  r.setTransform(1, 0, 0, 1, 0, 0);
  r.globalCompositeOperation = "source-atop";
  r.fillStyle = TINT;
  r.fillRect(0, 0, width, height);
  r.globalCompositeOperation = "source-over";
  layOnWater(rippled, shown, m, row, now);

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = ALPHA;
  for (const s of shown) ctx.drawImage(rippled, s.slot, 0, s.w, s.h, s.dx0, s.dy0, s.w, s.h);
  ctx.restore();

  // what shines of them in the dark, for the light over it
  if (!shines.length) return;
  shining = roomFor(shining, width, height);
  r.clearRect(0, 0, width, height);
  for (const { slot, glows } of shines) {
    within(r, slot, m, () => {
      r.globalCompositeOperation = "lighter";
      r.imageSmoothingEnabled = true;
      for (const g of glows) {
        r.setTransform(g.m);
        r.globalAlpha = Math.min(1, g.a);
        if (g.from) r.drawImage(g.img, g.from.x, g.from.y, g.from.size, g.from.high ?? g.from.size, g.x, g.y, g.w, g.h);
        else r.drawImage(g.img, g.x, g.y, g.w, g.h);
      }
    });
  }
  const lit = shines.map(({ slot }) => slot);
  layOnWater(shining, lit, m, row, now);
  for (const s of lit) queueShine(shining, { x: s.slot, y: 0 }, s.dx0, s.dy0, s.w, s.h, ALPHA);
}

/** A reflection's place: its rect on the screen, and where it lies on the canvases on which it is made. */
interface Slot { paint: (r: CanvasRenderingContext2D) => void; dx0: number; dy0: number; w: number; h: number; slot: number; fade?: [number, number] | undefined }

/** `canvas`, made large enough. (Never small: a small canvas is kept off the graphics card, and copying from it then costs far more.) */
function roomFor(canvas: HTMLCanvasElement | null, width: number, height: number): HTMLCanvasElement {
  canvas ??= document.createElement("canvas");
  if (canvas.width < width || canvas.height < height) {
    canvas.width = Math.max(canvas.width, width, 1024);
    canvas.height = Math.max(canvas.height, height, 512);
  }
  return canvas;
}

/** Draws in world px into a slot, and only there: a tile's edge may lie past the slot's rect. */
function within(r: CanvasRenderingContext2D, s: Slot, m: DOMMatrix, draw: () => void): void {
  r.setTransform(m.a, 0, 0, m.d, m.e - s.dx0 + s.slot, m.f - s.dy0);
  r.save();
  r.beginPath();
  r.rect((s.dx0 - m.e) / m.a, (s.dy0 - m.f) / m.d, s.w / m.a, s.h / m.d);
  r.clip();
  draw();
  if (s.fade) {
    r.setTransform(m.a, 0, 0, m.d, m.e - s.dx0 + s.slot, m.f - s.dy0);
    const out = r.createLinearGradient(0, s.fade[0], 0, s.fade[1]);
    // (softly at both ends: a straight fade is seen as an edge)
    for (const [at, gone] of [[0, 1], [0.25, 0.84], [0.5, 0.5], [0.75, 0.16], [1, 0]] as const) out.addColorStop(at, `rgba(0, 0, 0, ${gone})`);
    r.globalAlpha = 1;
    r.globalCompositeOperation = "destination-out";
    r.fillStyle = out;
    r.fillRect((s.dx0 - m.e) / m.a, (s.dy0 - m.f) / m.d, s.w / m.a, s.fade[1] - (s.dy0 - m.f) / m.d);
  }
  r.restore();
}

/** Copies the slots of `scratch` to `target` rippled row by row, then cut to the reflective cells once for them all (a clip on the
 *  screen's canvas, or one per row, costs several times the whole of the rest). */
function layOnWater(target: HTMLCanvasElement, shown: Slot[], m: DOMMatrix, row: number, now: number): void {
  const q = target.getContext("2d");
  if (!q || !scratch) return;
  q.setTransform(1, 0, 0, 1, 0, 0);
  q.clearRect(0, 0, target.width, target.height);
  q.imageSmoothingEnabled = false;
  const t = (now / 1000) * RIPPLE_SPEED;
  for (const s of shown) {
    for (let y = 0; y < s.h; y += 2 * row) {
      const sh = Math.min(2 * row, s.h - y);
      const dx = Math.round(Math.sin(((s.dy0 + y) / row) * RIPPLE_FREQ + t) * RIPPLE_PX) * row;
      q.drawImage(scratch, s.slot, y, s.w, sh, s.slot + dx, y, s.w, sh);
    }
    // the water, as it lies in this slot (each slot's own rect only, so it cuts nothing of the others)
    q.save();
    q.beginPath();
    q.rect(s.slot, 0, s.w, s.h);
    q.clip();
    q.globalCompositeOperation = "destination-in";
    if (cells.mask) {
      // (smoothed as it is scaled up: the water fades out toward the bank)
      q.setTransform(m.a * cells.mpx, 0, 0, m.d * cells.mpy, m.e - s.dx0 + s.slot + m.a * cells.mx, m.f - s.dy0 + m.d * cells.my);
      q.imageSmoothingEnabled = true;
      // (only the part under this slot, and a px round it for the smoothing)
      const mx0 = Math.max(0, Math.floor(((s.dx0 - m.e) / m.a - cells.mx) / cells.mpx) - 1);
      const my0 = Math.max(0, Math.floor((Math.min(s.dy0 - m.f, s.dy0 + s.h - m.f) / m.d - cells.my) / cells.mpy) - 1);
      const mx1 = Math.min(cells.mask.width, Math.ceil(((s.dx0 + s.w - m.e) / m.a - cells.mx) / cells.mpx) + 1);
      const my1 = Math.min(cells.mask.height, Math.ceil((Math.max(s.dy0 - m.f, s.dy0 + s.h - m.f) / m.d - cells.my) / cells.mpy) + 1);
      if (mx1 > mx0 && my1 > my0) q.drawImage(cells.mask, mx0, my0, mx1 - mx0, my1 - my0, mx0, my0, mx1 - mx0, my1 - my0);
      else q.clearRect(mx0, my0, 0, 0);
    } else if (cells.path) {
      q.setTransform(m.a, 0, 0, m.d, m.e - s.dx0 + s.slot, m.f - s.dy0);
      q.fill(cells.path);
    }
    q.restore();
  }
}
