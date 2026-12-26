/** World pixels round a chunk that count as part of it. */
const CHUNK_EDGE = 32;

/** Whether any of this part of the world is on the canvas it is drawn on. */
export function reachesTarget(t: { scaleX: number; scaleY: number; translateX: number; translateY: number; width: number; height: number }, x: number, y: number, width: number, height: number): boolean {
  return (x + width + CHUNK_EDGE) * t.scaleX + t.translateX > 0 && (x - CHUNK_EDGE) * t.scaleX + t.translateX < t.width &&
    (y + height + CHUNK_EDGE) * t.scaleY + t.translateY > 0 && (y - CHUNK_EDGE) * t.scaleY + t.translateY < t.height;
}
