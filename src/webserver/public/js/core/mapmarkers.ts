import { config } from "../web/global.js";
import { iconColor } from "./gamelooks.js";
import { getCachedImage } from "./images.js";

export interface MapMarker {
  kind: string;
  x: number;
  y: number;
  name?: string | null;
  /** A raid, or the way in or out of one: its swirl has the raids' color. */
  raid?: boolean;
}

/** The kinds of marker the maps show by a pin. */
const PINNED = new Set(["house", "cave", "inn", "merchant"]);
/** The kinds shown some other way than by a pin: a dungeon, and the entrance and the exit of one, is a swirl (mapswirl.ts). */
const UNPINNED = new Set(["dungeon", "entrance", "exit"]);
export const markerPinColor = (kind: string): string => iconColor(kind);

/** Where the picture of a house on the world map is fetched from. */
export function housePictureUrl(): string {
  const base = (window as any).__assetServerUrl || config.ASSET_SERVER_URL;
  return `${base}/icon?name=house`;
}

const mapNameOf = (name: unknown) => String(name ?? "").replaceAll(".json", "");
const spot = (x: number, y: number) => `${Math.round(x)},${Math.round(y)}`;

let heldMap = "";
let version = 0;
/** Raised each time the server sends markers: what was worked out from the last ones is out of date. */
export const markersVersion = (): number => version;
interface Held { byKind: Map<string, MapMarker[]>; bySpot: Map<string, MapMarker> }
/** The markers held, by map: of the map the player is on, and of the world round it while the world map shows that. */
const maps = new Map<string, Held>();
const NONE: MapMarker[] = [];

/** The server sent what a map marks. A kind the maps do not show is left out. */
export function setMapMarkers(data: any): void {
  const name = mapNameOf(data?.map), byKind: Held["byKind"] = new Map(), bySpot: Held["bySpot"] = new Map();
  if (name !== heldMap) {
    heldMap = name;
    maps.clear();
  }
  maps.set(name, { byKind, bySpot });
  version++;
  for (const marker of Array.isArray(data?.markers) ? data.markers : []) {
    const x = Number(marker?.x), y = Number(marker?.y);
    if (!(PINNED.has(marker?.kind) || UNPINNED.has(marker?.kind)) || !Number.isFinite(x) || !Number.isFinite(y)) continue;
    const kept: MapMarker = { kind: marker.kind, x, y, name: marker.name ?? null, raid: marker.raid === true };
    if (!byKind.has(kept.kind)) byKind.set(kept.kind, []);
    byKind.get(kept.kind)!.push(kept);
    bySpot.set(`${kept.kind}:${spot(x, y)}`, kept);
  }
  if (byKind.has("house")) getCachedImage(housePictureUrl());
}

/** The markers held of `map`: those of a map the player has since left are not drawn. */
const held = (map: unknown): Held | undefined => maps.get(mapNameOf(map) || heldMap);

/** The markers of one kind on `map`. The list is the one held: it is not to be changed. */
export function markersOfKind(kind: string, map: unknown): MapMarker[] {
  return held(map)?.byKind.get(kind) ?? NONE;
}

/** The marker of a kind at a spot (map px) of `map`, when there is one. */
export function markerAt(kind: string, x: number, y: number, map: unknown): MapMarker | undefined {
  return held(map)?.bySpot.get(`${kind}:${spot(x, y)}`);
}
