/** Canvases for faint light. A light that fades over a hundred pixels has only a few whole steps of brightness to do it in, and
 *  each of them shows as a ring. These hold the steps between, and a fine grain spreads the last rounding, the screen's own. */

/** A canvas's 2d context that keeps 16 bits a channel (8 where the browser has no more). */
export function smoothContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
  return canvas.getContext("2d", { colorType: "float16" } as CanvasRenderingContext2DSettings) as CanvasRenderingContext2D | null;
}

const GRAIN = 128;
let grain: HTMLCanvasElement | null = null;
const patterns = new WeakMap<CanvasRenderingContext2D, CanvasPattern | null>();

function grainOf(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  if (patterns.has(ctx)) return patterns.get(ctx)!;
  if (!grain) {
    grain = document.createElement("canvas");
    grain.width = grain.height = GRAIN;
    const g = grain.getContext("2d")!, px = g.createImageData(GRAIN, GRAIN);
    for (let i = 0; i < px.data.length; i += 4) {
      for (let k = 0; k < 3; k++) px.data[i + k] = Math.floor(Math.random() * 256);
      px.data[i + 3] = 255;
    }
    g.putImageData(px, 0, 0);
  }
  const made = ctx.createPattern(grain, "repeat");
  patterns.set(ctx, made);
  return made;
}

/** Lays the grain over the whole canvas: "all" adds up to `amount` everywhere, "lit" takes up to that share of what is there,
 *  so black stays black. */
export function layGrain(ctx: CanvasRenderingContext2D, amount: number, where: "all" | "lit"): void {
  const pattern = grainOf(ctx);
  if (!pattern) return;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = where === "lit" ? "multiply" : "lighter";
  ctx.globalAlpha = amount;
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.restore();
}
