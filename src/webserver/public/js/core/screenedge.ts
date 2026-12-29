/**
 * Where a marker for something off the screen stands (questmarkers.ts, death.ts): on the way from the middle of the screen
 * to it, as far out as the screen goes, or in front of the UI that is in the way there.
 */

export interface Box { left: number; top: number; right: number; bottom: number }
interface Point { x: number; y: number }

/** The room between a marker and the UI in front of it. */
const GAP = 6;
/** No marker comes nearer to the middle of the screen, where the player stands: past it, it keeps its place at the edge. */
const NEAREST = 130;
/** How long the places of the UI are held (ms): they are read from the page. */
const HELD_MS = 250;
/** More of the screen than this is no piece of the UI but a layer over all of it. */
const LAYER = 0.6;

/** What stands on the game screen: the HUD and the windows, and what a phone has besides. */
const PIECES = "#overlay > *, #minimap-container, body > [role=\"dialog\"], #staff-toolbar, #battle-hud, .game-notification, #virtual-joystick-container, #virtual-mount-button, #radial-menu-btn, #mobile-chat-btn, #mobile-chat";

/** The place, from the middle of the screen towards `target`, of a marker `half` wide and high each way that nothing of `boxes` covers. `margin`: from its middle to the screen's edge. */
export function edgeSpot(target: Point, screen: { width: number; height: number }, half: Point, margin: Point, boxes: readonly Box[]): Point {
  const cx = screen.width / 2, cy = screen.height / 2;
  let dx = target.x - cx, dy = target.y - cy;
  const length = Math.hypot(dx, dy) || 1;
  dx /= length;
  dy /= length;
  const edge = Math.min(dx !== 0 ? (cx - margin.x) / Math.abs(dx) : Infinity, dy !== 0 ? (cy - margin.y) / Math.abs(dy) : Infinity);
  // Of each box, made larger by the marker, how far out the way enters and leaves it.
  const covered: [number, number][] = [];
  for (const box of boxes) {
    const across = passes(cx, dx, box.left - half.x - GAP, box.right + half.x + GAP);
    const down = passes(cy, dy, box.top - half.y - GAP, box.bottom + half.y + GAP);
    const from = Math.max(across[0], down[0]), to = Math.min(across[1], down[1]);
    if (from < to) covered.push([from, to]);
  }
  let at = edge;
  for (let moved = true; moved;) {
    moved = false;
    for (const [from, to] of covered) {
      if (at <= from || at >= to) continue;
      at = from;
      moved = true;
    }
  }
  if (at < Math.min(NEAREST, edge)) at = edge;
  return { x: cx + dx * at, y: cy + dy * at };
}

/** From where to where a way that starts at `start` is between `low` and `high`. */
function passes(start: number, step: number, low: number, high: number): [number, number] {
  if (step === 0) return start > low && start < high ? [-Infinity, Infinity] : [Infinity, -Infinity];
  const a = (low - start) / step, b = (high - start) / step;
  return a < b ? [a, b] : [b, a];
}

/** Whether a piece of the UI lies over a point of the screen. */
export const isUnder = (at: Point, boxes: readonly Box[]): boolean =>
  boxes.some((box) => at.x > box.left && at.x < box.right && at.y > box.top && at.y < box.bottom);

let held: Box[] = [];
let readAt = -Infinity;

/** Where the pieces of the UI on the screen are now. */
export function uiBoxes(now: number = performance.now()): readonly Box[] {
  if (now - readAt < HELD_MS) return held;
  readAt = now;
  const most = window.innerWidth * window.innerHeight * LAYER;
  held = [];
  for (const piece of document.querySelectorAll<HTMLElement>(PIECES)) {
    const { left, top, right, bottom, width, height } = piece.getBoundingClientRect();
    if (width < 4 || height < 4 || width * height > most) continue;
    if (!piece.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    held.push({ left, top, right, bottom });
  }
  return held;
}
