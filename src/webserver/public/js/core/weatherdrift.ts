// How the rain and snow in the air follow the ground as the camera moves, with no browser state. weather.ts draws them.

/** `value` brought back into `from` to `to`, coming in on one side as it leaves on the other. */
export function wrapped(value: number, from: number, to: number): number {
  if (value >= from && value <= to) return value;
  const span = to - from;
  return span > 0 ? from + ((((value - from) % span) + span) % span) : from;
}

/**
 * How far the ground moves on the screen, in px, when the camera moves (`dx`, `dy`) world px at `zoom`. A move of more than
 * `most` px is a jump (a warp, another map): there is nothing to carry over, so it is none.
 */
export function cameraShift(dx: number, dy: number, zoom: number, most: number): { x: number; y: number } {
  const x = dx * zoom, y = dy * zoom;
  return Number.isFinite(x) && Number.isFinite(y) && Math.hypot(x, y) <= most ? { x, y } : { x: 0, y: 0 };
}
