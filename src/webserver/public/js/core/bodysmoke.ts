// The smoke a buff puts about a character (bodylook.ts): soft wisps that come off the body all the time. Each one is on its
// own from then on: it rises, curls, grows and thins out where it is in the world, so a character on the move is
// swept clear of its smoke, which is left on the way, and one that stands is wrapped in it.

import { isGlowing, queueSprite } from "./glowqueue.js";

export type Rgb = readonly [number, number, number];
export interface SmokeColors { dark: Rgb; light: Rgb; light2: Rgb }

/** px a side of a wisp's picture, and how many different ones there are. */
const PICTURE = 32, SHAPES = 8;

const step = (from: number, to: number, v: number): number => {
  const s = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return s * s * (3 - 2 * s);
};

/** How much of each px of a wisp is smoke, from 0 to 1: thick in the middle, ragged and soft toward its edge. */
export function wisp(shape: number): Float32Array {
  const out = new Float32Array(PICTURE * PICTURE);
  // a few waves across each other, different for each shape
  const wave = (x: number, y: number, k: number): number => Math.sin(x * k * Math.cos(shape * 1.9 + k) + y * k * Math.sin(shape * 1.9 + k) + shape * 2.7 + k * 5);
  for (let row = 0; row < PICTURE; row++) for (let column = 0; column < PICTURE; column++) {
    const x = ((column + 0.5) / PICTURE) * 2 - 1, y = ((row + 0.5) / PICTURE) * 2 - 1;
    const bx = x + 0.16 * wave(y, x, 3.1), by = y + 0.16 * wave(x, y, 2.6), ragged = (wave(bx, by, 4.3) + wave(by, bx, 6.1) * 0.6) * 0.16;
    out[row * PICTURE + column] = step(0, 0.95, 1 - Math.hypot(bx * 1.25, by) + ragged) * step(1, 0.7, Math.hypot(x, y));
  }
  return out;
}

/** A sheet for each set of colors: the shapes side by side, a row for each color. One picture, so that a crowd's wisps are
 *  drawn in one go. The colors longest unused go first. */
const TINTS = ["dark", "light", "light2"] as const;
const sheets = new Map<string, HTMLCanvasElement>();
const SHEETS = 8;

function sheetOf(colors: SmokeColors): HTMLCanvasElement {
  const key = `${colors.dark}|${colors.light}|${colors.light2}`;
  let sheet = sheets.get(key);
  if (sheet) return sheet;
  sheet = document.createElement("canvas");
  sheet.width = PICTURE * SHAPES;
  sheet.height = PICTURE * TINTS.length;
  const g = sheet.getContext("2d")!;
  for (let shape = 0; shape < SHAPES; shape++) {
    const alpha = wisp(shape), image = g.createImageData(PICTURE, PICTURE);
    TINTS.forEach((tint, row) => {
      for (let i = 0; i < alpha.length; i++) image.data.set([...colors[tint], alpha[i]! * 255], i * 4);
      g.putImageData(image, shape * PICTURE, row * PICTURE);
    });
  }
  if (sheets.size >= SHEETS) sheets.delete(sheets.keys().next().value!);
  sheets.set(key, sheet);
  return sheet;
}

/** One wisp: where it came off the body, how much it goes along with it at first (0 to 1) and which way, and what it does from then on. */
export interface Wisp {
  x: number; y: number; cling: number; since: number; life: number;
  rise: number; sway: number; turn: number; from: number; to: number;
  shape: number; tint: number; front: boolean;
  /** The way the body went with it (a unit), once it went anywhere. */
  way?: readonly [number, number];
  /** Where the soles were when it came off (y): the ground it is over, which goes with it while the body takes it along. */
  ground: number;
  /** It is drawn on its own in this frame, not with the character (smokedepth.ts). */
  apart?: boolean;
}
interface Smoke {
  x: number; feet: number; at: number; owed: number; wisps: Wisp[]; gone: [number, number];
  /** How it was drawn last, and the line the character is sorted by: over the soles by `under`. */
  colors?: SmokeColors; alpha: number; line?: number; under?: number;
}
const smokes = new WeakMap<object, Smoke>();

/** Wisps a second off a body that stands, and for each px of its way. */
const STANDING = 130, WALKING = 1;
/** The longest life of a wisp in ms, how fast the body loses its hold on it (1/s), and a step too long to be a walk (a warp). */
const LIFE = 950, LOOSE = 3, WARP = 96;
/** The way of a body is that of its last steps (ms), and it has one from so many px of them on; past this much of a turn (a cosine) it lets go of the smoke. */
const STEPS = 40, GOES = 1.5, TURNS = 0.96;
/** A character not drawn for so long (ms) is wrapped in smoke at once when it is again. */
const AWAY = 300;

function born(x: number, feet: number, since: number, size: number, random: () => number): Wisp {
  // most of it low on the body, and some of that before the legs
  const high = random() ** 1.7 * 30, front = high < 16 && random() < 0.5, tint = random();
  return {
    x: x + (random() * 2 - 1) * (front ? 9 : 11.5 - high * 0.08) * size, y: feet - (high + 1) * size,
    cling: front ? 1 : 0.85, since, life: LIFE * (0.6 + random() * 0.4),
    rise: (11 + random() * 15) * size, sway: (1.5 + random() * 2.5) * size, turn: random() * Math.PI * 2,
    from: (13 + random() * 5) * size, to: (23 + random() * 9) * size,
    shape: Math.floor(random() * SHAPES), tint: tint < 0.6 ? 0 : tint < 0.85 ? 1 : 2, front, ground: feet,
  };
}

/** In a crowd each has less smoke: up to FULL characters have all of it, and none has less than LEAST. */
const FULL = 4, LEAST = 0.25, COUNT_MS = 500;
let seen = new Set<object>(), seenAt = 0, share = 1;
export function crowdShare(host: object, now: number): number {
  if (now - seenAt > COUNT_MS || now < seenAt) {
    share = Math.max(LEAST, Math.min(1, FULL / Math.max(1, seen.size)));
    seen = new Set();
    seenAt = now;
  }
  seen.add(host);
  return share;
}

/** The wisps of `host`, whose soles are at (x, feet) now: new ones have come off it since the last time, along its way. */
export function wispsOf(host: object, x: number, feet: number, now: number, size = 1, random: () => number = Math.random): readonly Wisp[] {
  let smoke = smokes.get(host);
  const many = crowdShare(host, now);
  if (!smoke || now - smoke.at > AWAY || Math.hypot(x - smoke.x, feet - smoke.feet) > WARP) {
    smokes.set(host, (smoke = { x, feet, at: now, owed: 0, wisps: [], gone: [0, 0], alpha: 0 }));
    for (let since = now - LIFE; since < now; since += 1000 / (STANDING * many)) smoke.wisps.push(born(x, feet, since, size, random));
  }
  const ms = now - smoke.at;
  if (ms > 0) {
    const dx = x - smoke.x, dy = feet - smoke.feet;
    const fade = Math.exp(-ms / STEPS), step = Math.hypot(dx, dy);
    smoke.gone = [smoke.gone[0] * fade + dx, smoke.gone[1] * fade + dy];
    const far = Math.hypot(...smoke.gone), way: readonly [number, number] | null = far > GOES ? [smoke.gone[0] / far, smoke.gone[1] / far] : null;
    // the body takes its smoke along, less and less of it; when it stops, so does that, and nothing flies on ahead.
    // When it turns, the smoke of the way before stays where it is, and what comes off from then on goes the new way
    if (step > 0) for (const w of smoke.wisps) {
      if (way && !w.way) w.way = way;
      else if (way && w.way && way[0] * w.way[0] + way[1] * w.way[1] < TURNS) w.cling = 0;
      if (w.cling === 0) continue;
      const along = w.way ? Math.max(0, (dx * w.way[0] + dy * w.way[1]) / step) : 1;
      const held = w.cling * along * Math.exp((-LOOSE * (now - w.since)) / 1000);
      w.x += dx * held;
      w.y += dy * held;
      w.ground += dy * held;
    }
    const due = ((ms / 1000) * STANDING + (step / size) * WALKING) * many, start = smoke.owed;
    smoke.owed += due;
    for (let n = 1; n <= smoke.owed; n++) {
      const share = Math.min(1, Math.max(0, (n - start) / due));
      const w = born(smoke.x + dx * share, smoke.feet + dy * share, smoke.at + ms * share, size, random);
      w.x += dx * (1 - share) * w.cling;
      w.y += dy * (1 - share) * w.cling;
      w.ground += dy * (1 - share) * w.cling;
      smoke.wisps.push(w);
    }
    smoke.owed %= 1;
    Object.assign(smoke, { x, feet, at: now });
    smoke.wisps = smoke.wisps.filter((w) => now - w.since < w.life);
  }
  return smoke.wisps;
}

/** Where a wisp is now, how large, how much of it is left (0 to 1), and how much wider than high it is. */
export function wispAt(w: Wisp, now: number): { x: number; y: number; size: number; left: number; lean: number } {
  const t = Math.max(0, now - w.since) / 1000, age = Math.min(1, (t * 1000) / w.life);
  return {
    x: w.x + Math.sin(w.turn + t * 3.2) * w.sway * age, y: w.y - w.rise * t,
    size: w.from + (w.to - w.from) * age, left: step(0, 0.1, age) * (1 - step(0.25, 1, age)), lean: 0.16 * Math.sin(w.turn * 2 + t * 4),
  };
}

/** Where the smoke of `host` reaches (left, top, right, bottom), with the way it can go until it is drawn next; null when it has none. */
export function smokeReach(host: object, now: number): [number, number, number, number] | null {
  const smoke = smokes.get(host);
  if (!smoke || now - smoke.at > AWAY || !smoke.wisps.length) return null;
  const reach: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const w of smoke.wisps) {
    const { x, y, size } = wispAt(w, now), half = size * 0.6 + 8;
    reach[0] = Math.min(reach[0], x - half);
    reach[1] = Math.min(reach[1], y - half);
    reach[2] = Math.max(reach[2], x + half);
    reach[3] = Math.max(reach[3], y + half);
  }
  return reach;
}

/** How much a wisp covers at its thickest, behind the body and before it. */
const BEHIND = 0.42, BEFORE = 0.18;
/** px from the middle of the character from which a lit wisp behind it shines at night. */
const BESIDE = [7, 13] as const;

/** The smoke of `host`, all of it to be drawn with it again, and how far the line it is sorted by (`line`, now) is under its soles; null
 *  when there is none yet. */
export function trailOf(host: object, line: number, now: number): { wisps: readonly Wisp[]; under: number } | null {
  const smoke = smokes.get(host);
  if (!smoke || !smoke.colors || now - smoke.at > AWAY) return null;
  for (const w of smoke.wisps) w.apart = false;
  // (the soles were last drawn with the line of the frame before, and go up and down a little with each step)
  if (smoke.line !== undefined) {
    const under = smoke.line - smoke.feet;
    smoke.under = smoke.under === undefined || Math.abs(under - smoke.under) > 8 ? under : smoke.under + (under - smoke.under) * 0.05;
  }
  smoke.line = line;
  return smoke.under === undefined ? null : { wisps: smoke.wisps, under: smoke.under };
}

/** Draws wisps of `host` away from it, as strongly as its smoke was drawn last. `shines`: the lit ones shine at night. */
export function drawWisps(context: CanvasRenderingContext2D, host: object, wisps: readonly Wisp[], now: number, shines: boolean): void {
  const smoke = smokes.get(host);
  if (!smoke?.colors) return;
  paint(context, wisps, smoke.colors, now, smoke.alpha, shines ? () => 1 : null);
}

/** `lit`: how much of a wisp's light is seen at night, by its place; null when none is. */
function paint(context: CanvasRenderingContext2D, wisps: readonly Wisp[], colors: SmokeColors, now: number, alpha: number, lit: ((x: number) => number) | null): void {
  const sheet = sheetOf(colors), dark = lit && isGlowing(), was = context.globalAlpha;
  let matrix: DOMMatrix | null = null;
  for (const w of wisps) {
    const at = wispAt(w, now), shown = alpha * at.left * (w.front ? BEFORE : BEHIND);
    if (shown < 0.004) continue;
    const wide = at.size * (1 + at.lean), high = at.size * (1 - at.lean), column = w.shape * PICTURE, row = w.tint * PICTURE;
    context.globalAlpha = shown;
    context.drawImage(sheet, column, row, PICTURE, PICTURE, at.x - wide / 2, at.y - high / 2, wide, high);
    if (!dark || w.tint === 0) continue;
    const shine = shown * (w.front ? 0.5 : 0.8 * lit(at.x));
    if (shine > 0.004) queueSprite(matrix ??= context.getTransform(), { canvas: sheet, x: column, y: row, size: at.size, half: at.size / 2, shared: true, fine: PICTURE / at.size }, at.x, at.y, shine);
  }
  context.globalAlpha = was;
}

/** Draws the wisps behind the character, or those before its legs. The lit ones shine at night (glowqueue.ts). `still`: as they are,
 *  for a second picture of the character: only the first one moves them on, and leaves out those drawn apart. */
export function drawSmoke(context: CanvasRenderingContext2D, host: object, colors: SmokeColors, now: number, x: number, feet: number, size: number, front: boolean, still = false): void {
  const alpha = context.globalAlpha, wisps = still ? smokes.get(host)?.wisps ?? [] : wispsOf(host, x, feet, now, size);
  if (!still) Object.assign(smokes.get(host)!, { colors, alpha });
  paint(context, wisps.filter((w) => w.front === front && (still || !w.apart)), colors, now, alpha, (at) => step(BESIDE[0] * size, BESIDE[1] * size, Math.abs(at - x)));
}
