// Which way a stick is held (a thumb's on a touch screen, or a gamepad's): one of eight ways to walk, or none.

/** Each way, the angle it is at (degrees, clockwise from the right) and how far to either side of it is still that way. */
const WAYS: [way: string, at: number, half: number][] = [
  ["RIGHT", 0, 30], ["DOWNRIGHT", 45, 15], ["DOWN", 90, 30], ["DOWNLEFT", 135, 15],
  ["LEFT", 180, 30], ["UPLEFT", -135, 15], ["UP", -90, 30], ["UPRIGHT", -45, 15],
];
/** How far out the stick is moved for a walk to begin, and how far back for it to end (1: all the way out). */
const BEGINS = 0.5, ENDS = 0.4;
/** How far past the edge of the way walked the stick is turned before another is taken. A thumb is never still: held near an edge
 *  it went over it and back many times a second, and the walk with it. */
const PAST_EDGE = 7;

/** The way for a stick at (x, y), each from -1 to 1. `walked`: the way it was held a moment ago, "" for none. */
export function stickHeading(x: number, y: number, walked: string): string {
  const least = walked ? ENDS : BEGINS;
  if (Math.abs(x) < least && Math.abs(y) < least) return "";
  const angle = (Math.atan2(y, x) * 180) / Math.PI;
  const from = (at: number) => Math.abs(((angle - at + 540) % 360) - 180);
  const now = WAYS.find(([way]) => way === walked);
  if (now && from(now[1]) <= now[2] + PAST_EDGE) return walked;
  return (WAYS.find(([, at, half]) => from(at) <= half) ?? WAYS[0]!)[0];
}
