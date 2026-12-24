// The houses of a map as its towns: zoomed out, the world map draws one pin for a town in place of a picture for each of
// its houses, which would lie on top of each other.

export interface TownSpot { px: number; py: number }
export interface Town<T extends TownSpot> {
  houses: T[];
  /** The middle of its houses, in tiles. */
  x: number;
  y: number;
  /** How far apart its houses stand, in tiles: half of them have a neighbor closer than this. */
  apart: number;
}

/** Houses no further apart than this are of one town (tiles). */
export const TOWN_GAP = 40;

/** The towns of a map: every house is in one, a house on its own in a town of one. */
export function townsOf<T extends TownSpot>(houses: readonly T[], gap = TOWN_GAP): Town<T>[] {
  // Looked up by square, so a map of a thousand houses is not gone through a thousand times.
  const squares = new Map<string, number[]>();
  const square = (v: number) => Math.floor(v / gap);
  houses.forEach((house, i) => {
    const key = `${square(house.px)},${square(house.py)}`, list = squares.get(key);
    if (list) list.push(i);
    else squares.set(key, [i]);
  });
  const near = (i: number): Array<{ i: number; far: number }> => {
    const house = houses[i], out: Array<{ i: number; far: number }> = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      for (const j of squares.get(`${square(house.px) + dx},${square(house.py) + dy}`) ?? []) {
        const far = Math.hypot(houses[j].px - house.px, houses[j].py - house.py);
        if (j !== i && far <= gap) out.push({ i: j, far });
      }
    }
    return out;
  };
  const seen = new Set<number>(), towns: Town<T>[] = [];
  for (let first = 0; first < houses.length; first++) {
    if (seen.has(first)) continue;
    seen.add(first);
    const members = [first], closest: number[] = [];
    for (let k = 0; k < members.length; k++) {
      const by = near(members[k]);
      closest.push(by.length ? Math.min(...by.map((n) => n.far)) : gap);
      for (const { i } of by) if (!seen.has(i)) { seen.add(i); members.push(i); }
    }
    const its = members.map((i) => houses[i]);
    towns.push({
      houses: its,
      x: its.reduce((total, h) => total + h.px, 0) / its.length,
      y: its.reduce((total, h) => total + h.py, 0) / its.length,
      apart: closest.sort((a, b) => a - b)[Math.floor(closest.length / 2)],
    });
  }
  return towns;
}

/** How big round a town's pin is (px): a lone house the smallest, a city the biggest. */
export const townPinRadius = (houses: number): number => (houses >= 40 ? 11 : houses >= 12 ? 9.5 : houses > 1 ? 7.5 : 6.5);

/** Whether a town is drawn house by house: `tall` is how big a house's picture is (screen px), `zoom` the screen px a tile takes. */
export const showsHouses = (apart: number, zoom: number, tall: number): boolean => apart * zoom >= tall * 1.1;
