import { PLAIN, type ShownBody } from "./bodylook.js";

// The player, creature or NPC under the mouse is brighter, with a trace of light along the edge of the body (bodylook.ts), so it is seen
// who a click would pick. It comes and goes over a moment.

/** How much brighter the body is, and the color and amount of the light along its edge, from 0 to 1. */
const BRIGHT = 0.22, LIGHT = [255, 244, 214] as const, EDGE = 0.15;
/** ms from none to all of it. */
const CHANGE_MS = 120;

let mouse: { x: number; y: number } | null = null;
/** Where on the game's canvas the mouse is, or null while it is over a window or gone. */
export const mouseOver = (spot: { x: number; y: number } | null): void => { mouse = spot; };
export const mouseSpot = (): { x: number; y: number } | null => mouse;

let under: object | null = null;
const lights = new WeakMap<object, { share: number; at: number }>();
/** Who is under the mouse, set once a frame: they walk under it, and it over them. */
export function hoverOver(host: object | null, now = performance.now()): void {
  under = host;
  if (host && !lights.has(host)) lights.set(host, { share: 0, at: now });
}

/** `look`, how buffs change the body of `host`, with the light of the mouse on it. A body that has a light along its edge keeps its color. */
export function hoverLook(host: object, look: ShownBody | null, now = performance.now()): ShownBody | null {
  const light = lights.get(host);
  if (!light) return look;
  const step = Math.max(0, now - light.at) / CHANGE_MS;
  light.share = host === under ? Math.min(1, light.share + step) : Math.max(0, light.share - step);
  light.at = now;
  if (light.share <= 0) {
    if (host !== under) lights.delete(host);
    return look;
  }
  const body = look ?? PLAIN;
  return { ...body, edge: body.rim > 0 ? body.edge : LIGHT, rim: Math.min(1, body.rim + EDGE * light.share), bright: BRIGHT * light.share };
}
