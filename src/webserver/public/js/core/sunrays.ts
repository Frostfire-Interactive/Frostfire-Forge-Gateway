// The sun's rays (#sun-flare in game.css) as a picture: for a recording (cutscenecapture.ts), and where WebGL lights the world.
import { paintSoft } from "./softpaint.js";

/** The rays are soft enough to be drawn this much smaller. */
const SMALLER = 4;

export type SunRays = { sunX: number; sunY: number; angle: number; color: string };

const flare = document.createElement("canvas");
let flareKey = "";

/** The same color with nothing of it showing: `transparent` is black, and a gradient to it goes grey on the way. */
export function clearOf(ctx: CanvasRenderingContext2D, color: string): string {
  ctx.fillStyle = color;
  return `${ctx.fillStyle}00`;
}

/** The rays as they lie on a screen of `w` by `h` pixels, `scale` to one of the page's. Painted again only when they look different: the blur is not cheap. */
export function sunRays(rays: SunRays, w: number, h: number, scale: number): HTMLCanvasElement {
  const key = `${w}:${h}:${rays.sunX}:${rays.sunY}:${rays.angle}:${rays.color}`;
  if (key === flareKey) return flare;
  flareKey = key;
  const cw = Math.ceil(w / SMALLER), ch = Math.ceil(h / SMALLER), s = scale / SMALLER;
  const viewW = window.innerWidth, viewH = window.innerHeight;
  flare.width = cw;
  flare.height = ch;
  const ctx = flare.getContext("2d")!;
  const clear = clearOf(ctx, rays.color);
  const reach = 2 * Math.max(viewW, viewH), blur = 7 * s;
  // The bands on a canvas of their own, with room for what the blur brings in from past the edge.
  const room = Math.ceil(blur * 3), bands = document.createElement("canvas");
  bands.width = cw + room * 2;
  bands.height = ch + room * 2;
  const pen = bands.getContext("2d")!;
  pen.translate(room + (viewW / 2) * s, room + (viewH / 2) * s);
  pen.scale(s, s);
  pen.rotate((rays.angle * Math.PI) / 180);
  for (let x = -reach; x < reach; x += 160) {
    const band = pen.createLinearGradient(x + 40, 0, x + 88, 0);
    band.addColorStop(0, clear);
    band.addColorStop(0.5, rays.color);
    band.addColorStop(1, clear);
    pen.fillStyle = band;
    pen.fillRect(x + 40, -reach, 48, reach * 2);
  }
  paintSoft(ctx, blur, rays.color, () => ctx.drawImage(bands, -room, -room));
  // The mask: an ellipse round the sun, in a space where it is a circle of radius one.
  const rx = 0.65 * viewW * s, ry = 0.95 * viewH * s;
  const cx = rays.sunX * s, cy = rays.sunY * s;
  ctx.globalCompositeOperation = "destination-in";
  ctx.setTransform(rx, 0, 0, ry, cx, cy);
  const mask = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  mask.addColorStop(0, "rgba(0, 0, 0, 0.95)");
  mask.addColorStop(0.35, "rgba(0, 0, 0, 0.5)");
  mask.addColorStop(0.72, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = mask;
  ctx.fillRect(-cx / rx, -cy / ry, cw / rx, ch / ry);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = "source-over";
  return flare;
}
