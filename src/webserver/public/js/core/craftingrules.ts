// The rules of the crafting window and the stations on the map (crafting.ts draws them). No imports, so the tests load it
// alone.

export interface StationSpot { x: number; y: number; station: string }
/** How easy a recipe is to the player: what their skill is likely to gain from it. */
export type RecipeColor = "orange" | "yellow" | "green" | "gray";
export interface OfferedRecipe {
  id: number;
  name: string;
  station: string;
  materials: Array<{ item: string; quantity: number }>;
  result_item: string;
  result_quantity: number;
  tools: string[];
  /** The tools of it the player does not hold. */
  missingTools: string[];
  /** Its profession's name, or null for a recipe of none: those have no color. */
  profession: string | null;
  color: RecipeColor | null;
  required_skill: number;
  /** The least character level, and whether the player is under it. */
  level?: number;
  underLevel?: boolean;
  craft_ms: number;
  /** How many of each material the player holds that a craft may use. */
  have: number[];
  canMake: boolean;
  /** How the item it makes looks. */
  iconUrl?: string | null;
  quality?: string;
}
export interface RecipeRow {
  id: number;
  name: string;
  iconUrl: string | null;
  quality: string;
  makes: string;
  /** How many one craft makes. */
  count: number;
  materials: Array<{ item: string; have: number; need: number; short: boolean }>;
  tools: Array<{ item: string; missing: boolean }>;
  profession: string | null;
  color: RecipeColor | null;
  skill: number;
  /** The character level it needs, or null when any will do. */
  level: { text: string; short: boolean } | null;
  /** How long one craft takes. */
  seconds: number;
  /** Where it is made: "" for anywhere. */
  station: string;
  canMake: boolean;
  /** The most crafts the materials held are enough for. */
  most: number;
}

/** What is being made, as the server tells it (CRAFT_PROGRESS): `done` of `count` so far. */
export interface CraftProgress { recipeId: number; done: number; count: number; ms: number; active: boolean }

/** How big a station is drawn (px), standing on its foot. */
export interface Box { width: number; height: number }

/** The height of a station whose size is not known. */
const PLAIN_SIZE = 32;

/** A station's box: its size is its height, and the width keeps the picture's shape. Square until there is a picture. */
export function stationBox(size: number | undefined, pictureWidth: number, pictureHeight: number): Box {
  const height = size && size > 0 ? size : PLAIN_SIZE;
  return { width: pictureWidth > 0 && pictureHeight > 0 ? (height * pictureWidth) / pictureHeight : height, height };
}

/** The station drawn under a point of the world (a click), if any: the one in front, when they overlap. */
export function stationAt(stations: StationSpot[], boxOf: (station: string) => Box, worldX: number, worldY: number, slop = 0): StationSpot | null {
  let front: StationSpot | null = null;
  for (const spot of stations) {
    const { width, height } = boxOf(spot.station);
    const hit = Math.abs(worldX - spot.x) <= width / 2 + slop && worldY >= spot.y - height - slop && worldY <= spot.y + slop;
    if (hit && (!front || spot.y > front.y)) front = spot;
  }
  return front;
}

/** The station nearest a point, within `radius`. */
export function nearestStation(stations: StationSpot[], x: number, y: number, radius: number): StationSpot | null {
  let found: StationSpot | null = null;
  let best = Infinity;
  for (const spot of stations) {
    const distance = Math.hypot(spot.x - x, spot.y - y);
    if (distance <= radius && distance < best) {
      best = distance;
      found = spot;
    }
  }
  return found;
}

/** What opening a station sends. */
export function openRequest(spot: StationSpot): { type: "CRAFT_OPEN"; data: { station: string } } {
  return { type: "CRAFT_OPEN", data: { station: spot.station } };
}

/** The recipes as the window lists them: each material with what is held of what is needed. */
export function offeredRows(recipes: OfferedRecipe[]): RecipeRow[] {
  return (Array.isArray(recipes) ? recipes : []).map((recipe) => {
    const materials = recipe.materials.map((m, i) => {
      const have = Math.max(0, Math.trunc(Number(recipe.have?.[i]) || 0));
      return { item: m.item, have, need: m.quantity, short: have < m.quantity };
    });
    const most = materials.length === 0 ? 0 : Math.min(...materials.map((m) => Math.floor(m.have / Math.max(1, m.need))));
    const missing = new Set(recipe.missingTools);
    return {
      id: recipe.id, name: recipe.name, makes: recipe.result_item, count: recipe.result_quantity, materials,
      iconUrl: recipe.iconUrl ?? null, quality: recipe.quality ?? "common",
      tools: recipe.tools.map((item) => ({ item, missing: missing.has(item) })),
      profession: recipe.profession, color: recipe.color, skill: recipe.required_skill,
      level: recipe.level ? { text: `Requires level ${recipe.level}`, short: !!recipe.underLevel } : null, seconds: recipe.craft_ms / 1000, station: recipe.station,
      canMake: !!recipe.canMake, most,
    };
  });
}

/** Recipes by profession, in the order of the skill they need; those of no profession come last. */
export function recipeGroups<T extends Pick<OfferedRecipe, "name" | "profession" | "required_skill">>(recipes: T[]): Array<{ profession: string | null; recipes: T[] }> {
  const groups = new Map<string | null, T[]>();
  for (const recipe of recipes) groups.set(recipe.profession, [...(groups.get(recipe.profession) ?? []), recipe]);
  return [...groups]
    .sort(([a], [b]) => (a === null ? 1 : b === null ? -1 : a.localeCompare(b)))
    .map(([profession, list]) => ({ profession, recipes: list.sort((a, b) => a.required_skill - b.required_skill || a.name.localeCompare(b.name)) }));
}

/** What the row of a recipe says while it is being made, or null when it is not. */
export function progressOf(progress: CraftProgress | null, recipeId: number): { text: string } | null {
  if (!progress?.active || progress.recipeId !== recipeId) return null;
  return { text: progress.count > 1 ? `${progress.done} of ${progress.count}` : "Making" };
}

/** How many to make, as typed: a whole number from 1 to `most`. */
export function clampCount(value: unknown, most: number): number {
  const count = Math.floor(Number(value));
  if (!Number.isFinite(count) || count < 1) return 1;
  return Math.min(most, count);
}

/** What making a recipe sends. */
export function makeRequest(recipeId: number, count: number, station: string): { type: "CRAFT_MAKE"; data: { recipeId: number; count: number; station: string } } {
  return { type: "CRAFT_MAKE", data: { recipeId, count, station } };
}
