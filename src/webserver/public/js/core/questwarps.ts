/** A warp as the quest markers read it: where it stands, and where on its map it comes out. */
export interface QuestWarp {
  map: string;
  /** The middle of the warp on this map, in pixels. */
  at: { x: number; y: number };
  /** Where it comes out on `map`, in pixels. */
  out: { x: number; y: number };
  /** The part of that map's open ground it comes out in, as the server tells it (its modules/walkparts.ts). */
  part?: number;
}

/** A place on another map a quest sends the player to; without a point it is the whole map. */
export interface FarPlace {
  map: string;
  x: number | null;
  y: number | null;
  /** The part of its map's open ground it is in. */
  part?: number;
}

/**
 * The warps to mark toward `places`, one for each map they are on: the one that comes out nearest to a place there, so a
 * map with many ways to the same map is not marked at them all. One that comes out where no ground leads on to the place,
 * such as on an island, is only marked when there is no other. For a place that is a whole map, the warp nearest to
 * the player (`from`).
 */
export function warpsToMark(warps: readonly QuestWarp[], places: readonly FarPlace[], from: { x: number; y: number } | null): Array<{ x: number; y: number }> {
  const marked: Array<{ x: number; y: number }> = [];
  for (const map of new Set(places.map((place) => place.map))) {
    const points = places.filter((place) => place.map === map && place.x !== null && place.y !== null);
    /** How far the warp comes out from the nearest place it leads to. */
    const farOf = (warp: QuestWarp, joined: boolean) => Math.min(...points
      .filter((place) => !joined || place.part === undefined || warp.part === undefined || place.part === warp.part)
      .map((place) => Math.hypot(Number(place.x) - warp.out.x, Number(place.y) - warp.out.y)));
    const leads = warps.some((warp) => warp.map === map && farOf(warp, true) < Infinity);
    let best: QuestWarp | null = null, least = Infinity;
    for (const warp of warps) {
      if (warp.map !== map) continue;
      const far = points.length
        ? farOf(warp, leads)
        : from ? Math.hypot(warp.at.x - from.x, warp.at.y - from.y) : 0;
      if (best && !(far < least)) continue;
      best = warp;
      least = far;
    }
    if (best) marked.push(best.at);
  }
  return marked;
}
