// The time of day and the lightning, for where WebGL lights the world (glworld/passes.ts). The 2D renderer has elements of the
// page for them, which the browser blends with the game (game.css).
import { getAmbiencePaint } from "./ambience.js";
import { colorOf } from "./glworld/color.js";
import type { Look, Rgb } from "./glworld/passes.js";
import { sunRays } from "./sunrays.js";
import { skyFlash } from "./weather.ts";

/** How long a change of the light takes (ms), and one of the sun's rays: about as long as the page's transitions. */
const TAKES = 100, SUN_TAKES = 200;

const rgb = (color: string): Rgb => { const [r, g, b] = colorOf(color) ?? [0, 0, 0]; return [r / 255, g / 255, b / 255]; };
const NEAR = { wide: 1.2, high: 1.2, middle: 0.4, colors: [rgb("#f2f6ff"), rgb("#b8ccff"), rgb("#6a7fb8")] } as const;
const FAR = { wide: 1.4, high: 1.2, middle: 0.6, colors: [rgb("#9fb4f0"), rgb("#4f5f8f"), rgb("#20283f")] } as const;

/** One step of a value on its way to another. The first is there at once. */
function eased(from: number | null, to: number, ms: number, takes: number): number {
  if (from === null) return to;
  const next = from + (to - from) * (1 - Math.exp(-Math.max(0, ms) / takes));
  return Math.abs(to - next) < 0.001 ? to : next;
}

const shown: Record<"fill" | "warm" | "cool" | "sun", number | null> = { fill: null, warm: null, cool: null, sun: null };
let last = 0;
/** (they fade away after the sun is gone) */
let flare: ReturnType<typeof getAmbiencePaint>["flare"] = null;

/** How the world is lit now. */
export function skylight(now: number, width: number, height: number): Look {
  const paint = getAmbiencePaint(), ms = now - last;
  last = now;
  for (const name of ["fill", "warm", "cool", "sun"] as const) shown[name] = eased(shown[name], paint.strength[name], ms, name === "sun" ? SUN_TAKES : TAKES);
  flare = paint.flare ?? flare;
  const sun = flare ? shown.sun! * flare.opacity : 0, flash = skyFlash(now);
  return {
    dark: shown.fill!, top: rgb(paint.fill[0]!), bottom: rgb(paint.fill[paint.fill.length - 1]!), warm: rgb(paint.warm), warmth: shown.warm!,
    cool: shown.cool!, coolIn: rgb(paint.cool[0]!), coolOut: rgb(paint.cool[1]!),
    sun, rays: sun > 0 && flare ? sunRays(flare, width, height, width / window.innerWidth) : null,
    flash: flash && { level: flash.level, x: flash.x, y: flash.y, ...(flash.far ? FAR : NEAR) },
  };
}
