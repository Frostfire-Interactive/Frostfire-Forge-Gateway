// Snow that settles: while it snows, a white layer builds up on the ground (the map's layers under the characters,
// glmap/shaders.ts), a faint whitening at first and deepening as it goes on; when it stops it stays while it is freezing
// and melts once it is not. Only on the tiles the map editor's Snow tab marks, and never in a snow zone: that is drawn
// snowy already. The server keeps how much has settled on each world (systems/snowsettle.ts in the engine) and sends it
// with the weather; between its packets the client moves it on by the same rules.

import { inAnyZone, zoneTiles } from "./zonelogic.js";
import { groundLayer, hiddenLayer, playerLayer, type LayerCut } from "./groundlayers.js";

export const GID_MASK = 0x1fffffff;

/** Below this (Fahrenheit) snow falls instead of rain, and settled snow does not melt. */
export const FREEZING = 32;
/** How long a full snowfall (precipitation 100) takes to cover the ground, and settled snow takes to melt, in seconds (as the engine's). */
export const COVER_SECONDS = 600, MELT_SECONDS = 300;
/** A remap entry's bit for a tile snow settles on (below the wave bits, above the atlas cell + 1). */
export const SNOW_BIT = 0x800000;

/** How hard it is snowing, 0 to 1: the share of a full snowfall, none when it rains or nothing falls. */
export function snowFalling(type: string | null, data: any): number {
  const temperature = Number(data?.temperature ?? NaN);
  const snowing = type === "snowy" || ((type === "rainy" || type === "thunderstorm") && temperature < FREEZING);
  if (!snowing) return 0;
  const precipitation = Number(data?.precipitation ?? NaN);
  // (a weather without a precipitation snows a middling amount, as weather.ts draws it)
  return Number.isFinite(precipitation) ? Math.min(1, Math.max(0, precipitation / 100)) : 0.5;
}

/** The snow on the ground (0 to 1) after `seconds` of `falling` snow at `temperature`. */
export function stepSnowCover(level: number, falling: number, temperature: unknown, seconds: number): number {
  const dt = Math.max(0, seconds);
  if (falling > 0) return Math.min(1, level + (falling * dt) / COVER_SECONDS);
  const t = Number(temperature ?? NaN);
  if (Number.isFinite(t) && t < FREEZING) return level;
  return Math.max(0, level - dt / MELT_SECONDS);
}

/** How much snow has to have fallen before any of it lies: the first flakes melt as they land. */
export const SETTLE_AFTER = 0.08;

/** How much of the ground the snow covers (0 to 1) for the snow that has fallen: none until it starts to settle. */
export function groundCover(level: number): number {
  return Math.min(1, Math.max(0, (level - SETTLE_AFTER) / (1 - SETTLE_AFTER)));
}

let cover: { level: number; at: number } | null = null;
/** Whether snow was falling when the snow on the ground was last moved on. */
let falling = false;

/** The snow settled on the world now, as the server sent it with the weather (`now` in ms, performance.now()). */
export function seedSnowCover(level: unknown, now: number): void {
  const n = Number(level);
  if (Number.isFinite(n)) cover = { level: Math.min(1, Math.max(0, n)), at: now };
}

/** The snow on the ground now (`now` in ms), moved on since the last frame by the weather there is. */
export function snowCoverOn(type: string | null, data: any, now: number): number {
  const was = cover ?? { level: 0, at: now };
  const share = snowFalling(type, data);
  const level = stepSnowCover(was.level, share, data?.temperature, (now - was.at) / 1000);
  cover = { level, at: now };
  falling = share > 0;
  return level;
}

/** The share of the ground the settled snow covers now (0 to 1), as the renderer last moved it on (snowCoverOn). */
export function groundSnowNow(): number {
  return groundCover(cover?.level ?? 0);
}

/** Whether there is any snow to work out where it lies for: some shows on the ground, or it is snowing and some will.
 *  Snow left from a snowfall still shows after it, until it has melted. */
export function snowAbout(): boolean {
  return falling || groundSnowNow() > 0;
}

/** Forget the snow (tests). */
export function clearSnowCover(): void {
  cover = null;
  falling = false;
}

// The tiles snow settles on (the map editor's Snow tab, kept by the server in tile_snow): only these.
/** tileset key -> the ids of its tiles snow settles on */
export type TileSnowList = Record<string, number[]>;
let snowList: TileSnowList = {};
let snowListRev = 0;
const snowListeners = new Set<(list: TileSnowList) => void>();

/** The list as this client has it. */
export function getTileSnow(): TileSnowList {
  return snowList;
}

/** Changes each time the list does: the map renderer marks the tiles again then. */
export function tileSnowRevision(): number {
  return snowListRev;
}

let snowFootstep = "";

/** The footstep sound played walking on settled snow, set in the Snow tab ("": none, each tile sounds as its own). */
export function getSnowFootstep(): string {
  return snowFootstep;
}

/** Take the list the server sent (TILE_SNOW, at login and after a save), and the footstep sound on snow with it. */
export function setTileSnow(data: unknown, footstep?: unknown): void {
  snowList = data && typeof data === "object" && !Array.isArray(data) ? (data as TileSnowList) : {};
  snowFootstep = typeof footstep === "string" ? footstep : "";
  snowListRev++;
  for (const listen of snowListeners) listen(snowList);
}

export function onTileSnow(listen: (list: TileSnowList) => void): () => void {
  snowListeners.add(listen);
  return () => snowListeners.delete(listen);
}

/** The gids of the current map snow settles on: the tiles on the list, by their tileset's key. */
export function snowGids(tilesets: any[] | null | undefined, list: TileSnowList, keyOf: (ts: any) => string): Set<number> {
  const out = new Set<number>();
  for (const ts of tilesets ?? []) {
    const first = Number(ts?.firstgid) || 0;
    for (const id of list[keyOf(ts)] ?? []) if (Number.isInteger(id) && id >= 0) out.add(first + id);
  }
  return out;
}

/**
 * Where snow may lie in one chunk, per cell (row by row, `chunk.width` x `chunk.height`): 255 where a tile snow settles
 * on shows (on the layers under the characters and the layer sorted with them) and it is in no snow zone, else 0.
 * Seen from the top, every layer drawn (those over the characters too), down to the first marked tile: snow lies on it.
 * Tiles not marked laid over it (a flower, a tuft, a stone; a tile on a layer over the characters, which never has snow,
 * counts as not marked) never have snow themselves, and the snow under them runs right up to their art, shaded a little
 * next to it, not cleared from the whole cell: the topmost of them (its raw value, flips kept) goes into `covers`
 * for the map renderer to read its art. A cell with no marked tile has no snow. The marked tile goes into `tops` (its
 * raw value, flips kept, for which of its sides are bare ground as drawn; 0 where no snow lies). The renderer fades the
 * snow out toward the cells with none (glmap/snowmask.ts, snowCellData, SNOW_GLSL). In a cell with no snow and in no snow zone, the topmost tile on those
 * layers (the bare ground: a path, a floor) goes into `bares` (0 elsewhere), for the colours of the bare ground
 * (snowLookTable).
 */
export function snowCells(chunk: any, originX: number, originY: number, gids: Set<number>, cuts: LayerCut[], zones: any[] | null | undefined, tops?: Uint32Array, covers?: Uint32Array, bares?: Uint32Array): Uint8Array {
  const w = Number(chunk?.width) || 0, h = Number(chunk?.height) || 0;
  const out = new Uint8Array(w * h);
  if (!gids.size || !w || !h) return out;
  const layers = snowLayers(chunk, cuts);
  // (all at once: each cell asked for itself took a second in the frame a warp's chunks came in)
  const zoned = Array.isArray(zones) && zones.length > 0 ? zoneTiles(zones, originX, originY, w, h) : null;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      // (a cell in a snow zone has no settled snow, and is no bare ground)
      if (zoned?.[i]) continue;
      const cell = snowCell(layers, i, gids);
      if (!cell) {
        if (bares) bares[i] = bareCell(layers, i, gids);
        continue;
      }
      out[i] = 255;
      if (tops) tops[i] = cell.raw;
      if (covers) covers[i] = cell.cover;
    }
  }
  return out;
}

type SnowLayer = { data: ArrayLike<number>; snows: boolean };

/** Every layer of a chunk drawn, top first, each with whether snow may lie on it (under the characters, and the one
 *  sorted with them). */
function snowLayers(chunk: any, cuts: LayerCut[]): SnowLayer[] {
  return (chunk?.layers ?? [])
    .filter((l: any) => l?.data && !hiddenLayer(l.name))
    .sort((a: any, b: any) => (Number(b.zIndex) || 0) - (Number(a.zIndex) || 0))
    .map((l: any) => {
      const z = Number(l.zIndex) || 0;
      return { data: l.data, snows: groundLayer(z, cuts) || playerLayer(z, cuts) };
    });
}

/** The snow in one cell (index `i` of the chunk, map tile `tx`, `ty`), as snowCells has it: the marked tile it lies on (its
 *  gid, and raw with its flips), and the tile not marked laid over that (0: none), or null where none lies. */
function snowCell(layers: SnowLayer[], i: number, gids: Set<number>): { top: number; raw: number; cover: number } | null {
  let top = 0, topRaw = 0, cover = 0;
  for (const l of layers) {
    const raw = l.data[i];
    const gid = raw & GID_MASK;
    if (!gid) continue;
    if (l.snows && gids.has(gid)) {
      top = gid;
      topRaw = raw >>> 0;
      break;
    }
    // (not marked: no snow on it, and none under its art)
    if (!cover) cover = raw >>> 0;
  }
  if (!top) return null;
  return { top, raw: topRaw, cover };
}

/** The bare ground in a cell with no snow (as snowCell has it): the topmost tile on a layer snow may lie on; 0 where
 *  there is none or it is a marked tile. */
function bareCell(layers: SnowLayer[], i: number, gids: Set<number>): number {
  for (const l of layers) {
    if (!l.snows) continue;
    const gid = l.data[i] & GID_MASK;
    if (!gid) continue;
    return gids.has(gid) ? 0 : gid;
  }
  return 0;
}

/** The snow in the cell at chunk-local (`x`, `y`) of a chunk whose top-left tile is (`originX`, `originY`), as snowCells
 *  has it: the marked tile it lies on and the tile not marked laid over that (raw, 0: none), or null where none lies. */
export function snowCellAt(chunk: any, originX: number, originY: number, x: number, y: number, gids: Set<number>, cuts: LayerCut[], zones: any[] | null | undefined): { top: number; cover: number } | null {
  const w = Number(chunk?.width) || 0, h = Number(chunk?.height) || 0;
  if (!gids.size || x < 0 || y < 0 || x >= w || y >= h) return null;
  const zoned = Array.isArray(zones) && zones.length > 0 && inAnyZone(zones, originX + x + 0.5, originY + y + 0.5);
  const cell = zoned ? null : snowCell(snowLayers(chunk, cuts), y * w + x, gids);
  return cell && { top: cell.top, cover: cell.cover };
}

/** The snow look table's size: one texel per colour at 6 bits a channel (SNOW_GLSL snowLook reads it so). */
export const SNOW_LOOK_WIDTH = 4096, SNOW_LOOK_HEIGHT = 64;

/** A colour (0xRRGGBB) as the snow look table keys it: 6 bits a channel. */
export function snowLookKey(rgb: number): number {
  return (((rgb >> 18) & 63) << 12) | (((rgb >> 10) & 63) << 6) | ((rgb >> 2) & 63);
}

/**
 * How much each colour looks like the snowy ground rather than the bare ground beside it, 0 to 255 (per snowLookKey).
 * A tile is marked for snow whole, so the edge of a path or a floor, half grass and half stones, is all snow or none.
 * Next to the cells with no snow the renderer lays the snow only on the colours of the snowy ground (SNOW_GLSL
 * snowOver), so it stops at the art's own outline instead of on the tiles' straight edges. Worked out from the map
 * itself, for any tileset: how often a colour shows in the marked tiles there (`marked`, gid -> cells) against how
 * often in the bare ground (`bare`, the tiles of the cells with no snow), each as a share of its own side's pixels.
 * A colour seen in neither counts as snowy ground. `colorsOf` gives a tile's opaque pixels (0xRRGGBB each), null when
 * its picture is not there to read yet: `complete` is then false, and the table is made again later.
 */
export function snowLookTable(marked: Map<number, number>, bare: Map<number, number>, colorsOf: (gid: number) => Uint32Array | null): { table: Uint8Array; complete: boolean } {
  const size = SNOW_LOOK_WIDTH * SNOW_LOOK_HEIGHT;
  const onMarked = new Float64Array(size), onBare = new Float64Array(size);
  let markedAll = 0, bareAll = 0, complete = true;
  const count = (uses: Map<number, number>, into: Float64Array): number => {
    let all = 0;
    for (const [gid, cells] of uses) {
      const colors = colorsOf(gid);
      if (!colors) {
        complete = false;
        continue;
      }
      for (const rgb of colors) into[snowLookKey(rgb)] += cells;
      all += colors.length * cells;
    }
    return all;
  };
  markedAll = count(marked, onMarked);
  bareAll = count(bare, onBare);
  const table = new Uint8Array(size);
  for (let k = 0; k < size; k++) {
    const m = markedAll ? onMarked[k] / markedAll : 0, b = bareAll ? onBare[k] / bareAll : 0;
    table[k] = m + b > 0 ? Math.round((255 * m) / (m + b)) : 255;
  }
  return { table, complete };
}

/**
 * How much of each marked tile is bare ground, 0 to 255, by gid: the share of its opaque pixels whose colour the look
 * table (snowLookTable) has as bare ground. SNOW_GLSL snowOver lets the colours decide only in a tile partly bare (the
 * edge of a path: half grass, half stones), where the snow then stops at the art's own outline. In a tile all snowy
 * ground (plain grass) the snow just thins out toward the cells with none, as it does without the table: there the
 * colours would carry it, whole, up to the cell's straight edge (a pond's shore not marked beside marked grass).
 * `SNOW_LOOK_WIDTH` across, a row per that many gids (the last row partly filled); gids not given are 0.
 */
export function snowBareShares(table: Uint8Array, gids: Iterable<number>, colorsOf: (gid: number) => Uint32Array | null): Uint8Array {
  const list = [...gids].filter((g) => Number.isInteger(g) && g > 0);
  const rows = list.length ? Math.floor(Math.max(...list) / SNOW_LOOK_WIDTH) + 1 : 0;
  const out = new Uint8Array(rows * SNOW_LOOK_WIDTH);
  for (const gid of list) {
    const colors = colorsOf(gid);
    if (!colors?.length) continue;
    let bare = 0;
    for (const rgb of colors) if (table[snowLookKey(rgb)] < 128) bare++;
    out[gid] = Math.round((255 * bare) / colors.length);
  }
  return out;
}

/** A tile's side counts as bare ground when at most this share of its opaque pixels there have a colour plainly of the
 *  snowy ground (snowBareSides). Not "mostly bare": tufts of grass over a path's edge may look like the bare ground
 *  where paths have them, yet the edge they line still meets grass. */
export const SNOW_SNOWY_SIDE = 0.15;
/** How plainly a colour must look like the snowy ground to count so for a tile's side (snowLookTable, 0 to 255). */
export const SNOW_SNOWY_LOOK = 192;
/** How deep into the tile, in its pixels, a side is read (snowBareSides). */
export const SNOW_SIDE_DEPTH = 3;
/**
 * The bits of snowBareSides, in the tile as drawn unflipped: each side in two halves (W1 its left side's top half, W2
 * its bottom half, the same for E; N1 its top side's left half, N2 its right half, the same for S), then its corners.
 * Halves, not whole sides: a tile's art often changes partway along a side (a corner of a sand edge, grass on one half
 * of its bottom and sand on the other), and the snow thins out only toward the half that is bare.
 */
export const SNOW_SIDE_BITS = {
  W1: 1, W2: 2, E1: 4, E2: 8, N1: 16, N2: 32, S1: 64, S2: 128, NW: 256, NE: 512, SW: 1024, SE: 2048,
} as const;
/** Every bit of SNOW_SIDE_BITS: a tile bare ground all round. */
export const SNOW_SIDES_ALL = 4095;
/** snowBareSides' halves again, shifted up by this, set where the half is mostly bare ground (SNOW_MOSTLY_BARE_SIDE):
 *  for a cell asking whether its own side is bare where it meets a bare one (sand meeting sand), not for where the snow
 *  thins out. A few blades of grass along a sand edge's half do not make the snow fade toward the next tile's sand. */
export const SNOW_MOSTLY_SHIFT = 16;
/** A tile's half side is mostly bare ground when at most this share of its opaque pixels there are plainly the snowy
 *  ground's colour (SNOW_MOSTLY_SHIFT). */
export const SNOW_MOSTLY_BARE_SIDE = 0.4;

/**
 * Which sides of each marked tile are bare ground, by gid: SNOW_SIDE_BITS, a half side's bit set where at most
 * SNOW_SNOWY_SIDE of the opaque pixels along it (SNOW_SIDE_DEPTH deep) have a colour the look table (snowLookTable)
 * has plainly as the snowy ground and at least half of them are opaque, a corner's where both halves at it are. A tile
 * marked whole may show only bare ground (a path's stones marked with the grass round them): next to such a side the
 * snow thins out toward it as toward a cell with none (snowCellData), instead of lying whole on the grass right up to
 * that tile's straight edge while the colours keep it off the stones. A path's edge tile, grass along one side and
 * stones along the other, is bare only on the stones' side. `pixelsOf` gives a tile's pixels row by row (0xRRGGBB, -1
 * where not opaque), null when its picture is not there to read yet. Laid out as snowBareShares, two bytes a gid.
 */
export function snowBareSides(table: Uint8Array, gids: Iterable<number>, pixelsOf: (gid: number) => { w: number; h: number; px: Int32Array } | null): Uint32Array {
  const list = [...gids].filter((g) => Number.isInteger(g) && g > 0);
  const rows = list.length ? Math.floor(Math.max(...list) / SNOW_LOOK_WIDTH) + 1 : 0;
  const out = new Uint32Array(rows * SNOW_LOOK_WIDTH);
  for (const gid of list) {
    const tile = pixelsOf(gid);
    if (!tile || !tile.w || !tile.h) continue;
    const { w, h, px } = tile;
    const d = Math.max(1, Math.min(SNOW_SIDE_DEPTH, w, h));
    const mx = Math.max(1, Math.floor(w / 2)), my = Math.max(1, Math.floor(h / 2));
    // (whether the pixels in x0..x1, y0..y1, ends excluded, are bare ground: mostly opaque, hardly any plainly snowy; a
    // tile mostly see-through there, a sprout laid over the grass, shows the ground under it)
    const bare = (x0: number, x1: number, y0: number, y1: number, most = SNOW_SNOWY_SIDE): boolean => {
      let all = 0, snowy = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const rgb = px[y * w + x];
          if (rgb < 0) continue;
          all++;
          if (table[snowLookKey(rgb)] >= SNOW_SNOWY_LOOK) snowy++;
        }
      }
      return all * 2 >= (x1 - x0) * (y1 - y0) && snowy <= most * all;
    };
    const B = SNOW_SIDE_BITS;
    // (the halves in the order of SNOW_SIDE_BITS)
    const halves: Array<[number, number, number, number]> = [
      [0, d, 0, my], [0, d, my, h], [w - d, w, 0, my], [w - d, w, my, h],
      [0, mx, 0, d], [mx, w, 0, d], [0, mx, h - d, h], [mx, w, h - d, h],
    ];
    let bits = 0;
    halves.forEach(([x0, x1, y0, y1], k) => {
      if (bare(x0, x1, y0, y1)) bits |= 1 << k;
      if (bare(x0, x1, y0, y1, SNOW_MOSTLY_BARE_SIDE)) bits |= 1 << (k + SNOW_MOSTLY_SHIFT);
    });
    if (bits & B.N1 && bits & B.W1) bits |= B.NW;
    if (bits & B.N2 && bits & B.E1) bits |= B.NE;
    if (bits & B.S1 && bits & B.W2) bits |= B.SW;
    if (bits & B.S2 && bits & B.E2) bits |= B.SE;
    out[gid] = bits >>> 0;
  }
  return out;
}

/** A colour is one of a marked tile's own ground colours when at least this share of its opaque pixels have it
 *  (snowGroundColors): the few colours plain grass is drawn in, not the odd fleck. */
export const SNOW_GROUND_SHARE = 1 / 8;
/** The most ground colours kept for a marked tile: one texel of four (snowGroundColors). */
export const SNOW_GROUND_COLORS = 4;

/**
 * The colours each marked tile's ground is drawn in, by gid: up to SNOW_GROUND_COLORS colours that each fill at least
 * SNOW_GROUND_SHARE of its opaque pixels and that the look table (snowLookTable) has plainly as the snowy ground (not a
 * path's stones). A tile not marked laid over snowy ground (a cliff's top, the grass at a tree's foot) often draws that
 * same ground as part of its art: SNOW_GLSL lays the snow on exactly those of its pixels, the colours of the marked tile
 * under it in that cell, so the snow no longer stops on the tile's straight edges and leaves a strip of grass. Leaves,
 * rocks and bark are drawn in other colours and stay bare. Each colour as snowLookKey + 1 (0: none), four to a gid,
 * `SNOW_LOOK_WIDTH` gids across, a row per that many gids (the last row partly filled).
 */
export function snowGroundColors(table: Uint8Array, gids: Iterable<number>, colorsOf: (gid: number) => Uint32Array | null): Uint32Array {
  const list = [...gids].filter((g) => Number.isInteger(g) && g > 0);
  const rows = list.length ? Math.floor(Math.max(...list) / SNOW_LOOK_WIDTH) + 1 : 0;
  const out = new Uint32Array(rows * SNOW_LOOK_WIDTH * SNOW_GROUND_COLORS);
  for (const gid of list) {
    const colors = colorsOf(gid);
    if (!colors?.length) continue;
    const counts = new Map<number, number>();
    for (const rgb of colors) {
      const key = snowLookKey(rgb);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const ground = [...counts]
      .filter(([key, n]) => n >= SNOW_GROUND_SHARE * colors.length && table[key] >= SNOW_SNOWY_LOOK)
      .sort((a, b) => b[1] - a[1] || a[0] - b[0])
      .slice(0, SNOW_GROUND_COLORS);
    ground.forEach(([key], k) => (out[gid * SNOW_GROUND_COLORS + k] = key + 1));
  }
  return out;
}

/** Where each bit of SNOW_SIDE_BITS lies on the tile's edge, in its order: x and y from -2 (left, top) to 2, the halves
 *  at -1 and 1 along their side. Flipping the tile moves these, so they say which bit a flipped one becomes. */
const SIDE_SPOTS: ReadonlyArray<readonly [number, number]> = [
  [-2, -1], [-2, 1], [2, -1], [2, 1], [-1, -2], [1, -2], [-1, 2], [1, 2], [-2, -2], [2, -2], [-2, 2], [2, 2],
];
/** The bit of SNOW_SIDE_BITS lying at (x, y) on the tile's edge (SIDE_SPOTS). */
function spotBit(x: number, y: number): number {
  for (let b = 0; b < SIDE_SPOTS.length; b++) if (SIDE_SPOTS[b][0] === x && SIDE_SPOTS[b][1] === y) return 1 << b;
  return 0;
}
let drawnSideTable: Uint16Array | null = null;
/** A tile's bare sides (snowBareSides, as the tile is unflipped) as it is drawn with the flips of `raw`: undone as the
 *  tile shader undoes them to draw it (tileTexel), across, then up and down, then the diagonal. */
function drawnSides(raw: number, bits: number): number {
  const flips = raw >>> 29;
  if (!bits || !flips) return bits;
  drawnSideTable ??= (() => {
    const t = new Uint16Array(8 * 4096);
    for (let f = 0; f < 8; f++) {
      for (let b = 0; b < 4096; b++) {
        let out = 0;
        for (const [dx, dy] of SIDE_SPOTS) {
          let x = f & 4 ? -dx : dx, y = f & 2 ? -dy : dy;
          if (f & 1) [x, y] = [y, x];
          if (b & spotBit(x, y)) out |= spotBit(dx, dy);
        }
        t[f * 4096 + b] = out;
      }
    }
    return t;
  })();
  return drawnSideTable[flips * 4096 + bits];
}

/** The flags of snowCellData's second byte (its low four bits): the cell itself stops the snow (its tile bare ground all
 *  round, or no snow in it); its tile has a side of bare ground; snow lies in it; it has a tile not marked laid over its
 *  snow, whose art the snow is cleared under. Its high four bits are the corners round it that stop the snow
 *  (SNOW_CELL_CORNER). */
export const SNOW_CELL_SELF = 1, SNOW_CELL_BARE_SIDE = 2, SNOW_CELL_SNOW = 4, SNOW_CELL_ART = 8;
/** The bits of snowCellData's second byte for the cells at its corners that stop the snow. */
export const SNOW_CELL_CORNER = { NW: 16, NE: 32, SW: 64, SE: 128 } as const;
/** Where in snowCellData's first byte each cell beside one (not at a corner) says how it stops the snow, two bits each
 *  (SNOW_STOP_*): the cell to the left, right, above and below. */
export const SNOW_STOP_SHIFT = { W: 0, E: 2, N: 4, S: 6 } as const;
/** How a cell beside one stops the snow (snowCellData's first byte, SNOW_STOP_SHIFT): not at all, along the whole side
 *  they share, or along its first half only (the top half of a side to the left or right, the left half of one above
 *  or below) or its second. */
export const SNOW_STOP_NONE = 0, SNOW_STOP_WHOLE = 1, SNOW_STOP_FIRST = 2, SNOW_STOP_SECOND = 3;
/** The bit of snowCellData's fourth byte for the cell at (dx, dy) round one (each -1, 0 or 1, not both 0). */
export function snowCellBit(dx: number, dy: number): number {
  const k = (dy + 1) * 3 + dx + 1;
  return 1 << (k < 4 ? k : k - 1);
}

/**
 * What the tile shader needs to know of each cell and the cells round it (SNOW_GLSL), worked out once when the cells
 * change instead of for every px drawn, four bytes a cell, row by row, for the cells `x0`..`x1`, `y0`..`y1` (ends
 * excluded, inside the `w` x `h` cells) into `out`:
 * - how each of the four cells beside it stops the snow (SNOW_STOP_SHIFT, SNOW_STOP_*): one with no snow, or with a
 *   marked tile bare ground all round, stops it along the whole side; one whose tile is bare ground along the side
 *   facing this one while this one's is not there (stones meeting grass: toward them the snow thins out instead of
 *   lying whole up to their straight edge; stones meeting stones, the colours keep it off both) stops it along the
 *   halves of that side where that is so. A cell past the edge of the cells does not stop it.
 * - its flags (SNOW_CELL_SELF and the others), and which of the four cells at its corners stop the snow
 *   (SNOW_CELL_CORNER): one with no snow or bare all round, or whose tile is bare at the corner facing this one while
 *   this one's is not.
 * - how much of its tile is bare ground (snowBareShares; 0 for none).
 * - which of the eight cells round it have a tile not marked laid over their snow (snowCellBit; its own is a flag).
 * `cells` is 0 where no snow lies, `tops` each cell's marked tile (raw, flips kept; 0: none), `covers` non-zero where a
 * tile not marked is laid over its snow; `sides` and `shares` by gid (snowBareSides, snowBareShares).
 */
export function snowCellData(out: Uint8Array, w: number, h: number, cells: Uint8Array, tops: Uint32Array, covers: Uint8Array | Uint32Array, sides: Uint32Array, shares: Uint8Array, x0: number, y0: number, x1: number, y1: number): void {
  // (each cell of the rect and of the ring round it worked out once, not once for each cell round it: its bare sides as
  // drawn, whether it stops the snow whatever the cell beside it, whether art is laid over it. Past the edge of the
  // cells, none of those: such a cell does not stop the snow, so no cell needs to ask where it lies)
  const pw = x1 - x0 + 2, ph = y1 - y0 + 2;
  if (cellScratch.length < pw * ph) cellScratch = new Uint32Array(pw * ph);
  const ring = cellScratch;
  for (let yy = 0; yy < ph; yy++) {
    const y = y0 - 1 + yy;
    for (let xx = 0; xx < pw; xx++) {
      const x = x0 - 1 + xx;
      let v = 0;
      if (x >= 0 && y >= 0 && x < w && y < h) {
        const i = y * w + x;
        const gid = tops[i] & GID_MASK;
        const bare = gid > 0 && gid < sides.length ? sides[gid] : 0;
        const strict = bare & SNOW_SIDES_ALL, mostly = (bare >>> SNOW_MOSTLY_SHIFT) & 255;
        v = drawnSides(tops[i], strict) | (cells[i] === 0 || strict === SNOW_SIDES_ALL ? CELL_STOPS : 0) | (covers[i] ? CELL_ART : 0) | (drawnSides(tops[i], mostly) << SNOW_MOSTLY_SHIFT);
      }
      ring[yy * pw + xx] = v;
    }
  }
  const offsets = [-pw - 1, -pw, -pw + 1, -1, 1, pw - 1, pw, pw + 1];
  const rw = x1 - x0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const p = (y - y0 + 1) * pw + x - x0 + 1;
      const own = ring[p];
      const ownDrawn = own & SNOW_SIDES_ALL;
      // (its sides bare, and its halves mostly bare too, for sand meeting sand)
      const ownMeets = ((own >>> SNOW_MOSTLY_SHIFT) & 255) | ownDrawn;
      let stops = 0, corners = 0, art = 0;
      for (let k = 0; k < 8; k++) {
        const n = ring[p + offsets[k]];
        art |= ((n >> 13) & 1) << k;
        const whole = (n & CELL_STOPS) !== 0;
        const rule = NEAR[k];
        if (rule.corner) {
          // (a corner round it whose tile is bare at the corner facing this one stops it, unless this one's is bare
          // there as well: stones meeting stones, the colours keep the snow off both)
          if (whole || (n & rule.facing[0] && !(ownMeets & rule.toward[0]))) corners |= rule.corner;
          continue;
        }
        const first = whole || (n & rule.facing[0] && !(ownMeets & rule.toward[0]));
        const second = whole || (n & rule.facing[1] && !(ownMeets & rule.toward[1]));
        const how = first && second ? SNOW_STOP_WHOLE : first ? SNOW_STOP_FIRST : second ? SNOW_STOP_SECOND : SNOW_STOP_NONE;
        stops |= how << rule.shift;
      }
      let flags = corners;
      if (own & CELL_STOPS) flags |= SNOW_CELL_SELF;
      if (own & CELL_ART) flags |= SNOW_CELL_ART;
      // (its own bare sides as drawn are some exactly when it has some; a half mostly bare counts, so the colours keep the
      // snow off its bare ground where the cell beside it no longer thins it out)
      if (ownDrawn || ownMeets) flags |= SNOW_CELL_BARE_SIDE;
      const i = y * w + x;
      if (tops[i]) flags |= SNOW_CELL_SNOW;
      const gid = tops[i] & GID_MASK;
      const o = ((y - y0) * rw + x - x0) * 4;
      out[o] = stops;
      out[o + 1] = flags;
      out[o + 2] = gid > 0 && gid < shares.length ? shares[gid] : 0;
      out[o + 3] = art;
    }
  }
}
/** snowCellData's working cells, kept between calls: a cell's bare sides as drawn, and these. */
let cellScratch = new Uint32Array(0);
const CELL_STOPS = 1 << 12, CELL_ART = 1 << 13;
// (bits 16 to 23 of a working cell: its halves mostly bare, as drawn, SNOW_MOSTLY_SHIFT)
/**
 * By the cell round one, in the order of its snowCellBit (the bit is 1 << k): for one beside it, where its stop goes in
 * the first byte (SNOW_STOP_SHIFT) and the bits (SNOW_SIDE_BITS) of its side facing the one and of the one's side
 * facing it, half by half in the same order along the side; for one at a corner, its bit in the second byte
 * (SNOW_CELL_CORNER) and the two corners' bits.
 */
const NEAR: Array<{ shift: number; corner: number; facing: number[]; toward: number[] }> = (() => {
  const B = SNOW_SIDE_BITS, C = SNOW_CELL_CORNER, S = SNOW_STOP_SHIFT;
  return [
    { shift: 0, corner: C.NW, facing: [B.SE], toward: [B.NW] },
    { shift: S.N, corner: 0, facing: [B.S1, B.S2], toward: [B.N1, B.N2] },
    { shift: 0, corner: C.NE, facing: [B.SW], toward: [B.NE] },
    { shift: S.W, corner: 0, facing: [B.E1, B.E2], toward: [B.W1, B.W2] },
    { shift: S.E, corner: 0, facing: [B.W1, B.W2], toward: [B.E1, B.E2] },
    { shift: 0, corner: C.SW, facing: [B.NE], toward: [B.SW] },
    { shift: S.S, corner: 0, facing: [B.N1, B.N2], toward: [B.S1, B.S2] },
    { shift: 0, corner: C.SE, facing: [B.NW], toward: [B.SE] },
  ];
})();

/**
 * The settled snow's patches, as SNOW_GLSL draws them (glmap/shaders.ts, snowOver; a test keeps the two the same): the
 * noise's repeat for the drifts, the clumps and the grain (world px), and how they are mixed. The client reads it to know
 * where the snow shows, for the footsteps.
 */
export const SNOW_LOOK = {
  driftPx: 1152, clumpPx: 288, grainPx: 160, clumpShift: 0.37, grainShift: 0.71,
  flecks: 0.2, soft: 0.12, detail: 0.04, a: 0.55, b: 0.45,
} as const;
/** The noise texture's size (px each way), and the field, made once. */
export const SNOW_NOISE_SIZE = 512;
let sharedNoise: Uint8Array | null = null;
export function snowNoise(): Uint8Array {
  return (sharedNoise ??= snowNoiseField(SNOW_NOISE_SIZE));
}

/** The noise at (u, v) in repeats, read smoothed and repeating as the texture is (0 to 1). */
function noiseAt(field: Uint8Array, size: number, u: number, v: number): number {
  const fx = u * size - 0.5, fy = v * size - 0.5;
  const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
  const at = (x: number, y: number) => field[(((y % size) + size) % size) * size + (((x % size) + size) % size)] / 255;
  const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx;
  const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx;
  return top + (bottom - top) * ty;
}

/** SNOW_GLSL snowEven: the share of the ground below x of A*u + B*v. */
function snowEven(x: number): number {
  const { a, b } = SNOW_LOOK;
  if (x < b) return (x * x) / (2 * a * b);
  if (x < a) return (x - b * 0.5) / a;
  const r = 1 - x;
  return 1 - (r * r) / (2 * a * b);
}

/** Whether the settled snow (`cover` 0 to 1: the share of the ground it covers, as the renderer's uSnow) shows at world
 *  px (x, y) on ground it may lie on, as SNOW_GLSL decides it (more than half there; the tile's own brightness, which
 *  moves its edge a few px, left out). */
export function snowShowsAt(x: number, y: number, cover: number, field: Uint8Array = snowNoise(), size = SNOW_NOISE_SIZE): boolean {
  if (cover <= 0) return false;
  const L = SNOW_LOOK;
  const drift = noiseAt(field, size, x / L.driftPx, y / L.driftPx);
  const clump = noiseAt(field, size, x / L.clumpPx + L.clumpShift, y / L.clumpPx + L.clumpShift);
  const grain = noiseAt(field, size, x / L.grainPx + L.grainShift, y / L.grainPx + L.grainShift);
  const n = snowEven(L.a * drift + L.b * clump) * (1 - L.flecks) + grain * L.flecks;
  const pad = L.soft * 0.5 + L.detail * 0.7;
  return n < cover * (1 + 2 * pad) - pad;
}

/** The patches' noise: `size` x `size`, repeating seamlessly, smooth, its values spread evenly over 0 to 255 (so a snow
 * level covers that share of the ground). Five octaves of value noise, so the patches have ragged edges. */
export function snowNoiseField(size = 512, seed = 7): Uint8Array {
  let s = seed;
  const random = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const field = new Float32Array(size * size);
  for (const [cells, amp] of [[8, 1], [16, 0.6], [32, 0.4], [64, 0.25], [128, 0.12]] as const) {
    const lattice = Float32Array.from({ length: cells * cells }, random);
    const at = (x: number, y: number) => lattice[(y % cells) * cells + (x % cells)];
    const cell = size / cells;
    for (let y = 0; y < size; y++) {
      const gy = y / cell, y0 = Math.floor(gy), ty = gy - y0, sy = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < size; x++) {
        const gx = x / cell, x0 = Math.floor(gx), tx = gx - x0, sx = tx * tx * (3 - 2 * tx);
        const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
        const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
        field[y * size + x] += amp * (top + (bottom - top) * sy);
      }
    }
  }
  // spread evenly: each value becomes its rank, by a fine histogram (fast, unlike a sort)
  let lo = Infinity, hi = -Infinity;
  for (const v of field) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const BINS = 65536, scale = (BINS - 1) / Math.max(1e-9, hi - lo);
  const below = new Uint32Array(BINS + 1);
  for (const v of field) below[Math.floor((v - lo) * scale) + 1]++;
  for (let i = 1; i <= BINS; i++) below[i] += below[i - 1];
  const out = new Uint8Array(size * size);
  for (let i = 0; i < field.length; i++) out[i] = Math.min(255, Math.floor((below[Math.floor((field[i] - lo) * scale)] / field.length) * 256));
  return out;
}
