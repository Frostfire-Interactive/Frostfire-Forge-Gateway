/** A map as its images are asked for: its name, and its width in tiles. */
type Baked = { name?: unknown; width?: unknown } | null | undefined;
type State = "idle" | "loading" | "ready" | "missing";
/** The baked images held: the map the player is on, and the world round it while the world map shows that. */
const images = new Map<string, { image: HTMLImageElement | null; state: State; scale: number }>();
const IMAGES_KEPT = 3;

const nameOf = (map: Baked): string => String(map?.name ?? "").replace(/\.json$/i, "");

function scaleOf(img: HTMLImageElement, map: Baked): number {
  const tiles = Number(map?.width) || 0;
  const ratio = img.naturalWidth > 0 ? tiles / img.naturalWidth : 1, whole = Math.round(ratio);
  return whole >= 2 && Math.abs(ratio - whole) < 0.01 ? whole : 1;
}

export const DETAIL_TILES = 1024;
const DETAIL_KEEP = 24;
const detail = new Map<string, { img: HTMLImageElement; ready: boolean }>();
export function mapDetailPiece(rx: number, ry: number, map: Baked = window.mapData): HTMLImageElement | null {
  const name = nameOf(map), key = `${name}:${rx},${ry}`;
  let piece = detail.get(key);
  if (!piece) {
    const img = new Image();
    piece = { img, ready: false };
    const made = piece;
    img.crossOrigin = "anonymous";
    img.onload = () => { made.ready = true; };
    img.src = `${(window as any).__assetServerUrl || ""}/worldmap?name=${encodeURIComponent(name)}&rx=${rx}&ry=${ry}`;
    detail.set(key, piece);
    if (detail.size > DETAIL_KEEP) { const oldest = detail.keys().next().value; if (oldest !== undefined) detail.delete(oldest); }
  }
  return piece.ready ? piece.img : null;
}

let sharp: HTMLImageElement | null = null;
let sharpOf = "";
/** A picture that did not load (its server was away, say) is asked for again this much later. */
const RETRY_MS = 4000;
/** A map's sharp image, several px a tile from its tiles' own art; null while it loads and for a map without one (a world has its pieces). */
export function sharpMap(map: Baked = window.mapData): HTMLImageElement | null {
  const name = nameOf(map);
  if (name && name !== sharpOf) {
    sharpOf = name;
    sharp = null;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => { if (sharpOf === name) sharp = img; };
    img.onerror = () => { setTimeout(() => { if (sharpOf === name && !sharp) sharpOf = ""; }, RETRY_MS); };
    img.src = `${(window as any).__assetServerUrl || ""}/worldmap?name=${encodeURIComponent(name)}&sharp=1`;
  }
  return sharpOf === name ? sharp : null;
}

/** The baked image of a map (the player's, unless another is given), null while it loads or when the server has none (`state` says which). */
export function bakedMap(map: Baked = window.mapData): { image: HTMLImageElement | null; state: State; map: string; scale: number } {
  const name = nameOf(map);
  if (!name) return { image: null, state: "idle", map: name, scale: 1 };
  let held = images.get(name);
  if (held) images.delete(name); // put back as the one used last
  else {
    const made: { image: HTMLImageElement | null; state: State; scale: number } = (held = { image: null, state: "loading", scale: 1 });
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => { made.image = img; made.scale = scaleOf(img, map); made.state = "ready"; };
    img.onerror = () => {
      made.state = "missing";
      setTimeout(() => { if (images.get(name) === made) images.delete(name); }, RETRY_MS);
    };
    img.src = `${(window as any).__assetServerUrl || ""}/worldmap?name=${encodeURIComponent(name)}`;
  }
  images.set(name, held);
  if (images.size > IMAGES_KEPT) images.delete(images.keys().next().value!);
  return { image: held.image, state: held.state, map: name, scale: held.scale };
}
