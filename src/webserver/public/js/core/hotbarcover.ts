/** How much of the screen's bottom the hotbar covers, in screen pixels: the camera keeps the bottom edge of a map smaller than the screen above it.
 *  A hotbar that is not shown has no size; never more than half the screen, whatever is measured. */
export function hotbarCover(bar: { top: number; height: number } | undefined, screenHeight: number): number {
  if (!bar || bar.height <= 0 || bar.top >= screenHeight) return 0;
  return Math.max(0, Math.min(screenHeight / 2, screenHeight - bar.top));
}

/** Where the camera stands (its middle, in map pixels) between a map's top and bottom. It stops at both edges, so nothing past
 *  them shows; only a map that does not fill the view is centered in the part of it above the hotbar (`cover`). In a house
 *  (`indoors`) it goes on past the bottom edge until that is above the hotbar: its walls are close, and on a small screen
 *  whoever stands by the lower one would be behind it. */
export function cameraHeight(at: number, mapHeight: number, viewHeight: number, cover: number, indoors = false): number {
  const half = viewHeight / 2;
  if (mapHeight >= viewHeight && !indoors) return Math.max(half, Math.min(mapHeight - half, at));
  return mapHeight < viewHeight - cover ? (mapHeight + cover) / 2 : Math.max(half, Math.min(mapHeight - half + cover, at));
}
