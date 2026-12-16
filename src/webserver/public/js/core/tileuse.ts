// The tiles players use for activities (ACTIVITY_TILES): which are marked, and what is done at a point of the map. Sent at
// login and after every save that changes them. No imports, so the tests load it alone.

export interface TileActivity {
  name: string;
  verb: string;
  /** px: how far off it is still done. */
  reach: number;
  /** It is done with a line: a bobber floats on its tiles. */
  line: boolean;
}

/** tileset key -> tile id -> the activities done on it. */
let tiles = new Map<string, Map<number, number[]>>();
let activities = new Map<number, TileActivity>();
let revision = 0;

const entries = (held: any): Array<[string, any]> => (held && typeof held === "object" && !Array.isArray(held) ? Object.entries(held) : []);

export function setActivityTiles(data: any): void {
  activities = new Map(entries(data?.activities).map(([id, one]) => [Number(id), { name: String(one?.name ?? ""), verb: String(one?.verb ?? ""), reach: Number(one?.reach) || 0, line: one?.line === true }]));
  tiles = new Map(entries(data?.tilesets).map(([key, marked]) => [
    key.toLowerCase(),
    new Map(entries(marked).map(([id, ids]): [number, number[]] => [Number(id), (Array.isArray(ids) ? ids.map(Number) : []).filter((one) => activities.has(one))])),
  ]));
  revision++;
}

/** Goes up with every change, so what is worked out from the tiles can be kept until then. */
export const tilesRevision = (): number => revision;

export const activityOf = (id: number): TileActivity | undefined => activities.get(id);

/** What is done on the tiles of a map, by the numbers its layers hold. `lines`: only what is done with a line. */
export function marksOn(tilesets: ReadonlyArray<{ key: string; firstgid: number }>, lines = false): Map<number, number[]> {
  const marks = new Map<number, number[]>();
  for (const { key, firstgid } of tilesets) {
    for (const [id, all] of tiles.get(key) ?? []) {
      const done = lines ? all.filter((one) => activities.get(one)!.line) : all;
      if (done.length) marks.set(firstgid + id, done);
    }
  }
  return marks;
}

/** What is done at a point, given the tiles there, the topmost first: each activity once. */
export function activitiesAt(marks: ReadonlyMap<number, number[]>, gidsTopFirst: readonly number[]): number[] {
  return [...new Set(gidsTopFirst.flatMap((gid) => marks.get(gid) ?? []))];
}

/** The shortest a reel takes (s), as the server says it in ms. */
export const shortestReel = (ms: unknown): number => (typeof ms === "number" && ms >= 0 ? ms / 1000 : 1.2);

/** Those that can be done from `distance` px away. */
export const inReach = (ids: readonly number[], distance: number): number[] => ids.filter((id) => distance <= (activities.get(id)?.reach ?? -1));

/** What is sent back when the player picks one of several things to do (TILE_CHOICES), asked about a tile or a dead creature. */
export function choiceReply(asked: { x?: number; y?: number; creature?: number }, activity: number): { type: string; data: Record<string, unknown> } {
  return asked.creature === undefined
    ? { type: "TILE_USE", data: { x: asked.x, y: asked.y, activity } }
    : { type: "BODY_USE", data: { id: asked.creature, activity } };
}
