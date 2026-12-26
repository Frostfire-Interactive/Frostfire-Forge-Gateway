// Characters drawn in the windows: the UI is zoomed (uiscale.ts), and a canvas zoomed along with it shows pixel art with
// some px wider than others. So the canvas gets one px for each px of the screen it covers, and the art a whole scale.

/** How many px of the screen a canvas covers from `left` to `right`, which lie anywhere: the browser puts both on the nearest one. */
export const covered = (left: number, right: number, ratio: number): number => Math.max(1, Math.round(right * ratio) - Math.round(left * ratio));

/** The whole scale nearest to `wanted`, a little rather the larger one, and never none. */
export const wholeScale = (wanted: number): number => Math.max(1, Math.ceil(wanted - 0.4));

/** Fits a canvas to the screen; what to draw at then, for art that is `scale` times as large in a UI that is not zoomed. */
export function fitToScreen(canvas: HTMLCanvasElement, scale: number): number {
  const box = canvas.getBoundingClientRect(), ratio = window.devicePixelRatio || 1;
  const width = covered(box.left, box.right, ratio), height = covered(box.top, box.bottom, ratio);
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  return wholeScale((scale * width) / (canvas.offsetWidth || width));
}
