import { getGL, getGeneration, type GLState } from "./context.js";
import { tileWavesRevision, waveBitsFor } from "../tilewaves.js";
import { SNOW_BIT, getTileSnow, snowGids, tileSnowRevision } from "../snowcover.js";
import { tilesetKey } from "../tilesetkey.js";

interface AnimatedEntry {
  gid: number;
  frames: Array<{ cellPlus: number; duration: number }>;
  totalDuration: number;
  shown: number;
}

/** The picture of a tileset, `cols` tiles of `width` by `height` across, and the gids of its tiles: `count` from `first` on. */
interface Sheet { source: CanvasImageSource; first: number; count: number; cols: number; width: number; height: number }

/** The tiles of a map on the graphics card. A tileset can have tens of thousands of which a map shows a few hundred, so each is
 *  sent when the first chunk that has it is. */
export interface MapResources {
  generation: number;
  tileWidth: number;
  tileHeight: number;
  atlas: WebGLTexture;
  atlasCols: number;
  atlasRows: number;
  atlasPages: number;
  /** How many of the atlas's cells are taken. */
  taken: number;
  sheets: Sheet[];
  /** The frames of the tiles that move, by gid. */
  moving: Map<number, Array<{ gid: number; duration: number }>>;
  /** 1 for each gid that was asked for already. */
  asked: Uint8Array;
  remap: WebGLTexture;
  remapWidth: number;
  remapSize: number;
  remapRows: number;
  animated: AnimatedEntry[];
  /** Atlas cell + 1 for each gid, 0 for one that is not on the card, without wave bits (the remap texture is this OR the wave bits). */
  cells: Uint32Array;
  /** Wave bits (tilewaves.ts) for each gid, already shifted into place. */
  waves: Uint32Array;
  /** What the remap texture holds now. */
  table: Uint32Array;
  /** The tilewaves.ts revision the wave bits were built from. */
  waveRev: number;
  /** The snowcover.ts revision the snow bits were built from. */
  snowRev: number;
  /** Any tile of the map waves: the shader skips the wave work when none does. */
  anyWave: boolean;
}

interface ChunkGPU {
  generation: number;
  texture: WebGLTexture;
  width: number;
  height: number;
  layerCount: number;
  version: number;
  /** Which layers have any tile: the others are not drawn. */
  filled: boolean[];
}

/** The atlas is made of pages this large, twice as many each time they are full. */
const PAGE_SIZE = 1024;

let mapSource: { mapData: any; sources: Array<CanvasImageSource | null> } | null = null;
let mapResources: MapResources | null = null;

const chunkGPU = new Map<object, ChunkGPU>();
const chunkVersions = new WeakMap<object, number>();

// Tiled animations are expressed in the tileset's local tile ids.
function currentFrame(entry: AnimatedEntry, now: number): number {
  const frames = entry.frames;
  if (entry.totalDuration <= 0) return frames[0].cellPlus;
  let t = now % entry.totalDuration;
  for (const frame of frames) {
    if (t < frame.duration) return frame.cellPlus;
    t -= frame.duration;
  }
  return frames[frames.length - 1].cellPlus;
}

function freeMapResources(s: GLState | null): void {
  if (mapResources && s && mapResources.generation === getGeneration()) {
    s.gl.deleteTexture(mapResources.atlas);
    s.gl.deleteTexture(mapResources.remap);
  }
  mapResources = null;
}

function makeAtlas(gl: WebGL2RenderingContext, width: number, height: number, pages: number): WebGLTexture {
  const atlas = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, atlas);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, width, height, pages);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return atlas;
}

function buildMapResources(s: GLState): MapResources | null {
  if (!mapSource) return null;
  const { mapData, sources: pictures } = mapSource;
  const gl = s.gl;
  const tw = mapData.tilewidth;
  const th = mapData.tileheight;

  const sheets: Sheet[] = [];
  const moving: MapResources["moving"] = new Map();
  for (let i = 0; i < mapData.tilesets.length; i++) {
    const ts = mapData.tilesets[i];
    const source = pictures[i];
    const cols = Math.floor(ts.imagewidth / ts.tilewidth);
    if (!source || !(cols > 0)) continue;
    sheets.push({ source, first: ts.firstgid, count: ts.tilecount, cols, width: ts.tilewidth, height: ts.tileheight });
    // Tiles that move (Tiled `tiles[].animation`).
    for (const tile of Array.isArray(ts.tiles) ? ts.tiles : []) {
      const frames = tile.animation;
      if (!Array.isArray(frames) || frames.length === 0) continue;
      moving.set(ts.firstgid + tile.id, frames.map((frame: { tileid: number; duration: number }) => ({ gid: ts.firstgid + frame.tileid, duration: frame.duration || 0 })));
    }
  }

  const pageSize = Math.min(s.maxTextureSize, PAGE_SIZE);
  const atlasCols = Math.max(1, Math.floor(pageSize / tw));
  const atlasRows = Math.max(1, Math.floor(pageSize / th));
  const remapSize = sheets.reduce((most, sheet) => Math.max(most, sheet.first + sheet.count), 1);
  const remapWidth = Math.min(4096, remapSize);
  const remapRows = Math.ceil(remapSize / remapWidth);

  gl.activeTexture(gl.TEXTURE0);
  const atlas = makeAtlas(gl, atlasCols * tw, atlasRows * th, 1);
  const remap = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, remap);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R32UI, remapWidth, remapRows);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

  const res: MapResources = {
    generation: getGeneration(),
    tileWidth: tw,
    tileHeight: th,
    atlas,
    atlasCols,
    atlasRows,
    atlasPages: 1,
    taken: 0,
    sheets,
    moving,
    asked: new Uint8Array(remapSize),
    remap,
    remapWidth,
    remapSize,
    remapRows,
    animated: [],
    cells: new Uint32Array(remapWidth * remapRows),
    waves: new Uint32Array(remapWidth * remapRows),
    table: new Uint32Array(remapWidth * remapRows),
    waveRev: -1,
    snowRev: -1,
    anyWave: false,
  };
  updateWaves(s, res, mapData.tilesets);
  return res;
}

/** Makes room in the atlas for as many cells as this. False when the graphics card has none. */
function growAtlas(s: GLState, res: MapResources, cells: number): boolean {
  const gl = s.gl, perPage = res.atlasCols * res.atlasRows;
  let pages = res.atlasPages;
  while (pages * perPage < cells) pages *= 2;
  pages = Math.min(pages, s.maxArrayLayers);
  if (pages * perPage < cells) {
    console.error(`glmap: the tile atlas is full (${res.atlasPages} pages, the graphics card has at most ${s.maxArrayLayers})`);
    return false;
  }
  const width = res.atlasCols * res.tileWidth, height = res.atlasRows * res.tileHeight;
  const next = makeAtlas(gl, width, height, pages), from = gl.createFramebuffer();
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from);
  for (let page = 0; page < res.atlasPages; page++) {
    gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, res.atlas, 0, page);
    gl.copyTexSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, page, 0, 0, width, height);
  }
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  gl.deleteFramebuffer(from);
  gl.deleteTexture(res.atlas);
  res.atlas = next;
  res.atlasPages = pages;
  return true;
}

const sheetOf = (res: MapResources, gid: number): Sheet | undefined => res.sheets.find((sheet) => gid >= sheet.first && gid < sheet.first + sheet.count);

/** Tiles are drawn side by side here, a row of the atlas under another, and sent from it. */
let staging: CanvasRenderingContext2D | null = null;

/** Puts these tiles into the atlas's next cells. */
function packTiles(s: GLState, res: MapResources, gids: number[]): void {
  const gl = s.gl, cols = res.atlasCols, perPage = cols * res.atlasRows, tw = res.tileWidth, th = res.tileHeight, width = cols * tw;
  if (res.taken + gids.length > res.atlasPages * perPage && !growAtlas(s, res, res.taken + gids.length)) return;
  staging ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  const pen = staging;
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, res.atlas);
  for (let done = 0; done < gids.length;) {
    // (as many as go on this page)
    const page = Math.floor(res.taken / perPage), first = res.taken - page * perPage, count = Math.min(gids.length - done, perPage - first);
    const top = Math.floor(first / cols), rows = Math.floor((first + count - 1) / cols) - top + 1, height = rows * th;
    if (pen.canvas.width < width) pen.canvas.width = width;
    if (pen.canvas.height < height) pen.canvas.height = height;
    pen.clearRect(0, 0, width, height);
    pen.imageSmoothingEnabled = false;
    for (let k = 0; k < count; k++) {
      const gid = gids[done + k]!, at = first + k, { source, first: from, cols: wide, width: w, height: h } = sheetOf(res, gid)!, tile = gid - from;
      try {
        pen.drawImage(source, (tile % wide) * w, Math.floor(tile / wide) * h, w, h, (at % cols) * tw, (Math.floor(at / cols) - top) * th, tw, th);
        res.cells[gid] = page * perPage + at + 1;
      } catch {
        // (a picture that did not load: the tile shows nothing)
      }
    }
    const data = pen.getImageData(0, 0, width, height).data;
    // (the canvas gives its colors without their share, the atlas holds them with it)
    for (let p = 0; p < data.length; p += 4) {
      const a = data[p + 3]!;
      if (a === 255 || a === 0) continue;
      for (let c = p; c < p + 3; c++) data[c] = Math.round((data[c]! * a) / 255);
    }
    const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    // (rows can only be skipped in a picture whose height is known)
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, width);
    gl.pixelStorei(gl.UNPACK_IMAGE_HEIGHT, height);
    for (let row = 0; row < rows; row++) {
      const from = row === 0 ? first % cols : 0, to = row === rows - 1 ? ((first + count - 1) % cols) + 1 : cols;
      gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, from * tw);
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, row * th);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, from * tw, (top + row) * th, page, (to - from) * tw, th, 1, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    }
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
    gl.pixelStorei(gl.UNPACK_IMAGE_HEIGHT, 0);
    gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    res.taken += count;
    done += count;
  }
}

/** Has these tiles, none of them asked for before, on the graphics card, with the frames of those that move. */
function addTiles(s: GLState, res: MapResources, gids: number[]): void {
  const wanted = new Set<number>(), moves: number[] = [];
  const want = (gid: number) => { if (!res.cells[gid] && sheetOf(res, gid)) wanted.add(gid); };
  for (const gid of gids) {
    const frames = res.moving.get(gid);
    if (!frames) { want(gid); continue; }
    moves.push(gid);
    for (const frame of frames) want(frame.gid);
  }
  const added = [...wanted];
  if (added.length > 0) packTiles(s, res, added);
  for (const gid of moves) {
    const frames = res.moving.get(gid)!.map((frame) => ({ cellPlus: res.cells[frame.gid] ?? 0, duration: frame.duration }));
    res.animated.push({ gid, frames, totalDuration: frames.reduce((sum, f) => sum + f.duration, 0), shown: frames[0]!.cellPlus });
  }
  let from = Infinity, to = -Infinity;
  const show = (gid: number, cellPlus: number) => {
    res.table[gid] = entryOf(res, gid, cellPlus);
    from = Math.min(from, gid);
    to = Math.max(to, gid);
  };
  const moving = new Set(res.animated.map((entry) => entry.gid));
  for (const gid of added) if (!moving.has(gid)) show(gid, res.cells[gid]!);
  for (const entry of res.animated.slice(res.animated.length - moves.length)) show(entry.gid, entry.shown);
  if (to < 0) return;
  const gl = s.gl, y0 = Math.floor(from / res.remapWidth), y1 = Math.floor(to / res.remapWidth) + 1;
  gl.bindTexture(gl.TEXTURE_2D, res.remap);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y0, res.remapWidth, y1 - y0, gl.RED_INTEGER, gl.UNSIGNED_INT, res.table.subarray(y0 * res.remapWidth, y1 * res.remapWidth));
}

/** A gid's entry in the remap texture: 0 for a tile that is not on the card. */
const entryOf = (res: MapResources, gid: number, cellPlus: number): number => (cellPlus ? (cellPlus | res.waves[gid]!) >>> 0 : 0);

/**
 * Put each tile's wave bits (tilewaves.ts) into the remap texture, when the map is built or the list changes.
 * Only the small remap table is uploaded again; the atlas stays.
 */
function updateWaves(s: GLState, res: MapResources, tilesets: any[]): void {
  res.waveRev = tileWavesRevision();
  res.waves.fill(0);
  res.anyWave = false;
  for (const [gid, bits] of waveBitsFor(tilesets)) {
    if (gid < 0 || gid >= res.remapSize) continue;
    res.waves[gid] = bits;
    res.anyWave = true;
  }
  // (and the tiles snow settles on: snowcover.ts, below the wave bits)
  res.snowRev = tileSnowRevision();
  for (const gid of snowGids(tilesets, getTileSnow(), tilesetKey)) {
    if (gid >= 0 && gid < res.remapSize) res.waves[gid] = (res.waves[gid] | SNOW_BIT) >>> 0;
  }
  const data = res.table;
  for (let i = 0; i < data.length; i++) data[i] = entryOf(res, i, res.cells[i]!);
  for (const entry of res.animated) data[entry.gid] = entryOf(res, entry.gid, entry.shown);
  const gl = s.gl;
  gl.bindTexture(gl.TEXTURE_2D, res.remap);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, res.remapWidth, res.remapRows, gl.RED_INTEGER, gl.UNSIGNED_INT, data);
}

export function setMap(mapData: any, sources: Array<CanvasImageSource | null>): void {
  const s = getGL();
  freeMapResources(s);
  releaseAllChunks();
  mapSource = { mapData, sources };
  if (s) mapResources = buildMapResources(s);
}

// Current map resources, rebuilt after a context restore.
export function getMapResources(s: GLState): MapResources | null {
  if (mapResources && mapResources.generation === getGeneration()) return mapResources;
  if (!mapSource || mapSource.mapData !== window.mapData) return null;
  mapResources = buildMapResources(s);
  return mapResources;
}

export function updateAnimations(s: GLState, res: MapResources, now: number): void {
  if ((res.waveRev !== tileWavesRevision() || res.snowRev !== tileSnowRevision()) && mapSource) updateWaves(s, res, mapSource.mapData.tilesets);
  if (res.animated.length === 0) return;
  const gl = s.gl;
  // (the changes of a row go up together: many tiles change at the same moment, and each upload costs as much as a large one)
  const rows = new Map<number, [number, number]>();
  for (const entry of res.animated) {
    const cellPlus = currentFrame(entry, now);
    if (cellPlus === entry.shown) continue;
    entry.shown = cellPlus;
    res.table[entry.gid] = entryOf(res, entry.gid, cellPlus);
    const x = entry.gid % res.remapWidth, y = Math.floor(entry.gid / res.remapWidth), row = rows.get(y);
    if (!row) rows.set(y, [x, x]);
    else if (x < row[0]) row[0] = x;
    else if (x > row[1]) row[1] = x;
  }
  if (rows.size === 0) return;
  gl.bindTexture(gl.TEXTURE_2D, res.remap);
  for (const [y, [from, to]] of rows) {
    const at = y * res.remapWidth;
    gl.texSubImage2D(gl.TEXTURE_2D, 0, from, y, to - from + 1, 1, gl.RED_INTEGER, gl.UNSIGNED_INT, res.table.subarray(at + from, at + to + 1));
  }
}

export function invalidateChunk(chunk: object): void {
  chunkVersions.set(chunk, (chunkVersions.get(chunk) ?? 0) + 1);
}

/** How many times the chunk's tiles have changed in place (invalidateChunk): 0 for one never edited. */
export function chunkVersion(chunk: object): number {
  return chunkVersions.get(chunk) ?? 0;
}

const layersOf = (chunk: any): any[] => (Array.isArray(chunk?.layers) ? chunk.layers : []);

/** The chunk's tile ids on the graphics card, as they were sent last; null when they were not yet (sendChunk). */
export function getChunkTexture(chunk: any): ChunkGPU | null {
  const entry = chunkGPU.get(chunk);
  return entry && entry.generation === getGeneration() && entry.width === (chunk.width | 0) && entry.height === (chunk.height | 0) && entry.layerCount === layersOf(chunk).length ? entry : null;
}

/** Sends a chunk's tile ids to the graphics card, and the tiles that are not there yet, unless both are there as they are now.
 *  Says whether it did. Binds textures on the first unit, so it is to be done before a program's are bound. */
export function sendChunk(s: GLState, res: MapResources, chunk: any): boolean {
  const width = chunk.width | 0, height = chunk.height | 0, layers = layersOf(chunk), version = chunkVersion(chunk);
  if (width <= 0 || height <= 0 || layers.length === 0) return false;
  let entry = getChunkTexture(chunk);
  if (entry?.version === version) return false;

  const gl = s.gl, cells = width * height, data = new Uint32Array(cells * layers.length), added: number[] = [];
  const filled: boolean[] = layers.map(() => false);
  for (let li = 0; li < layers.length; li++) {
    const src = layers[li]?.data;
    if (!src) continue;
    const base = li * cells, n = Math.min(cells, src.length);
    for (let i = 0; i < n; i++) {
      const raw = src[i] >>> 0;
      if (raw === 0) continue;
      data[base + i] = raw;
      filled[li] = true;
      const gid = raw & 0x0fffffff;
      if (gid < res.remapSize && res.asked[gid] === 0) { res.asked[gid] = 1; added.push(gid); }
    }
  }

  gl.activeTexture(gl.TEXTURE0);
  if (added.length > 0) addTiles(s, res, added);
  if (!entry) {
    const old = chunkGPU.get(chunk);
    if (old && old.generation === getGeneration()) gl.deleteTexture(old.texture);
    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.R32UI, width, height, layers.length);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    chunkGPU.set(chunk, (entry = { generation: getGeneration(), texture, width, height, layerCount: layers.length, version, filled }));
  } else gl.bindTexture(gl.TEXTURE_2D_ARRAY, entry.texture);
  entry.version = version;
  entry.filled = filled;
  gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 0, width, height, layers.length, gl.RED_INTEGER, gl.UNSIGNED_INT, data);
  return true;
}

export function sweepChunks(s: GLState, loadedChunks: Map<string, any> | undefined): void {
  if (chunkGPU.size === 0) return;
  const live = new Set<object>(loadedChunks ? loadedChunks.values() : []);
  for (const [chunk, entry] of chunkGPU) {
    if (live.has(chunk)) continue;
    if (entry.generation === getGeneration()) s.gl.deleteTexture(entry.texture);
    chunkGPU.delete(chunk);
  }
}

function releaseAllChunks(): void {
  const s = getGL();
  for (const entry of chunkGPU.values()) {
    if (s && entry.generation === getGeneration()) s.gl.deleteTexture(entry.texture);
  }
  chunkGPU.clear();
}
