// Where the map's layers are cut into passes: the sun shadows' and the characters' (the player cut). Kept apart from
// map.ts, which loads the whole game, so the map render test (src/modules/maprender) can use it.
import { config } from "../web/global.js";

const PLAYER_Z_INDEX = config?.PLAYER_Z_INDEX;

export interface LayerCut {
  key: number;
  shadowZ: number | null;
  player: boolean;
}

export function computeLayerCuts(layers: Array<{ name: string; zIndex: number }>): LayerCut[] {
  const shadowNames: string[] | null = window.mapData?.shadowLayerNames || null;
  const shadowNameSet = new Set((shadowNames || []).map((n) => n.toLowerCase()));
  const shadowZs = new Set<number>();
  for (const l of layers) {
    if (l.name && shadowNameSet.has(l.name.toLowerCase())) shadowZs.add(Number(l.zIndex));
  }
  const renderedZs: number[] = [];
  for (const l of layers) {
    const name = l.name ? l.name.toLowerCase() : '';
    if (name.includes('collision') || name.includes('nopvp') || name.includes('no-pvp') || name.includes('shadow')) continue;
    if (shadowNameSet.has(name)) continue;
    renderedZs.push(Number(l.zIndex));
  }

  const cuts: LayerCut[] = [...shadowZs].map((z) => {
    let prevZ = -Infinity;
    for (const rz of renderedZs) {
      if (rz < z && rz > prevZ) prevZ = rz;
    }
    const key = prevZ === -Infinity ? z - 0.5 : prevZ - 0.5;
    return { key, shadowZ: z, player: false };
  });
  // Player cut sits just below PLAYER_Z_INDEX so tiles at PLAYER_Z_INDEX render above players.
  cuts.push({ key: Number(PLAYER_Z_INDEX) - 0.5, shadowZ: null, player: true });
  // On equal keys, shadows draw before the player pass.
  cuts.sort((a, b) => a.key - b.key || (a.player ? 1 : 0) - (b.player ? 1 : 0));
  return cuts;
}

export function segmentIndexForZ(z: number, cuts: LayerCut[]): number {
  let i = 0;
  while (i < cuts.length && z > cuts[i].key) i++;
  return i;
}
