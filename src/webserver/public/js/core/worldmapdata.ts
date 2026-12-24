// What the server says of the world map of the map the player is on (WORLD_MAP): the places it names, and the picture an
// admin uploaded for it, drawn in place of the map's own tiles.

export type PlaceSize = "large" | "medium" | "small";
/** A named place, in map px. */
export interface MapPlaceName { name: string; x: number; y: number; size: PlaceSize }

interface SpriteSource { name?: string; imageUrl: string; templateUrl?: string | null }
/** A boss of a dungeon: where it stands (map px), whether it is dead, and what its head is drawn from. */
export interface BossMark { name: string; x: number; y: number; dead: boolean; sprite: { type: string; head: any; helmet: any; body: SpriteSource | null } | null }

const mapName = (map: unknown) => String(map ?? "").replace(/\.json$/i, "");

interface Held { places: MapPlaceName[]; zones: boolean; picture: string | null; parent: string | null; bosses: BossMark[] }
/** By map: the one the player is on. */
const maps = new Map<string, Held>();
let heldMap = "";
let image: { url: string; img: HTMLImageElement; state: "loading" | "ready" | "missing" } | null = null;
let version = 0;

export function setWorldMap(data: any): void {
  const map = mapName(data?.map);
  if (map !== heldMap) {
    heldMap = map;
    maps.clear();
  }
  maps.set(map, {
    places: (Array.isArray(data?.places) ? data.places : [])
      .filter((place: any) => typeof place?.name === "string" && place.name && Number.isFinite(place.x) && Number.isFinite(place.y))
      .map(({ name, x, y, size }: any) => ({ name, x, y, size: size === "large" || size === "small" ? size : "medium" })),
    zones: data?.zones !== false,
    picture: data?.picture?.version ? `/worldmap-picture?name=${encodeURIComponent(map)}&v=${encodeURIComponent(String(data.picture.version))}` : null,
    parent: typeof data?.parent === "string" && data.parent ? mapName(data.parent) : null,
    bosses: (Array.isArray(data?.bosses) ? data.bosses : [])
      .filter((boss: any) => Number.isFinite(boss?.x) && Number.isFinite(boss?.y))
      .map(({ name, x, y, dead, sprite }: any) => ({ name: String(name ?? ""), x, y, dead: dead === true, sprite: sprite ?? null })),
  });
  version++;
}

/** Changes when the places do. */
export const worldMapVersion = (): number => version;

/** The places named on a map. */
export const namedPlaces = (map: string): MapPlaceName[] => maps.get(mapName(map))?.places ?? [];

/** The world a dungeon is in, or null: a map that is in none. */
export const parentMapOf = (map: string): string | null => maps.get(mapName(map))?.parent ?? null;

/** The bosses of a map: a dungeon's. */
export const bossesOf = (map: string): BossMark[] => maps.get(mapName(map))?.bosses ?? [];

/** Whether the names and borders of a map's zones are drawn: an uploaded picture may have its own. */
export const zonesDrawn = (map: string): boolean => maps.get(mapName(map))?.zones ?? true;

/** The picture uploaded for a map, loaded when it is first asked for. "none": it has none, or it could not be loaded, and the map's own tiles are drawn. */
export function uploadedPicture(map: string): { state: "none" | "loading" } | { state: "ready"; image: HTMLImageElement } {
  const picture = maps.get(mapName(map))?.picture;
  if (!picture) return { state: "none" };
  const url = `${(window as any).__assetServerUrl || ""}${picture}`;
  if (image?.url !== url) {
    const img = new Image(), entry = { url, img, state: "loading" as "loading" | "ready" | "missing" };
    image = entry;
    img.crossOrigin = "anonymous";
    img.onload = () => { entry.state = "ready"; };
    img.onerror = () => { entry.state = "missing"; };
    img.src = url;
  }
  return image.state === "ready" ? { state: "ready", image: image.img } : { state: image.state === "missing" ? "none" : "loading" };
}

/** Whether a picture has the shape of its map, to a hundredth: another shape is stretched. */
export function pictureFits(picture: { width: number; height: number }, map: { width: number; height: number }): boolean {
  return Math.abs((picture.width / picture.height) / (map.width / map.height) - 1) <= 0.01;
}
