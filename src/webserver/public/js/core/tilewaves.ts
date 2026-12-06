import { tilesetKey } from "./tilesounds.js";

/** "sway" moves the whole tile (canopies move as one); "bend" keeps the tile's foot still and moves its top (grass, reeds). */
export type WaveStyle = "sway" | "bend";
/** How a tile waves: its style and its strength (10 to 100). */
export interface TileWave { style: WaveStyle; strength: number }
/** tileset key -> tile id (as text) -> how it waves */
export type TileWaveList = Record<string, Record<string, TileWave>>;

/** The low 24 bits of a remap entry hold the atlas cell + 1; the wave sits above them. */
export const WAVE_SHIFT = 24;
export const WAVE_CELL_MASK = 0x7fffff; // (bit 23 marks a tile snow settles on: snowcover.ts SNOW_BIT)
/** Above WAVE_SHIFT: bit 7 is the style (1 = bend), bits 0-6 the strength (0 = still). */
const BEND_BIT = 0x80;

let list: TileWaveList = {};
let listRev = 0;
const listeners = new Set<(list: TileWaveList) => void>();

/** The list as this client has it. */
export function getTileWaves(): TileWaveList {
  return list;
}

/** Bumped each time the list changes, so the map renderer knows to rebuild its wave bits. */
export function tileWavesRevision(): number {
  return listRev;
}

/** Take the list the server sent (TILE_WAVES). */
export function setTileWaves(data: unknown): void {
  list = data && typeof data === "object" ? (data as TileWaveList) : {};
  listRev++;
  for (const listen of listeners) listen(list);
}

/** Be told each time the list changes (the map editor redraws its Wave tab). Returns how to stop. */
export function onTileWaves(listen: (list: TileWaveList) => void): () => void {
  listeners.add(listen);
  return () => listeners.delete(listen);
}

function packWave(style: unknown, strength: unknown): number {
  const s = Math.round(Number(strength));
  if (!Number.isFinite(s) || s <= 0) return 0;
  return (String(style).toLowerCase() === "bend" ? BEND_BIT : 0) | Math.min(100, s);
}

/** A tile's Tiled properties: `wave` (strength, 10 to 100, or true for 50) and `wave_style` ("sway" or "bend"). */
function tiledWave(tile: any): number {
  const props: any[] = Array.isArray(tile?.properties) ? tile.properties : [];
  const strength = props.find((p) => p?.name === "wave")?.value;
  if (strength === undefined || strength === false) return 0;
  const style = props.find((p) => p?.name === "wave_style")?.value ?? "sway";
  return packWave(style, strength === true ? 50 : strength);
}

/**
 * Wave bits for each tile of a map's tilesets (gid -> bits, already shifted to WAVE_SHIFT).
 * What the map editor saved wins; a tile it never set falls back to the tileset's own Tiled property.
 */
export function waveBitsFor(tilesets: any[] | null | undefined): Map<number, number> {
  const bits = new Map<number, number>();
  for (const ts of tilesets ?? []) {
    const first = Number(ts?.firstgid) || 0;
    if (Array.isArray(ts?.tiles)) {
      for (const tile of ts.tiles) {
        const b = tiledWave(tile);
        if (b) bits.set(first + Number(tile.id), b << WAVE_SHIFT >>> 0);
      }
    }
    for (const [id, wave] of Object.entries(list[tilesetKey(ts)] ?? {})) {
      const b = packWave(wave?.style, wave?.strength);
      const gid = first + Number(id);
      if (b) bits.set(gid, b << WAVE_SHIFT >>> 0);
      else bits.delete(gid);
    }
  }
  return bits;
}

/** Wind (mph) at which waving tiles move in full: the seeded thunderstorm's. */
const WAVE_WIND_FULL = 25;
/** How hard waving tiles move (the shader's uWind), from the wind alone: 0 in still air, so nothing waves,
 * 1 at WAVE_WIND_FULL, and up to 1.3 in a storm's gusts. It climbs fast at first, so a light wind (rain's 6 mph:
 * 0.42) still stirs the leaves, and a storm sets them going hard. */
export function waveWind(mph: number, gust: number): number {
  const speed = Math.max(0, Number(mph) || 0) * (1 + 0.5 * Math.max(0, Math.min(1, gust)));
  return Math.min(1.3, Math.pow(speed / WAVE_WIND_FULL, 0.6));
}
