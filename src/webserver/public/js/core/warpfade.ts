// The fade to black for a jump on the same map (a warp or portal that leads there), where no loading screen covers it.
// The server says WARP_FADE, waits while the screen goes black, then moves the player; the screen comes back once the
// player has landed and the map around them is drawn.

import Cache from "./cache.js";
import { cachedPlayerId } from "./socket.js";

// A move further than this is the jump.
const JUMP_PX = 64;
// ms: the longest the screen stays black waiting for the jump, then for the map at the new spot.
const JUMP_WAIT_MS = 3000;
const CHUNK_WAIT_MS = 2000;
// ms: black held after landing, so the new spot is drawn (and the camera settled) before it shows, then the fade back in.
// The fade in is slower than the fade out: a short one over a scene still coming in reads as a cut.
const LANDED_HOLD_MS = 200;
const FADE_IN_MS = 700;

const OVERLAY_ID = "warp-fade-overlay";
let fade = 0;

function selfPosition(): { x: number; y: number } | null {
  const self = Array.from(Cache.getInstance().players).find((p: any) => p.id === cachedPlayerId);
  return self?.position ? { x: self.position.x, y: self.position.y } : null;
}

/** Whether the chunks on screen around (x, y) are in. */
function chunksInAround(x: number, y: number): boolean {
  const map: any = (window as any).mapData;
  if (!map?.chunkSize || !map?.tilewidth || !map.loadedChunks) return true;
  const size = map.chunkSize * map.tilewidth;
  const cx = Math.floor(x / size);
  const cy = Math.floor(y / size);
  const reachX = Math.ceil(window.innerWidth / 2 / size);
  const reachY = Math.ceil(window.innerHeight / 2 / size);
  const lastX = Math.ceil((map.width * map.tilewidth) / size) - 1;
  const lastY = Math.ceil((map.height * (map.tileheight || map.tilewidth)) / size) - 1;
  for (let dy = -reachY; dy <= reachY; dy++) {
    for (let dx = -reachX; dx <= reachX; dx++) {
      const kx = cx + dx;
      const ky = cy + dy;
      if (kx < 0 || ky < 0 || kx > lastX || ky > lastY) continue;
      if (!map.loadedChunks.has(`${kx}-${ky}`)) return false;
    }
  }
  return true;
}

const nextFrame = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve()));

/** Fades the screen to black over `ms`, and back in once the player has jumped and the map there is drawn. */
export async function warpFade(ms: number): Promise<void> {
  const duration = Math.max(0, Math.min(Number(ms) || 0, 2000));
  const mine = ++fade;
  let overlay = document.getElementById(OVERLAY_ID) as HTMLDivElement | null;
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.id = OVERLAY_ID;
    overlay.style.cssText = "position:fixed;top:0;left:0;width:100%;height:100%;background:#000;z-index:99998;opacity:0;pointer-events:none;";
    document.body.appendChild(overlay);
    void overlay.offsetHeight;
  }
  overlay.style.transition = `opacity ${duration}ms`;
  overlay.style.opacity = "1";

  const from = selfPosition();
  const start = performance.now();
  // Black while the jump has not come.
  while (performance.now() - start < duration + JUMP_WAIT_MS) {
    await nextFrame();
    if (mine !== fade) return;
    const now = selfPosition();
    if (from && now && Math.hypot(now.x - from.x, now.y - from.y) > JUMP_PX && performance.now() - start >= duration) break;
  }
  // Then while the map at the new spot loads, and one frame more to draw it.
  const landed = performance.now();
  while (performance.now() - landed < CHUNK_WAIT_MS) {
    const at = selfPosition();
    if (!at || chunksInAround(at.x, at.y)) break;
    await nextFrame();
    if (mine !== fade) return;
  }
  const hold = performance.now();
  while (performance.now() - hold < LANDED_HOLD_MS) {
    await nextFrame();
    if (mine !== fade) return;
  }

  overlay.style.transition = `opacity ${FADE_IN_MS}ms ease-out`;
  overlay.style.opacity = "0";
  setTimeout(() => {
    if (mine === fade) overlay?.remove();
  }, FADE_IN_MS + 50);
}
