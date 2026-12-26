import { inSpriteView } from "./spriteview.js";

// Particles beside the screen are moved on once in a few frames, by all the time since: nobody sees them, and a town has
// hundreds. Those near its edge are moved every frame, so none comes into view late.

/** Frames one source of particles is left alone after a frame in which none of them was near the screen. */
const FRAMES = 3;
/** How near counts, in world pixels. */
const NEAR = 64;

export type Rest = { frames: number; owed: number };

/** The time (seconds) to move a source's particles on by this frame, or null to leave them for now. */
export function restedStep(rest: Rest, delta: number): number | null {
  rest.owed += delta;
  if (rest.frames > 0) {
    rest.frames--;
    return null;
  }
  const step = rest.owed;
  rest.owed = 0;
  return step;
}

/** Whether a particle is on the screen or near it. */
export const nearSpriteView = (x: number, y: number, half: number): boolean => inSpriteView(x, y, half + NEAR);

/** Told after its particles were moved whether any is near the screen. */
export function restUnlessNear(rest: Rest, near: boolean): void {
  rest.frames = near ? 0 : FRAMES;
}
