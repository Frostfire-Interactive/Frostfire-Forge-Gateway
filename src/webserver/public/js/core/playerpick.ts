import Cache from "./cache.js";
import { cachedPlayerId } from "./socket.js";
import { clicked, PLAYER_FEET } from "./depthorder.js";
import { standsFor } from "./playersize.js";

const cache = Cache.getInstance();

export function playerAt(worldX: number, worldY: number, pickable: (player: any) => boolean = () => true): any | null {
  const players = Array.from(cache.players || []) as any[];
  const viewer = players.find((p) => p.id === cachedPlayerId);
  const inReach: Array<{ x: number; y: number; feet: number; own: boolean; player: any }> = [];
  for (const player of players) {
    const own = player.id === cachedPlayerId;
    if (player.isStealth && !own && !viewer?.isAdmin) continue;
    const at = player.renderPosition ?? player.position;
    const { x, y } = standsFor(player, at.x, at.y, worldX, worldY);
    if (worldX < x - 16 || worldX > x + 32 || worldY < y - 24 || worldY > y + 48 || !pickable(player)) continue;
    inReach.push({ x, y, feet: at.y + PLAYER_FEET, own, player });
  }
  return clicked(inReach, worldX, worldY)?.player ?? null;
}
