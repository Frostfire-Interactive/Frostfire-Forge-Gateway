// Where settled snow may lie on the current map, one texel per cell (snowcover.ts snowCells): on the tiles the Snow tab
// marks, out of snow zones. The tile shader reads it smoothed (SNOW_GLSL), so snow thins out toward the cells it may not
// lie on instead of stopping at the tiles' edges. For either map renderer (glmap, glmap-mobile), per WebGL context:
// made when the map, its snow zones or the marked tiles change, and filled in a chunk at a time as chunks load. With it
// the colours of the snowy ground and of the bare ground beside it (snowcover.ts snowLookTable), from the chunks loaded,
// and what the shader needs to know of each cell and the cells round it (snowcover.ts snowCellData), worked out here
// once when the cells change instead of for every px drawn: a phone's graphics card would feel that.
// None of it is made while there is no snow (snowcover.ts snowAbout). When it starts to snow it is made a chunk at a time,
// ahead of the first snow that lies.

import { GID_MASK, SNOW_LOOK_HEIGHT, SNOW_LOOK_WIDTH, SNOW_NOISE_SIZE, getTileSnow, groundSnowNow, snowAbout, snowBareShares, snowBareSides, snowCellData, snowCells, snowGids, snowGroundColors, snowLookTable, SNOW_SIDES_ALL, snowNoise, tileSnowRevision } from "../snowcover.js";
import { tilesetKey } from "../tilesetkey.js";
import { chunkVersion } from "./resources.js";
import { opaqueColors, opaqueGrid } from "../tilepixels.js";

/** The texture units the mask, the patches' noise, the tile each cell's snow lies on, the colours' look, the cells'
 *  data and the marked tiles' ground colours are read from (the tile program uses 0 to 3). */
const SNOW_UNIT = 4, NOISE_UNIT = 5, TOP_UNIT = 6, LOOK_UNIT = 7, CELL_UNIT = 8, GROUND_UNIT = 9;
/** All of them: a renderer that binds textures for its own work keeps off these (glmap-mobile resources.ts UPLOAD_UNIT). */
export const SNOW_TEXTURE_UNITS = [SNOW_UNIT, NOISE_UNIT, TOP_UNIT, LOOK_UNIT, CELL_UNIT, GROUND_UNIT];
/** While a tile's picture is not there to read yet, the colours' look is worked out again this often. */
const LOOK_RETRY_MS = 500;
/** The noise's size in texels: made once, kept for the page's life. */
const NOISE_SIZE = SNOW_NOISE_SIZE;
let noiseData: Uint8Array | null = null;
const noises = new WeakMap<WebGL2RenderingContext, WebGLTexture>();

/** The contexts whose loss is watched for: a lost context loses its textures, so they are made again after it. Not
 *  asked of the context each frame (gl.isTexture): that waits on the graphics card, several times a frame. */
const watched = new WeakSet<WebGL2RenderingContext>();
function watchLoss(gl: WebGL2RenderingContext): void {
  if (watched.has(gl)) return;
  watched.add(gl);
  gl.canvas.addEventListener("webglcontextlost", () => {
    noises.delete(gl);
    masks.delete(gl);
  });
}

/** The patches' noise as a texture of this context, smoothed when read and repeating. */
function noiseTexture(gl: WebGL2RenderingContext): WebGLTexture {
  let tex = noises.get(gl);
  if (tex) return tex;
  noiseData ??= snowNoise();
  tex = gl.createTexture()!;
  gl.activeTexture(gl.TEXTURE0 + NOISE_UNIT);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, NOISE_SIZE, NOISE_SIZE, 0, gl.RED, gl.UNSIGNED_BYTE, noiseData);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.activeTexture(gl.TEXTURE0);
  noises.set(gl, tex);
  return tex;
}

interface Mask {
  map: any; zones: any; rev: number; tex: WebGLTexture | null; gids: Set<number>;
  /** The chunks it was made for were too many to make it (no snow drawn), and the cells they spanned (boxKey): it is made
   *  again once those change, so snow comes back when the chunks left behind unload. */
  tooBig: boolean; span: string;
  /** Per cell: the marked tile the snow lies on (its raw value, flips kept; 0: no snow in the cell), the tile not marked
   *  laid over it (its raw value; 0: none), under whose art the shader clears the snow. */
  top: WebGLTexture | null;
  /** Per cell, four bytes: snowcover.ts snowCellData. */
  cell: WebGLTexture | null;
  minX: number; minY: number; width: number; height: number; rect: [number, number, number, number];
  /** The chunks filled in, each with its version then (resources.ts chunkVersion): one the map editor has changed
   *  since is filled in again. */
  done: WeakMap<object, number>;
  /** How much each colour looks like the snowy ground (snowcover.ts snowLookTable), once worked out (`looked`); each
   *  chunk's marked tiles and bare ground (gid -> cells) it is worked out from; whether it is to be again, and when it
   *  last was. */
  look: WebGLTexture | null; looked: boolean;
  /** The colours each marked tile's ground is drawn in (snowcover.ts snowGroundColors), worked out with the look. */
  ground: WebGLTexture | null;
  uses: WeakMap<object, ChunkSnow>;
  lookStale: boolean; lookAt: number;
  /** Which sides of each marked tile are bare ground, and how much of it is (snowcover.ts snowBareSides,
   *  snowBareShares, by gid), as last worked out. */
  sides: Uint32Array; shares: Uint8Array;
  /** Every cell as filled in (`width` x `height`, row by row): whether snow lies in it (0: none), its marked tile (raw),
   *  the tile not marked laid over it (raw; 0: none), for snowCellData and to make the mask again larger. */
  cells: Uint8Array; tops: Uint32Array; covers: Uint32Array;
  /** Every cell's data as on the graphics card (snowcover.ts snowCellData, four bytes a cell), to change a byte of it. */
  data: Uint8Array;
  /** When a chunk was last filled in ahead of the snow (AHEAD_MS). */
  aheadAt: number;
  /** The rows whose cells' data is to be worked out again (non-zero), a few a frame (REDO_MS). */
  redo: Uint8Array;
}
/** What one chunk filled in: its marked tiles and bare ground (gid -> cells), and, where it lies in the mask (`x`, `y`,
 *  `w` x `h` cells), its cells (255 where snow may lie) and the raw marked tile in each, to fill its part of the mask
 *  in again when the bare sides change. */
interface ChunkSnow {
  marked: Map<number, number>; bare: Map<number, number>;
  x: number; y: number; w: number; h: number; cells: Uint8Array; tops: Uint32Array;
}
const masks = new WeakMap<WebGL2RenderingContext, Mask>();
/** The most time a frame spends working out cells' data again after a marked tile's bare sides changed: when they
 *  change for a tile all over the ground, that is every cell, too long for one frame. */
const REDO_MS = 2;

/** A chunk's key ("x-y", either may be negative) as its chunk x and y. */
function chunkAt(key: unknown): [number, number] | null {
  const m = /^(-?\d+)-(-?\d+)$/.exec(String(key));
  return m ? [Number(m[1]), Number(m[2])] : null;
}

/** How many chunks each way from the camera's the mask covers at most: more than a screen at any zoom shows, so every
 *  chunk drawn has its snow. */
const NEAR_CHUNKS = 6;

/** The chunk the camera (window.cameraX, cameraY: the middle of the view, world px) is over, null when not known. */
function cameraChunk(map: any, size: number): [number, number] | null {
  const x = Number((window as any).cameraX), y = Number((window as any).cameraY);
  const tw = Number(map?.tilewidth) || 16, th = Number(map?.tileheight) || 16;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !size) return null;
  return [Math.floor(x / (tw * size)), Math.floor(y / (th * size))];
}

/** The cells (tiles) the mask must cover: the chunks loaded (only those are drawn) round the camera, NEAR_CHUNKS each way
 *  at most. Not the whole map: a large world's would not fit in memory (10240 tiles a side is 0.8 GB for uSnowTop
 *  alone). Not every chunk loaded either: after a teleport the chunks left behind stay loaded a while, and the mask
 *  spanning both places would be too large to make, so no snow would be drawn at all. No chunk loaded near the camera
 *  (or no camera): every chunk loaded. A map loaded without chunks: its own bounds. */
function extent(map: any): { minX: number; minY: number; maxX: number; maxY: number } {
  const size = Number(map?.chunkSize) || 0;
  const chunks: Array<[number, number, any]> = [];
  for (const [key, chunk] of (size && map?.loadedChunks ? map.loadedChunks : new Map()) as Map<string, any>) {
    const at = chunkAt(key);
    if (at) chunks.push([at[0], at[1], chunk]);
  }
  const cam = cameraChunk(map, size);
  const near = cam ? chunks.filter(([cx, cy]) => Math.abs(cx - cam[0]) <= NEAR_CHUNKS && Math.abs(cy - cam[1]) <= NEAR_CHUNKS) : [];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [cx, cy, chunk] of near.length ? near : chunks) {
    const x = cx * size, y = cy * size;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x + (Number(chunk?.width) || size));
    maxY = Math.max(maxY, y + (Number(chunk?.height) || size));
  }
  if (minX === Infinity) {
    minX = Number(map?.minTileX) || 0;
    minY = Number(map?.minTileY) || 0;
    maxX = Math.max(minX, Number(map?.width) || 0);
    maxY = Math.max(minY, Number(map?.height) || 0);
  }
  return { minX, minY, maxX, maxY };
}

/** The cells extent gives, as one string to tell when they change. */
function boxKey(box: { minX: number; minY: number; maxX: number; maxY: number }): string {
  return `${box.minX},${box.minY},${box.maxX},${box.maxY}`;
}

/** Chunks of room left round the chunks loaded each way, so walking on does not make the mask again at every chunk. */
const MARGIN_CHUNKS = 2;
/** The most cells the mask may have (18 bytes each on the graphics card and 13 here, 124 MB in all at this): past it no
 *  snow is drawn. */
const MAX_CELLS = 2048 * 2048;

/** Cells rounded up to a multiple of 8, so the mask's first mipmaps line up with the cells they average (SNOW_GLSL
 *  snowColoursDecide reads its level 1). */
function padCells(n: number): number {
  return n > 0 ? Math.ceil(n / 8) * 8 : 0;
}

/** A texture of this context on `unit`, read texel by texel (no smoothing) and clamped at its edges. */
function exactTexture(gl: WebGL2RenderingContext, unit: number): WebGLTexture | null {
  const tex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}

function build(gl: WebGL2RenderingContext, map: any, zones: any, rev: number): Mask {
  const tw = Number(map?.tilewidth) || 16, th = Number(map?.tileheight) || 16;
  const box = extent(map);
  // (chunk sized, so its corner stays on a multiple of 8 cells: the mipmaps' texels sit on the cells they average)
  const margin = (Number(map?.chunkSize) || 0) * MARGIN_CHUNKS;
  const minX = box.minX - margin, minY = box.minY - margin;
  // (a multiple of 8 cells each way, so each of its first mipmaps is exactly half the last: rounded down from an odd
  // size, a level's texels drift off the cells they average, across a large map by tiles)
  const width = padCells(box.maxX + margin - minX), height = padCells(box.maxY + margin - minY);
  const gids = snowGids(map?.tilesets, getTileSnow(), tilesetKey);
  let tex: WebGLTexture | null = null, top: WebGLTexture | null = null, look: WebGLTexture | null = null, cell: WebGLTexture | null = null;
  let ground: WebGLTexture | null = null;
  const most = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 4096;
  const fits = width <= most && height <= most && width * height <= MAX_CELLS;
  if (!fits && width > 0 && height > 0 && gids.size) {
    console.warn(`[Snow] The chunks loaded span ${width} x ${height} tiles, too many for the snow mask: no settled snow is drawn.`);
  }
  const on = fits && width > 0 && height > 0 && gids.size > 0;
  if (on) {
    tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + SNOW_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, width, height, 0, gl.RED, gl.UNSIGNED_BYTE, null);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    // (its mipmaps: the shader reads it averaged over a few cells too, SNOW_GLSL snowColoursDecide)
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    top = exactTexture(gl, TOP_UNIT);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32UI, width, height, 0, gl.RG_INTEGER, gl.UNSIGNED_INT, null);
    look = exactTexture(gl, LOOK_UNIT);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, SNOW_LOOK_WIDTH, SNOW_LOOK_HEIGHT, 0, gl.RED, gl.UNSIGNED_BYTE, null);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    cell = exactTexture(gl, CELL_UNIT);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8UI, width, height, 0, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, null);
    // (none until the look is worked out: fillLook makes it the size the marked tiles need)
    ground = exactTexture(gl, GROUND_UNIT);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32UI, 1, 1, 0, gl.RGBA_INTEGER, gl.UNSIGNED_INT, new Uint32Array(4));
    gl.activeTexture(gl.TEXTURE0);
  }
  const cells = on ? width * height : 0;
  return {
    map, zones, rev, tex, top, cell, gids, minX, minY, width, height,
    tooBig: !fits && width > 0 && height > 0 && gids.size > 0, span: boxKey(box),
    rect: [minX * tw, minY * th, Math.max(1, width * tw), Math.max(1, height * th)],
    done: new WeakMap(),
    look, looked: false, ground, uses: new WeakMap(), lookStale: false, lookAt: -Infinity, aheadAt: -Infinity,
    sides: new Uint32Array(0), shares: new Uint8Array(0),
    cells: new Uint8Array(cells), tops: new Uint32Array(cells), covers: new Uint32Array(cells),
    data: new Uint8Array(cells * 4),
    redo: new Uint8Array(on ? height : 0),
  };
}

/** The mask `to`, made larger than `from` on the same map as the player walks on, given all `from` had: the chunks
 *  filled in (only the chunks loaded now; one loaded again later is filled in again), its cells, their data and the
 *  colours' look, so only the chunks new to it are filled in. Filling every chunk in again each time was the game's
 *  longest pause while walking. */
function carry(gl: WebGL2RenderingContext, from: Mask, to: Mask, map: any): void {
  to.sides = from.sides;
  to.shares = from.shares;
  if (!from.tex || !to.tex || !to.top || !to.cell) return;
  if (to.look) gl.deleteTexture(to.look);
  to.look = from.look;
  from.look = null;
  if (to.ground) gl.deleteTexture(to.ground);
  to.ground = from.ground;
  from.ground = null;
  to.looked = from.looked;
  to.lookStale = from.lookStale;
  to.lookAt = from.lookAt;
  // (where from's cells lie in to)
  const ox = from.minX - to.minX, oy = from.minY - to.minY;
  const x0 = Math.max(0, -ox), x1 = Math.min(from.width, to.width - ox);
  if (x1 > x0) {
    for (let y = Math.max(0, -oy); y < Math.min(from.height, to.height - oy); y++) {
      const s = y * from.width, d = (y + oy) * to.width + ox;
      to.cells.set(from.cells.subarray(s + x0, s + x1), d + x0);
      to.tops.set(from.tops.subarray(s + x0, s + x1), d + x0);
      to.covers.set(from.covers.subarray(s + x0, s + x1), d + x0);
      to.data.set(from.data.subarray((s + x0) * 4, (s + x1) * 4), (d + x0) * 4);
    }
  }
  for (let y = 0; y < from.redo.length; y++) if (from.redo[y] && y + oy >= 0 && y + oy < to.height) to.redo[y + oy] = 1;
  for (const chunk of (map.loadedChunks as Map<string, any>).values()) {
    const version = chunk && typeof chunk === "object" ? chunkVersion(chunk) : 0;
    const rec = chunk && typeof chunk === "object" && from.done.get(chunk) === version ? from.uses.get(chunk) : undefined;
    if (!rec?.w || !rec.h) continue;
    // (only a chunk filled in whole and lying whole in to: one cut off at from's edge, or past to's, is filled in again,
    // as to has it)
    const x = rec.x + ox, y = rec.y + oy;
    if (rec.w !== (Number(chunk.width) || 0) || rec.h !== (Number(chunk.height) || 0)) continue;
    if (x < 0 || y < 0 || x + rec.w > to.width || y + rec.h > to.height) continue;
    to.done.set(chunk, version);
    to.uses.set(chunk, { ...rec, x, y });
  }
  // (on the graphics card: the mask, each cell's tiles and its data, from the cells)
  const n = to.width * to.height;
  const mask = new Uint8Array(n), top = new Uint32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const gid = to.tops[i] & GID_MASK;
    mask[i] = to.cells[i] && gid < to.sides.length && to.sides[gid] & SNOW_SIDES_ALL ? 224 : to.cells[i];
    top[i * 2] = to.tops[i];
    top[i * 2 + 1] = to.covers[i];
  }
  gl.activeTexture(gl.TEXTURE0 + SNOW_UNIT);
  gl.bindTexture(gl.TEXTURE_2D, to.tex);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, to.width, to.height, gl.RED, gl.UNSIGNED_BYTE, mask);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.activeTexture(gl.TEXTURE0 + TOP_UNIT);
  gl.bindTexture(gl.TEXTURE_2D, to.top);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, to.width, to.height, gl.RG_INTEGER, gl.UNSIGNED_INT, top);
  gl.activeTexture(gl.TEXTURE0 + CELL_UNIT);
  gl.bindTexture(gl.TEXTURE_2D, to.cell);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, to.width, to.height, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, to.data);
  gl.activeTexture(gl.TEXTURE0);
  // (the cells along from's edge: what lay past it, where nothing stopped the snow, is now cells of to)
  const ex0 = ox, ey0 = oy, ex1 = ox + from.width, ey1 = oy + from.height;
  fillCellData(gl, to, ex0 - 1, ey0 - 1, ex1 + 1, ey0 + 1);
  fillCellData(gl, to, ex0 - 1, ey1 - 1, ex1 + 1, ey1 + 1);
  fillCellData(gl, to, ex0 - 1, ey0 - 1, ex0 + 1, ey1 + 1);
  fillCellData(gl, to, ex1 - 1, ey0 - 1, ex1 + 1, ey1 + 1);
}

/** Works out the cells' data (snowcover.ts snowCellData) for the cells `x0`..`x1`, `y0`..`y1` (ends excluded; clipped
 *  to the mask) and puts it on the graphics card. */
function fillCellData(gl: WebGL2RenderingContext, m: Mask, x0: number, y0: number, x1: number, y1: number): void {
  if (!m.cell) return;
  x0 = Math.max(0, x0);
  y0 = Math.max(0, y0);
  x1 = Math.min(m.width, x1);
  y1 = Math.min(m.height, y1);
  if (x1 <= x0 || y1 <= y0) return;
  const out = new Uint8Array((x1 - x0) * (y1 - y0) * 4);
  snowCellData(out, m.width, m.height, m.cells, m.tops, m.covers, m.sides, m.shares, x0, y0, x1, y1);
  const rw = (x1 - x0) * 4;
  for (let y = y0; y < y1; y++) m.data.set(out.subarray((y - y0) * rw, (y - y0 + 1) * rw), (y * m.width + x0) * 4);
  gl.activeTexture(gl.TEXTURE0 + CELL_UNIT);
  gl.bindTexture(gl.TEXTURE_2D, m.cell);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, x0, y0, x1 - x0, y1 - y0, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, out);
  gl.activeTexture(gl.TEXTURE0);
}

/** Brings the cells' data up to date where a marked tile's bare sides or share changed from `sides` and `shares`. A
 *  share is of its own cell alone: its byte is changed where it is. Bare sides are of the cells round too: the rows with
 *  such a tile and the rows next to them are worked out again, over the next frames (redoCells). */
function fillChangedCells(gl: WebGL2RenderingContext, m: Mask, sides: Uint32Array, shares: Uint8Array): void {
  if (!m.cell) return;
  const n = Math.max(sides.length, m.sides.length, shares.length, m.shares.length);
  // (by gid: 2 its sides changed, 1 only its share)
  const what = new Uint8Array(n);
  let any = false;
  for (let g = 0; g < n; g++) {
    if ((sides[g] ?? 0) !== (m.sides[g] ?? 0)) what[g] = 2;
    else if ((shares[g] ?? 0) !== (m.shares[g] ?? 0)) what[g] = 1;
    any ||= what[g] !== 0;
  }
  if (!any) return;
  const w = m.width, h = m.height;
  // (by row: 2 to be worked out again, 1 only put on the graphics card again)
  const rows = new Uint8Array(h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const gid = m.tops[i] & GID_MASK;
      const c = gid < n ? what[gid] : 0;
      if (c === 1) {
        m.data[i * 4 + 2] = gid > 0 && gid < m.shares.length ? m.shares[gid] : 0;
        rows[y] ||= 1;
      } else if (c === 2) {
        for (let r = Math.max(0, y - 1); r <= Math.min(h - 1, y + 1); r++) rows[r] = 2;
      }
    }
  }
  for (let y = 0; y < h; y++) {
    if (rows[y] === 2) m.redo[y] = 1;
    if (rows[y] !== 1) continue;
    let end = y + 1;
    while (end < h && rows[end] === 1) end++;
    gl.activeTexture(gl.TEXTURE0 + CELL_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, m.cell);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, w, end - y, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, m.data.subarray(y * w * 4, end * w * 4));
    gl.activeTexture(gl.TEXTURE0);
    y = end - 1;
  }
}

/** Works out the cells' data again in the rows waiting for it (Mask.redo), for `ms` at most, a band of rows at a time. */
function redoCells(gl: WebGL2RenderingContext, m: Mask, ms: number): void {
  const start = performance.now();
  for (let y = 0; y < m.redo.length; y++) {
    if (!m.redo[y]) continue;
    let end = y + 1;
    while (end < m.redo.length && m.redo[end] && end - y < REDO_BAND) end++;
    fillCellData(gl, m, 0, y, m.width, end);
    m.redo.fill(0, y, end);
    if (performance.now() - start >= ms) return;
    y = end - 1;
  }
}
/** Rows worked out again together (redoCells): few enough to stop soon after REDO_MS. */
const REDO_BAND = 16;

/** While it snows and none lies yet, a chunk is filled in this often: every chunk at once would hold up a frame, and the
 *  first snow takes far longer to settle than all of them take this way. */
const AHEAD_MS = 50;

/** Fills in the chunks loaded since the last frame, and those the map editor has changed since they were filled in. */
function fill(gl: WebGL2RenderingContext, m: Mask, map: any): void {
  if (!m.tex || !map?.loadedChunks) return;
  const now = performance.now();
  const size = Number(map.chunkSize) || 0;
  if (!size) return;
  const ahead = groundSnowNow() <= 0;
  if (ahead && now - m.aheadAt < AHEAD_MS) return;
  let bound = false, waiting = false;
  // (the cells whose data is to be worked out again: the chunks filled in and the cells round them, together once all
  // are in and the colours' look has been worked out from them)
  let dx0 = Infinity, dy0 = Infinity, dx1 = -Infinity, dy1 = -Infinity;
  for (const [key, chunk] of map.loadedChunks as Map<string, any>) {
    if (!chunk || typeof chunk !== "object") continue;
    const version = chunkVersion(chunk);
    if (m.done.get(chunk) === version) continue;
    if (ahead && m.aheadAt === now) {
      waiting = true;
      break;
    }
    m.aheadAt = now;
    m.done.set(chunk, version);
    const at = chunkAt(key);
    if (!at) continue;
    const [cx, cy] = at;
    const w = Number(chunk.width) || 0, h = Number(chunk.height) || 0;
    const ox = cx * size, oy = cy * size;
    const tops = new Uint32Array(w * h), covers = new Uint32Array(w * h), bares = new Uint32Array(w * h);
    const cells = snowCells(chunk, ox, oy, m.gids, map.layerCuts || [], m.zones, tops, covers, bares);
    // (the tiles snow lies on here, and the bare ground, for the colours' look)
    const marked = new Map<number, number>(), bare = new Map<number, number>();
    for (let i = 0; i < w * h; i++) {
      // (counted by gid: tops are raw, flips kept)
      const top = tops[i] & GID_MASK;
      if (top) marked.set(top, (marked.get(top) ?? 0) + 1);
      else if (bares[i]) bare.set(bares[i], (bare.get(bares[i]) ?? 0) + 1);
    }
    m.lookStale = true;
    // the part of the chunk inside the map
    const x0 = Math.max(0, m.minX - ox), y0 = Math.max(0, m.minY - oy);
    const x1 = Math.min(w, m.minX + m.width - ox), y1 = Math.min(h, m.minY + m.height - oy);
    if (x1 <= x0 || y1 <= y0) {
      m.uses.set(chunk, { marked, bare, x: 0, y: 0, w: 0, h: 0, cells: new Uint8Array(0), tops: new Uint32Array(0) });
      continue;
    }
    const pw = x1 - x0, ph = y1 - y0;
    const rx = ox + x0 - m.minX, ry = oy + y0 - m.minY;
    const part = new Uint8Array(pw * ph);
    // (each cell's tile and the one over it, side by side; and every cell, kept for the cells' data)
    const topPart = new Uint32Array(pw * ph * 2), topOnly = new Uint32Array(pw * ph);
    for (let y = 0; y < ph; y++) {
      for (let x = 0; x < pw; x++) {
        const i = (y0 + y) * w + x0 + x, o = y * pw + x, at = (ry + y) * m.width + rx + x;
        part[o] = cells[i];
        topPart[o * 2] = tops[i];
        topPart[o * 2 + 1] = covers[i];
        topOnly[o] = tops[i];
        m.cells[at] = cells[i];
        m.tops[at] = tops[i];
        m.covers[at] = covers[i];
      }
    }
    const rec: ChunkSnow = { marked, bare, x: rx, y: ry, w: pw, h: ph, cells: part, tops: topOnly };
    m.uses.set(chunk, rec);
    if (!bound) {
      gl.activeTexture(gl.TEXTURE0 + SNOW_UNIT);
      gl.bindTexture(gl.TEXTURE_2D, m.tex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      bound = true;
    }
    gl.texSubImage2D(gl.TEXTURE_2D, 0, rec.x, rec.y, pw, ph, gl.RED, gl.UNSIGNED_BYTE, maskPart(m, rec));
    if (m.top) {
      gl.activeTexture(gl.TEXTURE0 + TOP_UNIT);
      gl.bindTexture(gl.TEXTURE_2D, m.top);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, rec.x, rec.y, pw, ph, gl.RG_INTEGER, gl.UNSIGNED_INT, topPart);
    }
    // (its cells and the cells round it: the data of a cell is of the cells round it too)
    dx0 = Math.min(dx0, rec.x - 1);
    dy0 = Math.min(dy0, rec.y - 1);
    dx1 = Math.max(dx1, rec.x + pw + 1);
    dy1 = Math.max(dy1, rec.y + ph + 1);
    gl.activeTexture(gl.TEXTURE0 + SNOW_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, m.tex);
  }
  if (bound) {
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.activeTexture(gl.TEXTURE0);
  }
  const looking = !!m.look && !waiting && m.lookStale && now - m.lookAt >= LOOK_RETRY_MS;
  const first = !m.looked;
  if (looking) fillLook(gl, m, map);
  if (dx1 > dx0) fillCellData(gl, m, dx0, dy0, dx1, dy1);
  // (not in a frame that worked out the colours' look, that took long enough; but all at once the first time, as the
  // map loads: none of it is drawn right before)
  if (looking && first && !ahead) redoCells(gl, m, Infinity);
  else if (!looking) redoCells(gl, m, REDO_MS);
}

/** A chunk's part of the mask: 255 where snow may lie, 224 (still where it may, as the shader reads it, and close for
 *  its averages) where its marked tile has a side of bare ground (snowcover.ts snowBareSides), 0 elsewhere. */
function maskPart(m: Mask, rec: ChunkSnow): Uint8Array {
  const out = new Uint8Array(rec.cells.length);
  for (let i = 0; i < out.length; i++) {
    const gid = rec.tops[i] & GID_MASK;
    out[i] = rec.cells[i] && gid < m.sides.length && m.sides[gid] & SNOW_SIDES_ALL ? 224 : rec.cells[i];
  }
  return out;
}

/** Works out the colours' look again from the chunks loaded now (snowcover.ts snowLookTable), and with it how much of
 *  each marked tile is bare ground (snowBareShares) and which of its sides are (snowBareSides). When those change, the
 *  chunks' parts of the mask and the data of the cells they touch are worked out again. */
function fillLook(gl: WebGL2RenderingContext, m: Mask, map: any): void {
  const marked = new Map<number, number>(), bare = new Map<number, number>();
  for (const chunk of (map.loadedChunks as Map<string, any>).values()) {
    const uses = chunk && typeof chunk === "object" ? m.uses.get(chunk) : undefined;
    if (!uses) continue;
    for (const [gid, n] of uses.marked) marked.set(gid, (marked.get(gid) ?? 0) + n);
    for (const [gid, n] of uses.bare) bare.set(gid, (bare.get(gid) ?? 0) + n);
  }
  const { table, complete } = snowLookTable(marked, bare, opaqueColors);
  const shares = snowBareShares(table, marked.keys(), opaqueColors);
  const sides = snowBareSides(table, marked.keys(), opaqueGrid);
  const ground = snowGroundColors(table, marked.keys(), opaqueColors);
  if (m.ground) {
    const rows = ground.length / (SNOW_LOOK_WIDTH * 4);
    gl.activeTexture(gl.TEXTURE0 + GROUND_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, m.ground);
    if (rows > 0) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32UI, SNOW_LOOK_WIDTH, rows, 0, gl.RGBA_INTEGER, gl.UNSIGNED_INT, ground);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32UI, 1, 1, 0, gl.RGBA_INTEGER, gl.UNSIGNED_INT, new Uint32Array(4));
  }
  gl.activeTexture(gl.TEXTURE0 + LOOK_UNIT);
  gl.bindTexture(gl.TEXTURE_2D, m.look);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, SNOW_LOOK_WIDTH, SNOW_LOOK_HEIGHT, gl.RED, gl.UNSIGNED_BYTE, table);
  const sidesChanged = !sameBytes(sides, m.sides);
  const changed = sidesChanged || !sameBytes(shares, m.shares);
  if (changed) {
    const was = { sides: m.sides, shares: m.shares };
    m.sides = sides;
    m.shares = shares;
    if (m.tex && sidesChanged) {
      gl.activeTexture(gl.TEXTURE0 + SNOW_UNIT);
      gl.bindTexture(gl.TEXTURE_2D, m.tex);
      for (const chunk of (map.loadedChunks as Map<string, any>).values()) {
        const rec = chunk && typeof chunk === "object" ? m.uses.get(chunk) : undefined;
        if (rec?.w && rec.h) gl.texSubImage2D(gl.TEXTURE_2D, 0, rec.x, rec.y, rec.w, rec.h, gl.RED, gl.UNSIGNED_BYTE, maskPart(m, rec));
      }
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    fillChangedCells(gl, m, was.sides, was.shares);
  }
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  gl.activeTexture(gl.TEXTURE0);
  m.looked = true;
  // (a tile's picture not there to read yet: again in a while)
  m.lookStale = !complete;
  m.lookAt = performance.now();
}

function sameBytes(a: ArrayLike<number>, b: ArrayLike<number>): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function freeTextures(gl: WebGL2RenderingContext, m: Mask): void {
  for (const t of [m.tex, m.top, m.look, m.cell, m.ground]) if (t) gl.deleteTexture(t);
}

/** Sets the tile program's snow uniforms for the current map, with no snow drawn until a pass sets uSnow. While there
 *  is no snow nothing is worked out, and what was is let go. */
export function useSnow(gl: WebGL2RenderingContext, u: (name: string) => WebGLUniformLocation | null): void {
  gl.uniform1f(u("uSnow"), 0);
  gl.uniform1i(u("uSnowMask"), SNOW_UNIT);
  gl.uniform1i(u("uSnowNoise"), NOISE_UNIT);
  gl.uniform1i(u("uSnowTop"), TOP_UNIT);
  gl.uniform1i(u("uSnowLook"), LOOK_UNIT);
  gl.uniform1i(u("uSnowCell"), CELL_UNIT);
  gl.uniform1i(u("uSnowGround"), GROUND_UNIT);
  let m = masks.get(gl);
  if (!snowAbout()) {
    if (m) {
      freeTextures(gl, m);
      masks.delete(gl);
    }
    gl.uniform1i(u("uSnowLooks"), 0);
    gl.uniform1i(u("uSnowMasked"), 0);
    gl.uniform4f(u("uSnowRect"), 0, 0, 1, 1);
    return;
  }
  const map = window.mapData;
  const zones = map?.snowfields ?? null;
  const rev = tileSnowRevision();
  watchLoss(gl);
  // (a lost context loses the textures: watchLoss forgets the mask, made again here; a chunk loaded outside the mask, as
  // an infinite map grows, makes it again, larger)
  const box = extent(map);
  const outside = !!m && (box.minX < m.minX || box.minY < m.minY || box.maxX > m.minX + m.width || box.maxY > m.minY + m.height);
  // (too many chunks to make it last time: again once they change, not every frame while they stay the same)
  const retry = !!m && m.tooBig && boxKey(box) !== m.span;
  if (!m || m.map !== map || m.zones !== zones || m.rev !== rev || outside || retry) {
    const last = m;
    m = build(gl, map, zones, rev);
    // (made again larger on the same map, as the player walks on: what it had is kept)
    if (last && last.map === map && last.zones === zones && last.rev === rev) carry(gl, last, m, map);
    if (last) freeTextures(gl, last);
    masks.set(gl, m);
  }
  fill(gl, m, map);
  gl.uniform1i(u("uSnowLooks"), m.looked ? 1 : 0);
  gl.activeTexture(gl.TEXTURE0 + NOISE_UNIT);
  gl.bindTexture(gl.TEXTURE_2D, noiseTexture(gl));
  gl.activeTexture(gl.TEXTURE0);
  gl.uniform1i(u("uSnowMasked"), m.tex ? 1 : 0);
  gl.uniform4f(u("uSnowRect"), m.rect[0], m.rect[1], m.rect[2], m.rect[3]);
  if (m.tex) {
    gl.activeTexture(gl.TEXTURE0 + SNOW_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, m.tex);
    gl.activeTexture(gl.TEXTURE0 + TOP_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, m.top);
    gl.activeTexture(gl.TEXTURE0 + LOOK_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, m.look);
    gl.activeTexture(gl.TEXTURE0 + CELL_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, m.cell);
    gl.activeTexture(gl.TEXTURE0 + GROUND_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, m.ground);
    gl.activeTexture(gl.TEXTURE0);
  }
}
