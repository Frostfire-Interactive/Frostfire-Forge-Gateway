// What a player can do on dead creatures (the `uses` of a creature, sent by the server). No imports, so the tests load it alone.

export interface BodyUse {
  activity: number;
  name: string;
  verb: string;
  /** px: how far from the body it is still done. */
  reach: number;
  /** The profession it is done in, by id, or null when anyone can. */
  profession: number | null;
  /** Something about the body keeps this player from it now, such as loot left on it: the server says what on a click. */
  barred?: boolean;
}
interface Body { x: number; y: number; state: string; lootable: boolean; uses?: BodyUse[] }

/** Those a player with these professions (by id) can do now. */
export const usesFor = (uses: readonly BodyUse[] | undefined, professions: readonly number[]): BodyUse[] =>
  (uses ?? []).filter(({ profession, barred }) => !barred && (profession === null || professions.includes(profession)));

const usesAt = (body: Body, x: number, y: number, professions: readonly number[]): BodyUse[] => {
  const distance = Math.hypot(body.x - x, body.y - y);
  return usesFor(body.uses, professions).filter(({ reach }) => distance <= reach);
};

/** The nearest dead creature a player at this spot can do something on, or null. One with loot for them is looted first. */
export function nearestBody<T extends Body>(bodies: Iterable<T>, x: number, y: number, professions: readonly number[]): T | null {
  let best: T | null = null, bestDistance = Infinity;
  for (const body of bodies) {
    if (body.state !== "dead" || body.lootable || !usesAt(body, x, y, professions).length) continue;
    const distance = Math.hypot(body.x - x, body.y - y);
    if (distance >= bestDistance) continue;
    best = body;
    bestDistance = distance;
  }
  return best;
}

/** What the player can do on a body from where they are, as the hint over it says it. */
export const useWords = (body: Body, x: number, y: number, professions: readonly number[]): string =>
  [...new Set(usesAt(body, x, y, professions).map(({ verb, name }) => verb || name))].map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" / ");
