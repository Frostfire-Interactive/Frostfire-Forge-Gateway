// Chests are solid, as the engine has them (its systems/chestblock.ts): a step onto a chest's base is blocked. The
// local player's walk (selfpredict.ts) tests it so it stops where the engine stops it, not a round trip later.

/** A chest's base, from its foot (x, y): 32 px wide and 16 px deep, the bottom of its 44 px icon. */
const BASE_HALF_WIDTH = 16;
const BASE_DEPTH = 16;
/** The player's box as the engine's tile check has it: x ± 12, from y down to y + 20. */
const PLAYER_HALF_WIDTH = 12;
const PLAYER_DEPTH = 20;

export type Point = { x: number; y: number };

function onBase(chest: Point, at: Point): boolean {
  return at.x + PLAYER_HALF_WIDTH > chest.x - BASE_HALF_WIDTH && at.x - PLAYER_HALF_WIDTH < chest.x + BASE_HALF_WIDTH
    && at.y + PLAYER_DEPTH > chest.y - BASE_DEPTH && at.y < chest.y;
}

/** Whether a step from `from` to `to` walks onto a chest. A player already on one (it dropped on them) can walk off. */
export function chestBlocksStep(chests: readonly Point[], from: Point, to: Point): boolean {
  return chests.some((chest) => onBase(chest, to) && !onBase(chest, from));
}

const bareMap = (name: unknown): string => String(name ?? "").toLowerCase().replace(/\.json$/, "");

/** The chests the client knows of on a map (LOOT_CHEST_SPAWN), as points: one with no map is taken as on this one. */
export function chestsOn(chests: ReadonlyArray<{ x?: unknown; y?: unknown; map?: unknown }> | null | undefined, map: unknown): Point[] {
  const here = bareMap(map);
  const points: Point[] = [];
  for (const chest of chests ?? []) {
    const x = Number(chest?.x);
    const y = Number(chest?.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    if (chest.map !== undefined && chest.map !== null && bareMap(chest.map) !== here) continue;
    points.push({ x, y });
  }
  return points;
}
