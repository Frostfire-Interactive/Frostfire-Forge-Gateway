/** The top of the head and the soles at the usual size, in px over and under a player's spot. A body grows up from the
 *  soles, so the name under them keeps its place. */
const HEAD_UP = 22;
const SOLES = 19;

/** The size an admin's /zoom draws them at, 1 for everyone else. */
export function sizeOf(player: any): number {
  const size = Number(player?.bodySize);
  return size > 0 && Number.isFinite(size) ? size : 1;
}

/** How much higher than usual the head is (px, less than 0 for a small one): what stands over it moves by this. */
export function raisedBy(player: any): number {
  return (HEAD_UP + SOLES) * (sizeOf(player) - 1);
}

/** Where the middle of the body is drawn, for a player whose spot is at `y`. */
export function middleOf(player: any, y: number): number {
  return y + SOLES * (1 - sizeOf(player));
}

/** Where a height on a body of the usual size is on this player's, whose spot is at `y`. */
export function heightOn(player: any, y: number, at: number): number {
  return y + SOLES + (at - y - SOLES) * sizeOf(player);
}

/** Draws everything after it at the player's size, about the soles. The caller saves and restores. */
export function scaleBody(context: CanvasRenderingContext2D, player: any, x: number, y: number): void {
  const size = sizeOf(player);
  if (size === 1) return;
  const soles = y + SOLES;
  context.translate(x, soles);
  context.scale(size, size);
  context.translate(-x, -soles);
}

/** Takes `scaleBody` back, for what a player leaves in the world: scaled about them as well, it would move with every step of theirs. */
export function unscaleBody(context: CanvasRenderingContext2D, player: any, x: number, y: number): void {
  const size = sizeOf(player);
  if (size === 1) return;
  const soles = y + SOLES;
  context.translate(x, soles);
  context.scale(1 / size, 1 / size);
  context.translate(-x, -soles);
}

/** Where in the world a place on a player's body is, once drawn at their size; (x, y) is their spot. */
export const placeOn = (player: any, x: number, y: number, atX: number, atY: number): { x: number; y: number } =>
  ({ x: x + (atX - x) * sizeOf(player), y: heightOn(player, y, atY) });

/** Where a player of the usual size would stand for the pointer to be on the same part of the body. */
export function standsFor(player: any, x: number, y: number, pointerX: number, pointerY: number): { x: number; y: number } {
  // (a small one is as easy to click as any other)
  const size = Math.max(1, sizeOf(player));
  const soles = y + SOLES;
  return { x: pointerX - (pointerX - x) / size, y: pointerY - (pointerY - soles) / size - SOLES };
}
