// The mark of a dungeon on the maps: the swirl of its portal (portalfx.ts), small and slowly turning, in the
// color the game settings give a dungeon or a raid (gamelooks.ts).
import { iconColor } from "./gamelooks.js";

/** How big round a swirl is (px) on the minimap, and on the world map from far and closer in. */
export const SWIRL_RADIUS = 9, SWIRL_FAR = 9, SWIRL_NEAR = 13;
/** The time of one turn (ms). */
const TURN_MS = 9000;
/** Arms of light, and how far they are wound round from the rim to the eye (radians). */
const ARMS = 2, WIND = 5.2;
/** From the dark between the arms to the light of them, and the eye; its edge, its glow, and the ink of a name beside it. */
export interface Hue { deep: number[]; light: number[]; eye: number[]; edge: string; glow: string; ink: string }

/** The shades of a swirl of `color` ("#rrggbb"), which is the dark between its arms. */
export function swirlHue(color: string): Hue {
  const deep = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));
  const high = Math.max(...deep) / 255, low = Math.min(...deep) / 255, span = high - low, [r, g, b] = deep.map((c) => c / 255) as [number, number, number];
  const lightness = (high + low) / 2, strength = span === 0 ? 0 : span / (1 - Math.abs(2 * lightness - 1));
  const turn = span === 0 ? 0 : high === r ? ((g - b) / span + 6) % 6 : high === g ? (b - r) / span + 2 : (r - g) / span + 4;
  // The same color lighter: `more` of its strength, or it would look washed out, and turned back `by` sixths of a circle.
  const lighter = (to: number, more = 1, by = 0): number[] => {
    const s = Math.min(1, strength * more), part = s * Math.min(to, 1 - to);
    return [0, 8, 4].map((n) => {
      const k = (n + (turn + 6 - by) * 2) % 12;
      return Math.round((to - part * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255);
    });
  };
  const light = lighter(0.82, 1.25, 1 / 6), whiter = (share: number) => light.map((c) => Math.round(c + (255 - c) * share));
  const css = (c: number[]) => `rgb(${c.join(", ")})`;
  return { deep, light, eye: whiter(0.84), edge: css(whiter(0.6)), glow: `rgba(${lighter(Math.min(0.75, lightness + 0.26)).join(", ")}, 0.9)`, ink: css(whiter(0.48)) };
}

const hues = new Map<string, Hue>();
const hueOf = (raid: boolean): { color: string; hue: Hue } => {
  const color = iconColor(raid ? "raid" : "dungeon");
  let hue = hues.get(color);
  if (!hue) hues.set(color, hue = swirlHue(color));
  return { color, hue };
};
/** The color a name beside a swirl is written in. */
export const swirlInk = (raid = false): string => hueOf(raid).hue.ink;
/** Room round the swirl for its glow. */
const MARGIN = 5;

/** The color of a swirl of shades `hue`, `r` (0 the eye, 1 the rim) out from its middle, at angle `theta`. */
export function swirlColor(r: number, theta: number, hue: Hue): [number, number, number] {
  const { deep, light, eye: middle } = hue;
  const band = 0.5 + 0.5 * Math.sin(ARMS * (theta + WIND * Math.sqrt(r)));
  const arm = band * band * (1 - 0.35 * r), eye = Math.exp(-((r / 0.26) ** 2));
  return [0, 1, 2].map((c) => {
    const body = deep[c]! + (light[c]! - deep[c]!) * arm;
    return Math.round(body + (middle[c]! - body) * eye);
  }) as [number, number, number];
}

interface Stamp { swirl: HTMLCanvasElement; ring: HTMLCanvasElement; size: number }
const stamps = new Map<string, Stamp>();

function stampOf(radius: number, density: number, raid: boolean): Stamp {
  const { color, hue } = hueOf(raid), key = `${radius}|${density}|${color}`, kept = stamps.get(key);
  if (kept) return kept;
  const size = (radius + MARGIN) * 2, pixels = Math.ceil(size * density), middle = pixels / 2, reach = radius * density;
  const canvas = () => Object.assign(document.createElement("canvas"), { width: pixels, height: pixels });
  const swirl = canvas(), ring = canvas();
  const s = swirl.getContext("2d"), g = ring.getContext("2d");
  if (s && g) {
    const image = s.createImageData(pixels, pixels);
    for (let y = 0; y < pixels; y++) for (let x = 0; x < pixels; x++) {
      const dx = x + 0.5 - middle, dy = y + 0.5 - middle, d = Math.hypot(dx, dy);
      if (d > reach) continue;
      image.data.set([...swirlColor(d / reach, Math.atan2(dy, dx), hue), 255], (y * pixels + x) * 4);
    }
    s.putImageData(image, 0, 0);
    // What does not turn: a soft glow of its color under it, and a thin light edge as the pins have.
    g.shadowColor = hue.glow;
    g.shadowBlur = 4 * density;
    g.lineWidth = 1.4 * density;
    g.strokeStyle = hue.edge;
    g.beginPath();
    g.arc(middle, middle, reach, 0, Math.PI * 2);
    g.stroke();
  }
  const stamp = { swirl, ring, size };
  stamps.set(key, stamp);
  return stamp;
}

/** Draws a dungeon's swirl, or a raid's, with its middle at (x, y). */
export function drawMapSwirl(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, raid = false, now = performance.now()): void {
  // At the screen's own pixels, so it is as sharp as the map under it.
  const { swirl, ring, size } = stampOf(radius, Math.min(3, Math.max(1, ctx.getTransform().a || 1, window.devicePixelRatio || 1)), raid);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.translate(x, y);
  ctx.save();
  // It turns the way its arms lead in.
  ctx.rotate(((now % TURN_MS) / TURN_MS) * Math.PI * 2);
  ctx.drawImage(swirl, -size / 2, -size / 2, size, size);
  ctx.restore();
  ctx.drawImage(ring, -size / 2, -size / 2, size, size);
  ctx.restore();
}
