/** The frames drawn each second, at the top left (F2), and whether the graphics card draws the world, by way of WebGL or WebGPU. */
import { cardWay } from "./glmap/context.js";
import { worldContext } from "./gamecanvas.js";

let shown = false, frames = 0, since = 0;

export function toggleFps(): void {
  const counter = document.getElementById("fps-counter");
  if (!counter) return;
  shown = !shown;
  frames = since = 0;
  counter.textContent = "";
  counter.style.display = shown ? "block" : "none";
}

/** A frame was drawn at `now` (ms). */
export function countFrame(now: number): void {
  if (!shown) return;
  if (!since) { since = now; return; }
  frames++;
  if (now - since < 500) return;
  document.getElementById("fps-counter")!.textContent = `${Math.round(frames * 1000 / (now - since))} FPS${worldContext() ? (cardWay() === "webgpu" ? " WebGPU" : " WebGL") : ""}`;
  frames = 0;
  since = now;
}
