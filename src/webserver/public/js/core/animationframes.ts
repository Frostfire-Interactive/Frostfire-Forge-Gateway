// The frames of a character sheet's animation, for the preview of one (animationpreview.ts).

/** What a frame with no time of its own is shown for, as in the game (spritesheetParser.ts). */
const FRAME_MS = 150;

/** One frame of a sheet: how long it is shown, and how far the sheet moves it. */
export interface Frame { frame: number; ms: number; x: number; y: number }

/**
 * The frames of an animation as the list names it ("cast_*" is shown standing) in a direction, or null. A sheet gives the
 * time and the offset for every frame at once, or for each of them, and is read as the game reads it.
 */
export function framesOf(template: any, value: string, direction: string): Frame[] | null {
  const animation = template?.animations?.[value.endsWith("_*") ? `${value.slice(0, -1)}idle` : value];
  const shown = animation?.directions ? animation.directions[direction] : animation;
  if (!Array.isArray(shown?.frames) || shown.frames.length === 0) return null;
  return shown.frames.map((frame: number, index: number) => {
    const offset = shown.offsets?.[index] ?? shown.offset;
    return { frame, ms: Number(shown.frameDurations?.[index]) || Number(shown.frameDuration) || FRAME_MS, x: Number(offset?.x) || 0, y: Number(offset?.y) || 0 };
  });
}

/** How long (ms) the frames take, once through. */
export const roundOf = (frames: Frame[]) => frames.reduce((sum, frame) => sum + frame.ms, 0);

/** The frame shown this long (ms) after the animation began, over and over. */
export function frameAt(frames: Frame[], elapsed: number): Frame {
  let left = elapsed % roundOf(frames);
  return frames.find((frame) => (left -= frame.ms) < 0) ?? frames[0]!;
}

/** How far the frames are moved out of their own square, on each side. */
export function roomFor(poses: Frame[][]): { left: number; top: number; right: number; bottom: number } {
  const all = poses.flat(), most = (of: (frame: Frame) => number) => Math.max(0, ...all.map(of));
  return { left: most((f) => -f.x), top: most((f) => -f.y), right: most((f) => f.x), bottom: most((f) => f.y) };
}
