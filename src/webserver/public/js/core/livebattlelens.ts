/** How the live battle's map lies in its box, and where its players are between two looks at them. No DOM here, so the tests can read it. */

/** The spot of the map (px of the world) in the middle of the box, and how many px of the screen one px of the world is. */
export interface Lens { x: number; y: number; scale: number }
export interface Size { width: number; height: number }
export interface Point { x: number; y: number }
export interface Mover { name: string; from: Point; to: Point }

/** How much closer than the whole map the nearest look is, and the most px of the screen a px of the world may be. */
const NEAREST = 16, CLOSEST = 1;
/** Farther than this between two looks (px of the world) and a player was taken there: they do not glide across the map. */
const TAKEN = 700;

export const wholeScale = (box: Size, map: Size): number => Math.min(box.width / map.width, box.height / map.height);
export const wholeMap = (box: Size, map: Size): Lens => ({ x: map.width / 2, y: map.height / 2, scale: wholeScale(box, map) });

/** The nearest lens that is allowed: no smaller than the whole map, and nothing beside the map as long as it fills the box. */
export function kept(lens: Lens, box: Size, map: Size): Lens {
  const least = wholeScale(box, map), scale = Math.min(Math.max(lens.scale, least), Math.max(least, Math.min(least * NEAREST, CLOSEST)));
  const along = (at: number, room: number, whole: number) => { const half = room / scale / 2; return half * 2 >= whole ? whole / 2 : Math.max(half, Math.min(whole - half, at)); };
  return { x: along(lens.x, box.width, map.width), y: along(lens.y, box.height, map.height), scale };
}

export const onScreen = (lens: Lens, box: Size, at: Point): Point => ({ x: (at.x - lens.x) * lens.scale + box.width / 2, y: (at.y - lens.y) * lens.scale + box.height / 2 });
export const onMap = (lens: Lens, box: Size, at: Point): Point => ({ x: (at.x - box.width / 2) / lens.scale + lens.x, y: (at.y - box.height / 2) / lens.scale + lens.y });

/** Closer or farther by `factor`, with the spot under the pointer staying there. */
export function zoomed(lens: Lens, box: Size, map: Size, pointer: Point, factor: number): Lens {
  const spot = onMap(lens, box, pointer), { scale } = kept({ ...lens, scale: lens.scale * factor }, box, map);
  return kept({ x: spot.x - (pointer.x - box.width / 2) / scale, y: spot.y - (pointer.y - box.height / 2) / scale, scale }, box, map);
}

/** Where a player is `part` (0 to 1) of the way from the last look to this one. */
export function glide({ from, to }: Mover, part: number): Point {
  if (part >= 1 || Math.hypot(to.x - from.x, to.y - from.y) > TAKEN) return to;
  return { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part };
}

/** What is nearest to a spot of the screen, no farther than `reach`. */
export function nearest<T extends { at: Point }>(marks: readonly T[], spot: Point, reach: number): T | null {
  let best: T | null = null, least = reach;
  for (const mark of marks) {
    const away = Math.hypot(mark.at.x - spot.x, mark.at.y - spot.y);
    if (away <= least) [best, least] = [mark, away];
  }
  return best;
}
