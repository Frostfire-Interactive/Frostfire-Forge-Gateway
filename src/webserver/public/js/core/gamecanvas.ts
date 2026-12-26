// The game canvas (#game): how it is opened and cleared each frame. Shared with the map render test
// (src/modules/maprender), which runs this same code in Chrome and Safari.
import { openWorldContext, WorldContext } from "./glworld/context.js";
import { WEBGL_RENDERER } from "./renderpath.js";

let world: WorldContext | null = null;

/** The game's canvas when WebGL draws on it (glworld), else null. */
export const worldContext = (): WorldContext | null => world;

/** What the world is drawn with: WebGL that takes the calls of a 2D canvas (glworld), or else a 2D canvas. */
export function openGameContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
  if (WEBGL_RENDERER && (world = openWorldContext(canvas))) return world as unknown as CanvasRenderingContext2D;
  return canvas.getContext("2d", { alpha: false });
}

/** Clears the whole canvas for a new frame, to black. */
export function clearGameCanvas(ctx: CanvasRenderingContext2D): void {
  if (world && (ctx as unknown) === world) { world.begin(); return; }
  const canvas = ctx.canvas;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.restore();
}
