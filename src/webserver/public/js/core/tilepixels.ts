// The pixels of one map tile, read from its tileset picture (one tile at a time: reading a whole tileset picture is
// slow). For the looks that depend on what a tile shows: where a shore tile's water is (reflection.ts), whether a tile
// laid over the ground hides it (snowcover.ts).

import { tilesetBitmaps } from "./tilesetpictures.js";

let tileProbe: CanvasRenderingContext2D | null = null;
/** One tile's pixels (only it is read: a whole tileset picture is slow to read), null when it cannot be read. */
function tileImageData(img: any, sx: number, sy: number, w: number, h: number): ImageData | null {
  if (!img || !(img.naturalWidth || img.width)) return null;
  try {
    tileProbe ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    if (!tileProbe) return null;
    if (tileProbe.canvas.width !== w || tileProbe.canvas.height !== h) {
      tileProbe.canvas.width = w;
      tileProbe.canvas.height = h;
    }
    tileProbe.clearRect(0, 0, w, h);
    tileProbe.drawImage(tilesetBitmaps.get(img) ?? img, sx, sy, w, h, 0, 0, w, h);
    return tileProbe.getImageData(0, 0, w, h);
  } catch {
    // (a picture from elsewhere that may not be read)
    return null;
  }
}
/** Calls `each(r, g, b, a)` for every pixel of a gid's tile; false when its picture is not there to read. */
export function tilePixels(gid: number, each: (r: number, g: number, b: number, a: number, x: number, y: number) => void): boolean {
  const map = window.mapData;
  const tilesets: any[] = map?.tilesets ?? [];
  let index = -1;
  for (let i = 0; i < tilesets.length; i++) {
    const first = Number(tilesets[i]?.firstgid) || 0;
    if (first <= gid && (index < 0 || first > Number(tilesets[index].firstgid))) index = i;
  }
  const ts = tilesets[index];
  const img: any = ts ? map?.images?.[index] : null;
  if (!img?.complete && !(img instanceof HTMLCanvasElement)) return false;
  const w = Number(ts.tilewidth) || 16, h = Number(ts.tileheight) || 16;
  const perRow = Math.floor((Number(ts.imagewidth) || img.naturalWidth || img.width) / w) || 1;
  const local = gid - Number(ts.firstgid);
  const sx = (local % perRow) * w, sy = Math.floor(local / perRow) * h;
  if (sx + w > (img.naturalWidth || img.width) || sy + h > (img.naturalHeight || img.height)) return false;
  const px = tileImageData(img, sx, sy, w, h);
  if (!px) return false;
  const d = px.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      each(d[i], d[i + 1], d[i + 2], d[i + 3], x, y);
    }
  }
  return true;
}

let opaqueFor: { tilesets: any; share: Map<number, number> } = { tilesets: null, share: new Map() };
/** The share (0 to 1) of a gid's tile that is drawn (not see-through), for the current map; null when its picture is not
 *  there to read (yet). */
export function opaqueShare(gid: number): number | null {
  const tilesets = window.mapData?.tilesets;
  if (opaqueFor.tilesets !== tilesets) opaqueFor = { tilesets, share: new Map() };
  const held = opaqueFor.share.get(gid);
  if (held !== undefined) return held;
  let drawn = 0, all = 0;
  if (!tilePixels(gid, (_r, _g, _b, a) => {
    all++;
    if (a >= 128) drawn++;
  }) || !all) return null;
  const share = drawn / all;
  opaqueFor.share.set(gid, share);
  return share;
}

export type OpaqueGrid = { w: number; h: number; px: Int32Array };
let gridFor: { tilesets: any; grids: Map<number, OpaqueGrid> } = { tilesets: null, grids: new Map() };
/** A gid's pixels row by row (`w` x `h`), each 0xRRGGBB where it is opaque (as the tile shader takes it: alpha 253 or
 *  more) and -1 where it is not, for the current map; null when its picture is not there to read (yet). */
export function opaqueGrid(gid: number): OpaqueGrid | null {
  const tilesets = window.mapData?.tilesets;
  if (gridFor.tilesets !== tilesets) gridFor = { tilesets, grids: new Map() };
  const held = gridFor.grids.get(gid);
  if (held !== undefined) return held;
  let w = 0, h = 0;
  const px: number[] = [];
  if (!tilePixels(gid, (r, g, b, a, x, y) => {
    w = Math.max(w, x + 1);
    h = Math.max(h, y + 1);
    px.push(a >= 253 ? (r << 16) | (g << 8) | b : -1);
  })) return null;
  const out = { w, h, px: Int32Array.from(px) };
  gridFor.grids.set(gid, out);
  return out;
}

let colorsFor: { tilesets: any; colors: Map<number, Uint32Array> } = { tilesets: null, colors: new Map() };
/** A gid's opaque pixels (as the tile shader takes them: alpha 253 or more), each 0xRRGGBB, for the current map; null
 *  when its picture is not there to read (yet). */
export function opaqueColors(gid: number): Uint32Array | null {
  const tilesets = window.mapData?.tilesets;
  if (colorsFor.tilesets !== tilesets) colorsFor = { tilesets, colors: new Map() };
  const held = colorsFor.colors.get(gid);
  if (held !== undefined) return held;
  const colors: number[] = [];
  if (!tilePixels(gid, (r, g, b, a) => {
    if (a >= 253) colors.push((r << 16) | (g << 8) | b);
  })) return null;
  const out = Uint32Array.from(colors);
  colorsFor.colors.set(gid, out);
  return out;
}
