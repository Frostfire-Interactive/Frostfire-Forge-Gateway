/** The smallest a name on the minimap's plaque gets (px): a longer one ends in an ellipsis. */
export const SMALLEST_NAME = 8;

/** The font size that makes a line as wide as its room, or null when it fits as it is. */
export function fittedSize(size: number, room: number, needed: number, smallest = SMALLEST_NAME): number | null {
  if (!(size > 0) || !(room > 0) || needed <= room) return null;
  // rounded down: a hair too wide would bring the ellipsis back
  return Math.min(size, Math.max(smallest, Math.floor(size * (room / needed) * 10) / 10));
}
