// Reflections: tiles the map editor's Reflect tab marks (still water, ice, polished floors) mirror whoever stands over
// them, and what stands beside them (trees, rocks, walls: the tiles on the layer sorted with the characters and the
// layers over them). Each frame the characters are drawn upside down about their feet, and the standing tiles about
// their object's foot, into a layer of their own, tinted and rippled, and that layer is shown on the cells whose top
// ground tile (the map's layers under the characters) reflects.

import { getVisibleLayersSorted, layersInPose } from "./layeredAnimation.js";
import { tilePixels } from "./tilepixels.js";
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

/**
 * The cells (tile x, y) from `x0,y0` to `x1,y1` (inclusive) whose top ground tile reflects, as runs along each row:
 * [y, from x, to x]. A cell with something laid over the water (a lily pad, a bridge) does not reflect.
 */
export function reflectRuns(map: any, gids: Set<number>, x0: number, y0: number, x1: number, y1: number): Array<[number, number, number]> {
  const runs: Array<[number, number, number]> = [];
  const size = Number(map?.chunkSize) || 0;
  if (!gids.size || !size || !map?.loadedChunks) return runs;
  const cuts: LayerCut[] = map.layerCuts || [];
  // each chunk's ground layers, top first, looked up once
  const grounds = new Map<string, { w: number; h: number; layers: any[] } | null>();
  const groundOf = (cx: number, cy: number) => {
    const key = `${cx}-${cy}`;
    let g = grounds.get(key);
    if (g === undefined) {
      const chunk: any = map.loadedChunks.get(key);
      g = chunk?.layers ? {
        w: Number(chunk.width) || size, h: Number(chunk.height) || size,
        layers: chunk.layers.filter((l: any) => l?.data && !hiddenLayer(l.name) && groundLayer(Number(l.zIndex) || 0, cuts))
          .sort((p: any, q: any) => (Number(q.zIndex) || 0) - (Number(p.zIndex) || 0)),
      } : null;
      grounds.set(key, g);
    }
    return g;
  };
  for (let ty = y0; ty <= y1; ty++) {
    const cy = Math.floor(ty / size), ly = ty - cy * size;
    let open = -1;
    let cx = NaN, g: { w: number; h: number; layers: any[] } | null = null;
    for (let tx = x0; tx <= x1 + 1; tx++) {
      let reflects = false;
      if (tx <= x1) {
        const ncx = Math.floor(tx / size);
        if (ncx !== cx) {
          cx = ncx;
          g = groundOf(cx, cy);
        }
        const lx = tx - cx * size;
        if (g && lx < g.w && ly < g.h) {
          const i = ly * g.w + lx;
          for (const layer of g.layers) {
            const gid = layer.data[i] & GID_MASK;
            if (!gid) continue;
            reflects = gids.has(gid);
            break;
          }
        }
      }
      if (reflects && open < 0) open = tx;
      else if (!reflects && open >= 0) {
        runs.push([ty, open, tx - 1]);
        open = -1;
      }
    }
  }
  return runs;
}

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
    const tx = (k % 65536) - 32768, ty = Math.floor(k / 65536) - 32768;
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

/** Where a gid's tile is in its tileset's picture, for the current map's tilesets (null: its picture is not there yet). */
type TileArt = { img: CanvasImageSource; sx: number; sy: number; w: number; h: number };
let artFor: { tilesets: any; art: Map<number, TileArt> } = { tilesets: null, art: new Map() };
function tileArt(gid: number): TileArt | null {
  const map = window.mapData;
  const tilesets: any[] = map?.tilesets ?? [];
  if (artFor.tilesets !== map?.tilesets) artFor = { tilesets: map?.tilesets, art: new Map() };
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
  const art = { img, sx, sy, w, h };
  artFor.art.set(gid, art);
  return art;
}

/** One who is mirrored: their sprite (layered, or one picture), where it is centred, its scale, and the line of its feet. */
export interface Mirrored { anim: any; image?: HTMLImageElement | null; x: number; y: number; scale: number; feet: number }

/** How strong the reflection is, its tint, and its ripple (px each way, waves per px, how fast). */
const ALPHA = 0.42;
const TINT = "rgba(120, 170, 215, 0.35)";
const RIPPLE_PX = 1, RIPPLE_FREQ = 0.35, RIPPLE_SPEED = 3;
/** How often the cells are found again while the map editor is open (its paint changes them); else only when the view
 *  moves on a tile, chunks load or the list changes. */
const CELLS_EVERY_MS = 1000;
/** The margin (tiles) round the view the cells are found for, and the grid its edges keep to. */
const SCAN_MARGIN = 8, SCAN_GRID = 16;

/** The reflections are drawn here side by side, then rippled into `rippled`, cut to the water, and shown. */
let scratch: HTMLCanvasElement | null = null;
let rippled: HTMLCanvasElement | null = null;
/** The standing tiles whose reflection falls on the cells, by the foot they are mirrored about (world px): each one's
 *  gid and the cell it is in. */
type StandingGroup = { foot: number; tiles: Array<[number, number, number]> };
let cells: { key: string; at: number; path: Path2D | null; set: Set<number>; mask: HTMLCanvasElement | null; mx: number; my: number; mpx: number; mpy: number; standing: StandingGroup[] } =
  { key: "", at: 0, path: null, set: new Set(), mask: null, mx: 0, my: 0, mpx: 1, mpy: 1, standing: [] };

/**
 * The standing tiles of the cells from `x0,y0` to `x1,y1` whose reflection, mirrored about their foot (standingFeet),
 * falls on a reflective cell of `set`, grouped by that foot (tile rows).
 */
export function standingReflected(tiles: Map<number, number[]>, set: Set<number>): Array<{ foot: number; tiles: Array<[number, number, number]> }> {
  const feet = standingFeet(tiles.keys());
  const groups = new Map<number, Array<[number, number, number]>>();
  for (const [k, gids] of tiles) {
    const foot = feet.get(k);
    if (foot === undefined) continue;
    const tx = (k % 65536) - 32768, ty = Math.floor(k / 65536) - 32768;
    // (the row it is mirrored onto, and the one under it for a tile taller than its cell)
    const row = 2 * foot - ty - 1;
    if (!set.has(cellKey(tx, row)) && !set.has(cellKey(tx, row + 1))) continue;
    let list = groups.get(foot);
    if (!list) groups.set(foot, list = []);
    for (const gid of gids) list.push([gid, tx, ty]);
  }
  return [...groups].map(([foot, list]) => ({ foot, tiles: list }));
}
/** A cell as one number, for the set of reflective cells. */
const cellKey = (tx: number, ty: number): number => (ty + 32768) * 65536 + (tx + 32768);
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

/**
 * Where a character's reflection is mirrored from. The line of its feet when the water lies below them (the usual case,
 * and when they wade in it). The top of its head (`top`, its first seen px) when the water lies only above them, as on a
 * south shore: the reflection rises from the head into the water behind them. Mirrored about the water's edge instead,
 * it would float twice the head's distance from that edge away, and the edge is often a tile line above the head (a
 * shore tile that is not marked to reflect).
 */
export function mirrorLine(feet: number, top: number, x: number, reflects: (x: number, y: number) => boolean): number {
  if (reflects(x, feet + 4)) return feet;
  // (water anywhere from the feet up to just over the head: one standing on the shore, the water behind them)
  for (let y = Math.floor(feet) - 1; y >= top - 12; y--) if (reflects(x, y)) return Math.min(top, feet);
  return feet;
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
 * The water of the cells from `x0,y0` to `x1,y1` as a canvas, one px for each MASK_PX x MASK_PX world px, its alpha how
 * much of that is water, softened a little more so no edge is a straight line. Null when it cannot be worked out (the
 * cells' rects are used then).
 */
let maskBuf: { alpha: Uint8Array; img: ImageData } | null = null;
function waterMaskCanvas(map: any, gids: Set<number>, set: Set<number>, x0: number, y0: number, x1: number, y1: number, tw: number, th: number): HTMLCanvasElement | null {
  const mpx = tw % MASK_PX === 0 ? MASK_PX : 1, mpy = th % MASK_PX === 0 ? MASK_PX : 1;
  const cols = tw / mpx, rows = th / mpy;
  const W = (x1 - x0 + 1) * cols, H = (y1 - y0 + 1) * rows;
  if (W <= 0 || H <= 0 || W * H > 4_000_000) return null;
  if (water.map !== map || water.rev !== reflectRev) water = { map, rev: reflectRev, open: new Set(), palette: null, masks: new Map() };
  // the gid on top of each reflective cell, and those in open water
  const gidAt = new Map<number, number>();
  const size = Number(map.chunkSize) || 0;
  const cuts: LayerCut[] = map.layerCuts || [];
  const topGid = (tx: number, ty: number): number => {
    const cx = Math.floor(tx / size), cy = Math.floor(ty / size);
    const chunk: any = map.loadedChunks?.get(`${cx}-${cy}`);
    if (!chunk?.layers) return 0;
    const w = Number(chunk.width) || size;
    const i = (ty - cy * size) * w + (tx - cx * size);
    let best = 0, bestZ = -Infinity;
    for (const l of chunk.layers) {
      const z = Number(l?.zIndex) || 0;
      if (!l?.data || hiddenLayer(l.name) || !groundLayer(z, cuts) || z <= bestZ) continue;
      const gid = l.data[i] & GID_MASK;
      if (gid) {
        best = gid;
        bestZ = z;
      }
    }
    return best;
  };
  const seen = new Map<number, number>();
  let grew = false;
  for (const k of set) {
    const tx = (k % 65536) - 32768, ty = Math.floor(k / 65536) - 32768;
    const gid = topGid(tx, ty);
    if (!gids.has(gid)) continue;
    gidAt.set(k, gid);
    seen.set(gid, (seen.get(gid) ?? 0) + 1);
    let open = true;
    for (let dy = -1; dy <= 1 && open; dy++) for (let dx = -1; dx <= 1; dx++) if (!set.has(cellKey(tx + dx, ty + dy))) { open = false; break; }
    if (open && !water.open.has(gid)) {
      water.open.add(gid);
      grew = true;
    }
  }
  if (grew || !water.palette) {
    water.palette = waterPalette(water.open, seen);
    water.masks.clear();
  }
  const palette = water.palette;
  if (!palette) return null;
  if (!maskBuf || maskBuf.alpha.length !== W * H) maskBuf = { alpha: new Uint8Array(W * H), img: new ImageData(W, H) };
  else {
    maskBuf.alpha.fill(0);
    maskBuf.img.data.fill(0);
  }
  const alpha = maskBuf.alpha;
  for (const [k, gid] of gidAt) {
    const tx = (k % 65536) - 32768 - x0, ty = Math.floor(k / 65536) - 32768 - y0;
    if (tx < 0 || ty < 0 || tx > x1 - x0 || ty > y1 - y0) continue;
    let tile = water.masks.get(gid);
    if (tile === undefined) {
      tile = waterMask(gid, palette, cols, rows, mpx, mpy);
      water.masks.set(gid, tile);
    }
    for (let r = 0; r < rows; r++) {
      const at = (ty * rows + r) * W + tx * cols;
      for (let c = 0; c < cols; c++) alpha[at + c] = tile ? tile[r * cols + c] : 255;
    }
  }
  // softened once more (each px the mean of it and its eight neighbours), only round the water: the rest stays clear
  const img = maskBuf.img;
  const d = img.data;
  for (const k of gidAt.keys()) {
    const tx = (k % 65536) - 32768 - x0, ty = Math.floor(k / 65536) - 32768 - y0;
    const ax = Math.max(0, tx * cols - 1), bx = Math.min(W - 1, (tx + 1) * cols);
    const ay = Math.max(0, ty * rows - 1), by = Math.min(H - 1, (ty + 1) * rows);
    for (let y = ay; y <= by; y++) {
      for (let x = ax; x <= bx; x++) {
        const o = (y * W + x) * 4 + 3;
        if (d[o]) continue;
        let sum = 0;
        for (let yy = Math.max(0, y - 1); yy <= Math.min(H - 1, y + 1); yy++) {
          for (let xx = Math.max(0, x - 1); xx <= Math.min(W - 1, x + 1); xx++) sum += alpha[yy * W + xx];
        }
        d[o] = Math.round(sum / 9);
      }
    }
  }
  const canvas = cells.mask && cells.mask.width === W && cells.mask.height === H ? cells.mask : document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  canvas.getContext("2d")?.putImageData(img, 0, 0);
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
  const key = `${map.name}|${x0},${y0},${x1},${y1}|${reflectRev}|${map.loadedChunks?.size ?? 0}`;
  if (key !== cells.key || ((window as any).tileEditor?.isActive && now - cells.at > CELLS_EVERY_MS)) {
    const runs = reflectRuns(map, gids, x0, y0, x1, y1);
    let path: Path2D | null = null;
    const set = new Set<number>();
    if (runs.length) {
      path = new Path2D();
      for (const [ty, from, to] of runs) {
        path.rect(from * tw, ty * th, (to - from + 1) * tw, th);
        for (let tx = from; tx <= to; tx++) set.add(cellKey(tx, ty));
      }
    }
    const editor = (window as any).tileEditor;
    const visible = editor?.isActive && typeof editor.isLayerVisible === "function" ? (name: string) => editor.isLayerVisible(name) : null;
    const standing = path ? standingReflected(standingTiles(map, x0, y0, x1, y1, visible), set).map((g) => ({ foot: g.foot * th, tiles: g.tiles })) : [];
    cells = { key, at: now, path, set, mask: path ? waterMaskCanvas(map, gids, set, x0, y0, x1, y1, tw, th) : null, mx: x0 * tw, my: y0 * th, mpx: 1, mpy: 1, standing };
    cells.mpx = tw % MASK_PX === 0 ? MASK_PX : 1;
    cells.mpy = th % MASK_PX === 0 ? MASK_PX : 1;
  }
  if (!cells.path) return;
  const reflects = (x: number, y: number) => cells.set.has(cellKey(Math.floor(x / tw), Math.floor(y / th)));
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
      for (let tx = Math.floor(x0 / tw); tx <= Math.floor(x1 / tw); tx++) if (cells.set.has(cellKey(tx, ty))) return true;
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
  const shown: Array<{ paint: (r: CanvasRenderingContext2D) => void; dx0: number; dy0: number; w: number; h: number; slot: number }> = [];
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
    const line = mirrorLine(who.feet, head, who.x, wet);
    // (mirrored up into the water above them: the side facing it, so the face of one looking into it)
    if (line !== who.feet) {
      const turned = turnedLayers(who);
      const back = turned ? frames(who, turned) : null;
      if (back?.parts.length) ({ parts, top: spriteTop, bottom: spriteBottom } = back);
    }
    let left = Infinity, right = -Infinity;
    for (const [, x, , w] of parts) {
      left = Math.min(left, x);
      right = Math.max(right, x + w);
    }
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
        for (const [img, x, y, pw, ph] of drawn) r.drawImage(img, x, y, pw, ph);
      },
      dx0, dy0, w, h, slot: width,
    });
    width += w;
    height = Math.max(height, h);
  }
  if (!shown.length) return;

  if (!scratch) scratch = document.createElement("canvas");
  if (!rippled) rippled = document.createElement("canvas");
  // (never small: a small canvas is kept off the graphics card, and copying from it then costs far more)
  for (const c of [scratch, rippled]) {
    if (c.width < width || c.height < height) {
      c.width = Math.max(c.width, width, 1024);
      c.height = Math.max(c.height, height, 512);
    }
  }
  const r = scratch.getContext("2d"), q = rippled.getContext("2d");
  if (!r || !q) return;
  r.setTransform(1, 0, 0, 1, 0, 0);
  r.clearRect(0, 0, width, height);
  r.imageSmoothingEnabled = false;
  for (const s of shown) {
    r.setTransform(m.a, 0, 0, m.d, m.e - s.dx0 + s.slot, m.f - s.dy0);
    // (only into its own slot: a tile's edge may lie past the slot's rect)
    r.save();
    r.beginPath();
    r.rect((s.dx0 - m.e) / m.a, (s.dy0 - m.f) / m.d, s.w / m.a, s.h / m.d);
    r.clip();
    s.paint(r);
    r.restore();
  }
  r.setTransform(1, 0, 0, 1, 0, 0);
  r.globalCompositeOperation = "source-atop";
  r.fillStyle = TINT;
  r.fillRect(0, 0, width, height);
  r.globalCompositeOperation = "source-over";

  // rippled row by row, then cut to the reflective cells once for them all (a clip on the screen's canvas, or one
  // per row, costs several times the whole of the rest)
  q.setTransform(1, 0, 0, 1, 0, 0);
  q.clearRect(0, 0, width, height);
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
    } else {
      q.setTransform(m.a, 0, 0, m.d, m.e - s.dx0 + s.slot, m.f - s.dy0);
      q.fill(cells.path);
    }
    q.restore();
  }

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = ALPHA;
  for (const s of shown) ctx.drawImage(rippled, s.slot, 0, s.w, s.h, s.dx0, s.dy0, s.w, s.h);
  ctx.restore();
}
