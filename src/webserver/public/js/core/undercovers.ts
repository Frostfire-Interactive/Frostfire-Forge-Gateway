import { anyUnder, glowsUnder } from "./glowqueue.js";
import type { WorldContext } from "./glworld/context.js";
import { coverGlows, coverWorldGlows } from "./lightmap.js";

// What a character wears (the particles of its look and of the spells on it) is drawn over everyone standing, and still
// under the roofs and trees that cover the character, as its glow at night is. By then those are drawn, on a canvas above
// the game's.

let worn: HTMLCanvasElement | null = null;
let covering: HTMLCanvasElement | null = null;

/** `canvas` as large as `like`, empty. */
function cleared(canvas: HTMLCanvasElement | null, like: HTMLCanvasElement): [HTMLCanvasElement, CanvasRenderingContext2D] {
  canvas ??= document.createElement("canvas");
  const g = canvas.getContext("2d")!;
  if (canvas.width !== like.width || canvas.height !== like.height) { canvas.width = like.width; canvas.height = like.height; }
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.globalCompositeOperation = "source-over";
  g.clearRect(0, 0, canvas.width, canvas.height);
  return [canvas, g];
}

/** The same where WebGL draws the world: onto the layer over the characters (glworld/layers.ts), which holds what covers them.
 *  `signs`: there are some to come (drawSignsOn). */
export function drawUnderCoversOn(world: WorldContext, draw: (() => void) | null, signs = false): void {
  const cut = !!draw || anyUnder() || signs;
  if (cut) {
    world.onto("covers", true);
    world.lay("over");
  }
  if (draw) {
    world.onto("worn", true);
    glowsUnder(true);
    draw();
    glowsUnder(false);
    world.lay("covers", "destination-out");
    world.onto("over");
    world.lay("worn");
  }
  world.onto("over");
  coverWorldGlows(cut);
}

/** Draws what stands at the feet of ghosts over the frame that is shown, light and all, less what covers the characters. */
export function drawSignsOn(world: WorldContext, draw: () => void): void {
  world.onto("worn", true);
  draw();
  world.lay("covers", "destination-out");
  world.onto(null);
  world.lay("worn");
}

/** Draws with `draw` onto `above`, less what `covers` hides of it: the canvas with what covers the characters this frame. */
export function drawUnderCovers(above: CanvasRenderingContext2D, covers: HTMLCanvasElement | null, draw: ((context: CanvasRenderingContext2D) => void) | null): void {
  let on: CanvasRenderingContext2D | null = null;
  if (draw) {
    [worn, on] = cleared(worn, above.canvas);
    on.setTransform(above.getTransform());
    on.imageSmoothingEnabled = above.imageSmoothingEnabled;
    on.save();
    glowsUnder(true);
    draw(on);
    glowsUnder(false);
    on.restore();
  }
  let cut: HTMLCanvasElement | null = null;
  if (covers && covers.width > 0 && covers.height > 0 && (on || anyUnder())) {
    let g: CanvasRenderingContext2D;
    [covering, g] = cleared(covering, above.canvas);
    g.drawImage(covers, 0, 0);
    cut = covering;
  }
  coverGlows(cut);
  if (!on) return;
  on.setTransform(1, 0, 0, 1, 0, 0);
  on.globalAlpha = 1;
  on.globalCompositeOperation = "destination-out";
  if (cut) on.drawImage(cut, 0, 0);
  above.save();
  above.setTransform(1, 0, 0, 1, 0, 0);
  above.globalAlpha = 1;
  above.globalCompositeOperation = "source-over";
  above.drawImage(on.canvas, 0, 0);
  above.restore();
}
