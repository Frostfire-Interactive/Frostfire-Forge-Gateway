// The map's ground: the layers drawn under the characters (glmap's 'below' pass), apart from the layer sorted with them
// and the layers never drawn as tiles. Reflections (reflection.ts) and settled snow (snowcover.ts) lie only on these.

export interface LayerCut { key: number; player?: boolean }

/** Layers never drawn as tiles (as glmap's). */
export function hiddenLayer(name: unknown): boolean {
  const n = String(name ?? "").toLowerCase();
  return n.includes("collision") || n.includes("nopvp") || n.includes("no-pvp") || n.includes("shadow");
}

/** Whether a layer at `z` is the one sorted with the characters (each tile drawn behind or in front of them by its foot). */
export function playerLayer(z: number, cuts: LayerCut[]): boolean {
  const player = cuts.findIndex((c) => c.player);
  return player !== -1 && z === cuts[player].key + 0.5;
}

/** Whether a layer at `z` is drawn under the characters (glmap's 'below' pass, not the layer sorted with them). */
export function groundLayer(z: number, cuts: LayerCut[]): boolean {
  let player = cuts.findIndex((c) => c.player);
  if (player === -1) player = cuts.length;
  if (player < cuts.length && z === cuts[player].key + 0.5) return false;
  let segment = 0;
  while (segment < cuts.length && z > cuts[segment].key) segment++;
  return segment <= player;
}
