// The canvases that lie over the whole screen and mostly show nothing: spirits, cast bars, weather, the editor's marks. One is
// cleared only when something was drawn on it, and left out of the page once it has been empty for a while: a cleared canvas
// counts as a new picture, which the browser puts together with everything under it.

const MARKS = ["fill", "stroke", "fillRect", "strokeRect", "fillText", "strokeText", "drawImage", "putImageData"] as const;
/** Frames a layer stays in the page with nothing on it. */
const EMPTY_FRAMES = 60;

type Layer = { marked: boolean; empty: number };
const layers = new WeakMap<CanvasRenderingContext2D, Layer>();

/** Follows what is drawn on a layer from now on. What was on it before counts as drawn. */
function follow(ctx: CanvasRenderingContext2D): Layer {
  const layer: Layer = { marked: true, empty: 0 };
  for (const name of MARKS) {
    const draw = ctx[name] as (...args: unknown[]) => unknown;
    (ctx as any)[name] = (...args: unknown[]) => {
      layer.marked = true;
      if (layer.empty > EMPTY_FRAMES) ctx.canvas.style.visibility = "";
      layer.empty = 0;
      return draw.apply(ctx, args);
    };
  }
  layers.set(ctx, layer);
  return layer;
}

/** Empties a layer for the next frame. The transform is the caller's to set. */
export function clearLayer(ctx: CanvasRenderingContext2D): void {
  const layer = layers.get(ctx) ?? follow(ctx);
  if (layer.marked) {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.restore();
    layer.marked = false;
  } else if (layer.empty <= EMPTY_FRAMES && ++layer.empty > EMPTY_FRAMES) ctx.canvas.style.visibility = "hidden";
}
