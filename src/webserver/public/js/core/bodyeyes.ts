import { isGlowing, queueGlow } from "./glowqueue.js";

// Burning eyes a buff gives a character (bodylook.ts): the light of the eyes in the head's own picture takes the color and
// glows, and wisps of it rise off them. From behind there are no eyes, so nothing.

export type Rgb = readonly [number, number, number];
/** The px of the eyes that are light, how light each is (0 to 1), and the middle of each eye. */
export interface Eyes { pixels: Array<[number, number, number]>; middles: Array<[number, number]> }

/** Finds the eyes in the px of a head: what is light and colder than any skin, and not covered by what is drawn `over` it. */
export function eyesIn(data: Uint8ClampedArray, width: number, height: number, over: Uint8ClampedArray | null = null): Eyes | null {
  const pixels: Eyes["pixels"] = [], groups: Array<Array<[number, number]>> = [];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4, r = data[i]!, g = data[i + 1]!, b = data[i + 2]!;
    if (data[i + 3]! < 200 || b < 150 || b - r < 15 || (over && over[i + 3]! > 100)) continue;
    pixels.push([x, y, (r + g + b) / 765]);
    const near = groups.find((group) => group.some(([gx, gy]) => Math.abs(gx - x) <= 3 && Math.abs(gy - y) <= 3));
    if (near) near.push([x, y]);
    else groups.push([[x, y]]);
  }
  if (!pixels.length) return null;
  const mean = (values: number[]): number => values.reduce((a, b) => a + b, 0) / values.length + 0.5;
  return { pixels, middles: groups.map((group) => [mean(group.map(([x]) => x)), mean(group.map(([, y]) => y))]) };
}

/** px the glow about an eye reaches. */
const GLOW = 5.5;
const css = (color: Rgb, alpha: number): string => `rgba(${color.map(Math.round).join(", ")}, ${alpha})`;
const lighter = (color: Rgb, share: number): Rgb => [color[0] + (255 - color[0]) * share, color[1] + (255 - color[1]) * share, color[2] + (255 - color[2]) * share];

/** Paints the eyes and the glow about them on an empty picture as large as the character's. */
function paintEyes(g: CanvasRenderingContext2D, eyes: Eyes, color: Rgb): void {
  for (const [x, y] of eyes.middles) {
    const glow = g.createRadialGradient(x, y, 0, x, y, GLOW);
    glow.addColorStop(0, css(color, 0.6));
    glow.addColorStop(0.4, css(color, 0.24));
    glow.addColorStop(1, css(color, 0));
    g.fillStyle = glow;
    g.fillRect(x - GLOW, y - GLOW, GLOW * 2, GLOW * 2);
  }
  for (const [x, y, light] of eyes.pixels) {
    g.fillStyle = css(lighter(color, Math.max(0, (light - 0.7) * 3.2)), 1);
    g.fillRect(x, y, 1, 1);
  }
}

/** Wisps off each eye at once, how long one rises (ms) and how far (px), how large it is at first, and how much of it there is. */
const WISPS = 7, RISES = 1050, HIGH = 11, LARGE = 5, STRONG = 0.5;
const dots = new Map<string, HTMLCanvasElement>();

function dotOf(color: Rgb): HTMLCanvasElement {
  const key = color.join();
  let dot = dots.get(key);
  if (dot) return dot;
  dots.set(key, (dot = document.createElement("canvas")));
  dot.width = dot.height = 32;
  const g = dot.getContext("2d")!, soft = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  soft.addColorStop(0, css(color, 1));
  soft.addColorStop(0.45, css(color, 0.5));
  soft.addColorStop(1, css(color, 0));
  g.fillStyle = soft;
  g.fillRect(0, 0, 32, 32);
  return dot;
}

/** How much of them shines through the night. */
const SHINES = 0.7;
/** The eyes and the glow about them, which stay as they are: painted once for each picture of a head. */
const stills = new WeakMap<Eyes, { of: string; canvas: HTMLCanvasElement }>();

function stillOf(eyes: Eyes, color: Rgb, width: number, height: number): HTMLCanvasElement {
  const of = `${color}|${width}|${height}`, have = stills.get(eyes);
  if (have?.of === of) return have.canvas;
  const canvas = document.createElement("canvas");
  Object.assign(canvas, { width, height });
  paintEyes(canvas.getContext("2d")!, eyes, color);
  stills.set(eyes, { of, canvas });
  return canvas;
}

/** Draws the burning eyes over a character's picture, which is `width` by `height` and drawn `at` (x, y, width, height). The
 *  wisps that rise off them and thin out above go along with the head: nothing stays behind. Each is the same dot drawn once
 *  more, as a picture of them all would have to be painted and sent to the graphics card for everyone, all the time. */
export function drawEyes(context: CanvasRenderingContext2D, eyes: Eyes, color: Rgb, now: number, width: number, height: number, at: readonly [number, number, number, number]): void {
  const still = stillOf(eyes, color, width, height), dot = dotOf(color), alpha = context.globalAlpha, [left, top, wide, tall] = at, sx = wide / width, sy = tall / height;
  const matrix = isGlowing() ? context.getTransform() : null;
  const show = (picture: HTMLCanvasElement, x: number, y: number, w: number, h: number, light: number): void => {
    context.globalAlpha = light;
    context.drawImage(picture, x, y, w, h);
    if (matrix) queueGlow(matrix, picture, x, y, w, h, light * SHINES);
  };
  context.imageSmoothingEnabled = true;
  show(still, left, top, wide, tall, alpha);
  for (const [eye, [mx, my]] of eyes.middles.entries()) for (let n = 0; n < WISPS; n++) {
    const run = now / RISES + n / WISPS + eye * 0.37, age = run % 1, turn = Math.floor(run) * 2.4 + n * 1.9 + eye * 3;
    const size = LARGE * (1 - age * 0.7), high = HIGH * (0.8 + 0.2 * Math.sin(turn)) * age;
    // (one line of smoke that bends as it goes up, not dots each on their own way)
    const across = Math.sin(now / 420 + eye * 2 - age * 4) * 1.7 * age + Math.sin(turn) * 0.5 * age;
    const x = mx + across - size / 2, y = my - 0.5 - high - size * 0.7;
    show(dot, left + x * sx, top + y * sy, size * sx, size * 1.4 * sy, alpha * STRONG * Math.min(1, age * 6) * (1 - age) ** 1.3);
  }
  context.globalAlpha = alpha;
}
