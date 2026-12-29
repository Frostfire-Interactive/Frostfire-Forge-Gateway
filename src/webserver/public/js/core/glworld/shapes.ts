// What the graphics card has no picture of (shapes, text, blurred shadows) is painted by a 2D canvas, sent there, and
// drawn from there for as long as it looks the same.
import { colorOf } from "./color.js";
import { nothing, reach, reachRect, scaleOf, type Box, type Matrix } from "./placing.js";

type Point = "moveTo" | "lineTo" | "quadraticCurveTo" | "bezierCurveTo";
type Command = { name: Point | "arc" | "arcTo" | "ellipse" | "rect" | "roundRect" | "closePath"; points: number; args: readonly unknown[]; m: Matrix };

/** How many of a command's first numbers are places, by pairs. The rest are sizes and angles. */
const PLACES: Record<Command["name"], number> = { moveTo: 1, lineTo: 1, quadraticCurveTo: 2, bezierCurveTo: 3, arc: 1, arcTo: 2, ellipse: 1, rect: 1, roundRect: 1, closePath: 0 };

const round = (n: number): number => Math.round(n * 32) / 32;
const roundFine = (n: number): number => Math.round(n * 1e4) / 1e4;

/** The shape of a transform, without where it puts things. */
export const shapeOf = (m: Matrix): string => `${roundFine(m.a)},${roundFine(m.b)},${roundFine(m.c)},${roundFine(m.d)}`;

/** A place of the world as it lies from (left, top) of the screen. */
export const placeKey = (m: Matrix, x: number, y: number, left: number, top: number): string =>
  `${round(m.a * x + m.c * y + m.e - left)},${round(m.b * x + m.d * y + m.f - top)}`;

/** A path as it was said, to be said again to a 2D canvas. */
export class Path {
  readonly commands: Command[] = [];
  readonly box: Box = nothing();

  add(name: Command["name"], m: Matrix, args: readonly unknown[]): void {
    this.commands.push({ name, points: PLACES[name], args, m });
    const n = args as readonly number[], { box } = this;
    if (name === "rect" || name === "roundRect") reachRect(box, m, n[0]!, n[1]!, n[2]!, n[3]!);
    else if (name === "arc") reachRect(box, m, n[0]! - n[2]!, n[1]! - n[2]!, n[2]! * 2, n[2]! * 2);
    else if (name === "ellipse") {
      // (turned, it still lies within the circle round it)
      const r = Math.max(n[2]!, n[3]!), [rx, ry] = n[4] ? [r, r] : [n[2]!, n[3]!];
      reachRect(box, m, n[0]! - rx, n[1]! - ry, rx * 2, ry * 2);
    } else for (let i = 0; i < PLACES[name] * 2; i += 2) reach(box, m, n[i]!, n[i + 1]!);
  }

  /** Says it to a canvas on which (left, top) of the screen is the corner. */
  say(pen: CanvasRenderingContext2D, left: number, top: number): void {
    pen.beginPath();
    let set: Matrix | null = null;
    for (const { name, args, m } of this.commands) {
      if (m !== set) pen.setTransform(m.a, m.b, m.c, m.d, m.e - left, m.f - top);
      set = m;
      (pen[name] as (...args: unknown[]) => void)(...args);
    }
  }

  /** Two paths with the same key look the same from (left, top). */
  key(left: number, top: number): string {
    let key = "", shape: Matrix | null = null;
    for (const { name, points, args, m } of this.commands) {
      if (m !== shape) key += `|${shapeOf(m)}`;
      shape = m;
      key += name;
      for (let i = 0; i < points * 2; i += 2) key += ` ${placeKey(m, args[i] as number, args[i + 1] as number, left, top)}`;
      for (let i = points * 2; i < args.length; i++) key += ` ${typeof args[i] === "number" ? roundFine(args[i] as number) : String(args[i])}`;
    }
    return key;
  }
}

/** What a shape is painted with, as the 2D canvas has it. */
export type Brush = {
  fill: string | CanvasGradient | CanvasPattern;
  stroke: string | CanvasGradient | CanvasPattern;
  lineWidth: number;
  lineCap: CanvasLineCap;
  lineJoin: CanvasLineJoin;
  miterLimit: number;
  dash: readonly number[];
  dashOffset: number;
  font: string;
  align: CanvasTextAlign;
  baseline: CanvasTextBaseline;
  shadowColor: string;
  shadowBlur: number;
  shadowX: number;
  shadowY: number;
  filter: string;
};

/** A line from one place of the screen to another. */
export type Line = { x: number; y: number; toX: number; toY: number };

/** The line a path is, or null when it is anything else. */
export function lineOf(path: Path): Line | null {
  const { commands } = path;
  if (commands.length < 2 || commands.length > 4) return null;
  let from: [number, number] | null = null, to: [number, number] | null = null;
  for (const [i, { name, args, m }] of commands.entries()) {
    if (name !== (i ? "lineTo" : "moveTo")) return null;
    const [x, y] = args as [number, number], at: [number, number] = [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f];
    if (!from) from = at;
    else if (to ? at[0] !== to[0] || at[1] !== to[1] : at[0] !== from[0] || at[1] !== from[1]) {
      if (to) return null;
      to = at;
    }
  }
  return from && to ? { x: from[0], y: from[1], toX: to[0], toY: to[1] } : null;
}

/** Whether a transform makes everything larger alike and turns it, no more. */
export const evenly = (m: Matrix): boolean => Math.abs(m.a * m.c + m.b * m.d) < 1e-6 && Math.abs(Math.hypot(m.a, m.b) - Math.hypot(m.c, m.d)) < 1e-6;

/** The whole circle a path is, on the screen, or null when it is anything else. */
export function circleOf(path: Path): { x: number; y: number; radius: number } | null {
  const [first, second] = path.commands;
  if (first?.name !== "arc" || path.commands.length > 2 || (second && second.name !== "closePath")) return null;
  const { m } = first, [x, y, radius, from, to] = first.args as [number, number, number, number, number];
  if (Math.abs(to - from) < Math.PI * 2 - 1e-6 || !evenly(m)) return null;
  return { x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f, radius: radius * scaleOf(m) };
}

const upright = (m: Matrix): boolean => m.b === 0 && m.c === 0 && m.a > 0 && evenly(m);

/** The slice of a circle a path is, from its middle out, on the screen, or null when it is anything else. `half`: how far it goes to each side of `angle`. */
export function sliceOf(path: Path): { x: number; y: number; radius: number; angle: number; half: number } | null {
  const [first, second, third] = path.commands;
  if (path.commands.length !== 3 || first!.name !== "moveTo" || second!.name !== "arc" || third!.name !== "closePath") return null;
  const { m } = second!, [x, y, radius, from, to, back] = second!.args as [number, number, number, number, number, boolean?];
  if (back || !upright(m) || first!.args[0] !== x || first!.args[1] !== y || first!.m.a !== m.a || first!.m.e !== m.e || first!.m.f !== m.f || !(to > from) || to - from >= Math.PI * 2) return null;
  return { x: m.a * x + m.e, y: m.d * y + m.f, radius: radius * m.a, angle: (from + to) / 2, half: (to - from) / 2 };
}

/** The ring a path is, a circle with another taken out of its middle, on the screen, or null when it is anything else. */
export function ringOf(path: Path): { x: number; y: number; radius: number; hole: number } | null {
  const [one, two] = path.commands;
  if (path.commands.length !== 2 || one!.name !== "arc" || two!.name !== "arc") return null;
  const { m } = one!, [x, y, radius, from, to, back] = one!.args as [number, number, number, number, number, boolean?], [x2, y2, hole, from2, to2, back2] = two!.args as [number, number, number, number, number, boolean?];
  if (!upright(m) || two!.m.e !== m.e || two!.m.f !== m.f || two!.m.a !== m.a || x !== x2 || y !== y2 || back || !back2 || from || from2 || to < Math.PI * 2 - 1e-6 || to2 < Math.PI * 2 - 1e-6 || hole > radius) return null;
  return { x: m.a * x + m.e, y: m.d * y + m.f, radius: radius * m.a, hole: hole * m.a };
}

/** The rect a path of four lines is, however it is turned: `m` puts one of `w` by `h` where it is on the screen. Null when it is anything else. */
export function boxOf(path: Path): { m: Matrix; w: number; h: number } | null {
  const { commands } = path;
  if (commands.length !== 5 || commands[0]!.name !== "moveTo" || commands[4]!.name !== "closePath") return null;
  const at: [number, number][] = [];
  for (const { name, args, m } of commands.slice(0, 4)) {
    if (at.length && name !== "lineTo") return null;
    const [x, y] = args as [number, number];
    at.push([m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f]);
  }
  const [a, b, c, d] = at as [[number, number], [number, number], [number, number], [number, number]], ux = b[0] - a[0], uy = b[1] - a[1], vx = d[0] - a[0], vy = d[1] - a[1], w = Math.hypot(ux, uy), h = Math.hypot(vx, vy);
  if (Math.abs(b[0] + vx - c[0]) > 0.01 || Math.abs(b[1] + vy - c[1]) > 0.01 || Math.abs(ux * vx + uy * vy) > 1e-3 * w * h) return null;
  return { m: w && h ? { a: ux / w, b: uy / w, c: vx / h, d: vy / h, e: a[0], f: a[1] } : { a: 1, b: 0, c: 0, d: 1, e: a[0], f: a[1] }, w: h ? w : 0, h: w ? h : 0 };
}

const tiles = new WeakMap<object, { image: HTMLCanvasElement; m: Matrix }>();

/** Notes what a pattern is made of and where it is put, when it goes on to all sides. */
export function followPattern(pattern: CanvasPattern, image: CanvasImageSource, repeat: string | null): CanvasPattern {
  if (!(image instanceof HTMLCanvasElement) || (repeat && repeat !== "repeat")) return pattern;
  const tile = { image, m: { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 } }, put = pattern.setTransform.bind(pattern);
  pattern.setTransform = (to?: DOMMatrix2DInit) => {
    put(to);
    tile.m = { a: to?.a ?? to?.m11 ?? 1, b: to?.b ?? to?.m12 ?? 0, c: to?.c ?? to?.m21 ?? 0, d: to?.d ?? to?.m22 ?? 1, e: to?.e ?? to?.m41 ?? 0, f: to?.f ?? to?.m42 ?? 0 };
  };
  tiles.set(pattern, tile);
  return pattern;
}

/** The picture of a pattern that is not turned, and which part of it a rect shows (in its pixels). Null for any other ink. */
export function tileOf(ink: Brush["fill"], x: number, y: number, w: number, h: number): { image: HTMLCanvasElement; part: [number, number, number, number] } | null {
  const tile = typeof ink === "string" ? undefined : tiles.get(ink);
  if (!tile || tile.m.b || tile.m.c || !tile.m.a || !tile.m.d) return null;
  const { image, m } = tile;
  return { image, part: [(x - m.e) / m.a, (y - m.f) / m.d, w / m.a, h / m.d] };
}

/** What a gradient was made of, so that two alike can be told to be. */
type Fade = { places: number[]; sizes: number[]; stops: string; colors: [at: number, color: string][] };
const fades = new WeakMap<object, Fade>();

/** Notes what is added to a gradient. `places` are its points, two numbers each. */
export function follow(gradient: CanvasGradient, places: number[], sizes: number[]): CanvasGradient {
  const fade: Fade = { places, sizes, stops: "", colors: [] }, add = gradient.addColorStop.bind(gradient);
  gradient.addColorStop = (at, color) => { add(at, color); fade.stops += `;${at} ${color}`; fade.colors.push([at, color]); };
  fades.set(gradient, fade);
  return gradient;
}

/** A fade that is round about one middle, as the card draws it: its colors as strong as they can be, and how strong they are.
 *  (One that only grows brighter and dimmer keeps its colors that way.) Null for any other. */
export function roundFade(ink: Brush["fill"]): { x: number; y: number; radius: number; alpha: number; key: string; stops: [at: number, color: string][] } | null {
  const fade = typeof ink === "string" ? undefined : fades.get(ink);
  if (!fade || fade.sizes.length !== 2 || !(fade.sizes[0]! >= 0) || !(fade.sizes[1]! > fade.sizes[0]!)) return null;
  const [x, y, x1, y1] = fade.places as [number, number, number, number];
  if (x !== x1 || y !== y1) return null;
  const colors = fade.colors.map(([at, color]) => [at, colorOf(color)] as const), alpha = Math.max(0, ...colors.map(([, c]) => c?.[3] ?? 0));
  // (one that starts further out has its first color up to there, on a step of the row its colors are painted in)
  const from = Math.round((fade.sizes[0]! / fade.sizes[1]!) * 256) / 256;
  const stops = colors.map(([at, c]): [number, string] => [from + at * (1 - from), c && alpha ? `rgba(${c[0]},${c[1]},${c[2]},${Math.round((c[3] / alpha) * 500) / 500})` : "rgba(0,0,0,0)"]);
  return { x, y, radius: fade.sizes[1]!, alpha, key: stops.join(";"), stops };
}

/** A color or gradient as part of a key; null for one that nothing is known of. */
export function inkKey(ink: Brush["fill"], m: Matrix, left: number, top: number): string | null {
  if (typeof ink === "string") return ink;
  const fade = fades.get(ink);
  if (!fade) return null;
  let key = shapeOf(m);
  for (let i = 0; i < fade.places.length; i += 2) key += ` ${placeKey(m, fade.places[i]!, fade.places[i + 1]!, left, top)}`;
  return `${key} ${fade.sizes.map(roundFine)}${fade.stops}`;
}

export const lineKey = (b: Brush): string => `${b.lineWidth},${b.lineCap},${b.lineJoin},${b.miterLimit},${b.dash},${b.dashOffset}`;

/** The shadow and filter that go with what is painted; "" for none. */
export const hazeKey = (b: Brush): string => `${b.shadowBlur || b.shadowX || b.shadowY ? `${b.shadowColor},${b.shadowBlur},${b.shadowX},${b.shadowY}` : ""}${b.filter === "none" ? "" : b.filter}`;

/** How many pixels a brush paints past the edge of a shape. */
export function spillOf(b: Brush, m: Matrix, stroked: boolean): number {
  // (a sharp corner reaches as far as its miter does)
  const line = stroked ? (b.lineWidth / 2) * scaleOf(m) * (b.lineJoin === "miter" ? Math.min(b.miterLimit, 4) : 1.5) : 0;
  const shadow = b.shadowBlur || b.shadowX || b.shadowY ? b.shadowBlur * 1.5 + Math.max(Math.abs(b.shadowX), Math.abs(b.shadowY)) : 0;
  const blur = b.filter === "none" ? 0 : (Number(/blur\(([\d.]+)px\)/.exec(b.filter)?.[1]) || 0) * 3;
  return Math.ceil(line + shadow + blur) + 1;
}

/** Hands a brush to a 2D canvas. */
export function take(pen: CanvasRenderingContext2D, b: Brush): void {
  pen.fillStyle = b.fill;
  pen.strokeStyle = b.stroke;
  pen.lineWidth = b.lineWidth;
  pen.lineCap = b.lineCap;
  pen.lineJoin = b.lineJoin;
  pen.miterLimit = b.miterLimit;
  pen.setLineDash(b.dash as number[]);
  pen.lineDashOffset = b.dashOffset;
  if (pen.font !== b.font) pen.font = b.font;
  pen.textAlign = b.align;
  pen.textBaseline = b.baseline;
  pen.shadowColor = b.shadowColor;
  pen.shadowBlur = b.shadowBlur;
  pen.shadowOffsetX = b.shadowX;
  pen.shadowOffsetY = b.shadowY;
  pen.filter = b.filter;
}
