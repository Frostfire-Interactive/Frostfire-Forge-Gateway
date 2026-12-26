import { getGL, getGeneration, type GLState } from "./context.js";
import { tileWavesRevision, waveBitsFor } from "../tilewaves.js";
import { SNOW_BIT, getTileSnow, snowGids, tileSnowRevision } from "../snowcover.js";
import { tilesetKey } from "../tilesetkey.js";

interface AnimationFrame { tileid: number; duration: number }

interface AnimatedEntry {
  gid: number;
  frames: Array<{ cellPlus: number; duration: number }>;
  totalDuration: number;
  shown: number;
}

export interface MapResources {
  generation: number;
  tileWidth: number;
  tileHeight: number;
  atlas: WebGLTexture;
  atlasCols: number;
  atlasRows: number;
  remap: WebGLTexture;
  remapWidth: number;
  remapSize: number;
  remapRows: number;
  animated: AnimatedEntry[];
  /** Atlas cell + 1 for each gid, without wave bits (the remap texture is this OR the wave bits). */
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

function buildMapResources(s: GLState): MapResources | null {
  if (!mapSource) return null;
  const { mapData, sources } = mapSource;
  const gl = s.gl;
  const tw = mapData.tilewidth;
  const th = mapData.tileheight;

  const tiles: Array<{ gid: number; source: CanvasImageSource; sx: number; sy: number; sw: number; sh: number }> = [];
  let maxGid = 0;
  for (let i = 0; i < mapData.tilesets.length; i++) {
    const ts = mapData.tilesets[i];
    const source = sources[i];
    if (!source) continue;
    const cols = Math.floor(ts.imagewidth / ts.tilewidth);
    if (cols <= 0) continue;
    for (let local = 0; local < ts.tilecount; local++) {
      const gid = ts.firstgid + local;
      tiles.push({
        gid,
        source,
        sx: (local % cols) * ts.tilewidth,
        sy: Math.floor(local / cols) * ts.tileheight,
        sw: ts.tilewidth,
        sh: ts.tileheight,
      });
      if (gid > maxGid) maxGid = gid;
    }
  }

  const maxSize = Math.min(s.maxTextureSize, 4096);
  const count = Math.max(1, tiles.length);
  const atlasCols = Math.max(1, Math.min(Math.floor(maxSize / tw), Math.ceil(Math.sqrt(count))));
  const atlasRows = Math.max(1, Math.min(Math.floor(maxSize / th), Math.ceil(count / atlasCols)));
  const perPage = atlasCols * atlasRows;
  const pages = Math.ceil(count / perPage);
  if (pages > s.maxArrayLayers) {
    console.error(`glmap: tile atlas needs ${pages} pages, GPU supports ${s.maxArrayLayers}`);
    return null;
  }

  const pageW = atlasCols * tw;
  const pageH = atlasRows * th;
  const atlas = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, atlas);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, pageW, pageH, pages);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const pageCanvas = document.createElement("canvas");
  pageCanvas.width = pageW;
  pageCanvas.height = pageH;
  const pageCtx = pageCanvas.getContext("2d", { willReadFrequently: true })!;
  const remapSize = maxGid + 1;
  const remapWidth = Math.min(4096, Math.max(1, remapSize));
  const remapRows = Math.ceil(remapSize / remapWidth);
  const remapData = new Uint32Array(remapWidth * remapRows);

  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  for (let page = 0; page < pages; page++) {
    pageCtx.clearRect(0, 0, pageW, pageH);
    pageCtx.imageSmoothingEnabled = false;
    const start = page * perPage;
    const end = Math.min(tiles.length, start + perPage);
    for (let cell = start; cell < end; cell++) {
      const tile = tiles[cell];
      const within = cell - start;
      try {
        pageCtx.drawImage(tile.source, tile.sx, tile.sy, tile.sw, tile.sh,
          (within % atlasCols) * tw, Math.floor(within / atlasCols) * th, tw, th);
      } catch {
        continue;
      }
      remapData[tile.gid] = cell + 1;
    }
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, page, pageW, pageH, 1, gl.RGBA, gl.UNSIGNED_BYTE, pageCanvas);
  }
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  pageCanvas.width = 0;
  pageCanvas.height = 0;

  // Animated tiles (Tiled `tiles[].animation`), resolved to atlas cells.
  const animated: AnimatedEntry[] = [];
  for (let i = 0; i < mapData.tilesets.length; i++) {
    const ts = mapData.tilesets[i];
    if (!sources[i] || !Array.isArray(ts.tiles)) continue;
    for (const tile of ts.tiles) {
      const anim: AnimationFrame[] | undefined = tile.animation;
      if (!Array.isArray(anim) || anim.length === 0) continue;
      const frames = anim.map((frame) => ({
        cellPlus: remapData[ts.firstgid + frame.tileid] ?? 0,
        duration: frame.duration || 0,
      }));
      const gid = ts.firstgid + tile.id;
      if (gid >= remapSize) continue;
      animated.push({
        gid,
        frames,
        totalDuration: frames.reduce((sum, f) => sum + f.duration, 0),
        shown: remapData[gid],
      });
    }
  }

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
    remap,
    remapWidth,
    remapSize,
    remapRows,
    animated,
    cells: remapData,
    waves: new Uint32Array(remapData.length),
    table: new Uint32Array(remapData.length),
    waveRev: -1,
    snowRev: -1,
    anyWave: false,
  };
  updateWaves(s, res, mapData.tilesets);
  return res;
}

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
  for (let i = 0; i < data.length; i++) data[i] = (res.cells[i] | res.waves[i]) >>> 0;
  for (const entry of res.animated) data[entry.gid] = (entry.shown | res.waves[entry.gid]) >>> 0;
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
    res.table[entry.gid] = (cellPlus | res.waves[entry.gid]) >>> 0;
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

// The chunk's tile-id texture, uploaded (or re-uploaded) on demand.
export function getChunkTexture(s: GLState, chunk: any): ChunkGPU | null {
  const width = chunk.width | 0;
  const height = chunk.height | 0;
  const layers: any[] = Array.isArray(chunk.layers) ? chunk.layers : [];
  if (width <= 0 || height <= 0 || layers.length === 0) return null;

  const gl = s.gl;
  const version = chunkVersions.get(chunk) ?? 0;
  let entry = chunkGPU.get(chunk);
  if (entry && entry.generation !== getGeneration()) {
    chunkGPU.delete(chunk);
    entry = undefined;
  }
  if (entry && entry.version === version && entry.width === width &&
      entry.height === height && entry.layerCount === layers.length) {
    return entry;
  }

  const cells = width * height;
  const data = new Uint32Array(cells * layers.length);
  const filled: boolean[] = layers.map(() => false);
  for (let li = 0; li < layers.length; li++) {
    const src = layers[li]?.data;
    if (!src) continue;
    const base = li * cells;
    const n = Math.min(cells, src.length);
    for (let i = 0; i < n; i++) if ((data[base + i] = src[i] >>> 0) !== 0) filled[li] = true;
  }

  if (!entry || entry.width !== width || entry.height !== height || entry.layerCount !== layers.length) {
    if (entry) gl.deleteTexture(entry.texture);
    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.R32UI, width, height, layers.length);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    entry = { generation: getGeneration(), texture, width, height, layerCount: layers.length, version, filled };
    chunkGPU.set(chunk, entry);
  } else {
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, entry.texture);
    entry.version = version;
    entry.filled = filled;
  }
  gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 0, width, height, layers.length,
    gl.RED_INTEGER, gl.UNSIGNED_INT, data);
  return entry;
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
