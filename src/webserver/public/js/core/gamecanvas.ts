// The game canvas (#game): how it is opened and cleared each frame. Shared with the map render test
// (src/modules/maprender), which runs this same code in Chrome and Safari.
import { MOBILE_RENDERER } from "./renderpath.js";

/**
 * The game canvas's 2D context. Opaque on the desktop renderer, which draws the map into it. The mobile renderer draws
 * the map on its own canvases under this one (glmap-mobile), so there it must be see-through: opaque, it clears to black
 * and hides the ground.
 */
export function openGameContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
  return canvas.getContext("2d", { alpha: MOBILE_RENDERER });
}

/** Clears the whole canvas for a new frame: black on the desktop renderer, see-through on the mobile one. */
export function clearGameCanvas(ctx: CanvasRenderingContext2D): void {
  const canvas = ctx.canvas;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!MOBILE_RENDERER) {
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.restore();
}
