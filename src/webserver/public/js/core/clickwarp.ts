// An admin's warp to a spot on this map: a right-click or double tap in the game, or a right-click on the world map.
// Nothing covers the screen: the ground round the spot is loaded first, with the view staying where it is, and then the
// player jumps, so the new spot is there whole at once.

import Cache from "./cache.js";
import { cachedPlayerId, sendRequest } from "./socket.js";
import { bringGround } from "./renderer.js";

/** ms: the longest a warp waits for its ground. Past this the jump is made all the same. */
const GROUND_WAIT_MS = 3000;

/** Takes an admin to (x, y) (map px) on this map; the server refuses anyone else. A newer warp, or another map meanwhile, drops it. */
export async function clickWarp(x: number, y: number): Promise<void> {
  const self: any = Array.from(Cache.getInstance().players).find((p: any) => p.id === cachedPlayerId);
  if (self?.isAdmin && !(await bringGround(x, y, GROUND_WAIT_MS))) return;
  sendRequest({ type: "TELEPORTXY", data: { x, y } });
}
