/** Particles that are cut to a shape: a streak, a shard, a tongue of flame, a torn wisp. They have a hard edge, a hot middle and
 *  a deeper rim, and they do not turn see-through as they end but are eaten away from the edges in. No page needed for the pixels. */

/** The shapes, and whether each points the way it moves (the others lie as they fall, and may tumble). */
const POINTS = { spark: true, flame: true, drop: true, bolt: false, shard: true, slash: false, orb: false, nova: false, wisp: false, leaf: false, chip: false, smolder: false, ray: false, rune: false, toll: false } as const;
export type CutShape = keyof typeof POINTS;
export const CUT_SHAPES = Object.keys(POINTS) as CutShape[];
export const isCut = (shape: unknown): shape is CutShape => typeof shape === "string" && Object.hasOwn(POINTS, shape);
/** Ground under a spell or an ability smolders all over (bossareas.ts), rather than having these strewn on it. */
export const smolders = (particle: { shape?: string }): boolean => particle.shape === "smolder";
/** Shapes that never turn: a cross of light stands upright, and a ring of sound has no way to lie. */
export const standsUp = (shape: unknown): boolean => shape === "ray" || shape === "toll";
/** Shapes that a blow throws open: they are nearly as large as they get at once, and linger there. */
export const throwsOpen = (shape: unknown): boolean => shape === "nova" || shape === "slash" || shape === "ray" || shape === "toll" || shape === "rune";
export const pointsAlong = (shape: unknown): boolean => isCut(shape) && POINTS[shape];

/** Each shape is cut this many ways, so that a handful of them do not look stamped, and a life is this many pictures. */
export const CUT_WAYS = 3, CUT_STEPS = 8;
/** How much of the hot middle a particle has when it does not say. */
export const CUT_CORE = 0.5;
/** The share of its life the last of one takes to go: what is left of it is small by then. */
export const CUT_FADE_OUT = 0.12;

/** How far a hot middle goes to white: more, and pale colors are lost on snow. */
const WHITE = 4;

type Rgb = readonly [number, number, number];

const chance = (n: number, seed: number): number => {
  let h = Math.imul(n | 0, 374761393) ^ Math.imul(seed | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const ease = (t: number): number => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const clamp = (t: number): number => Math.min(1, Math.max(0, t));

/** Uneven all over, 0 to 1, without corners. */
function rough(x: number, y: number, seed: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), fx = ease(x - ix), fy = ease(y - iy), at = (a: number, b: number) => chance(a + b * 57, seed);
  return mix(mix(at(ix, iy), at(ix + 1, iy), fx), mix(at(ix, iy + 1), at(ix + 1, iy + 1), fx), fy);
}
const torn = (x: number, y: number, seed: number): number => rough(x, y, seed) * 0.6 + rough(x * 2.1 + 9, y * 2.1 + 4, seed + 1) * 0.4;

/** How far (u, v) is from the line between two points, and how far along it. */
function fromLine(u: number, v: number, ax: number, ay: number, bx: number, by: number): { off: number; along: number } {
  const dx = bx - ax, dy = by - ay, along = clamp(((u - ax) * dx + (v - ay) * dy) / (dx * dx + dy * dy || 1));
  return { off: Math.hypot(u - ax - dx * along, v - ay - dy * along), along };
}

/** The most a shape is wide on each side of its middle line, as a share of half its length: what "all the way in" is measured by. */
const THICK: Record<CutShape, number> = { spark: 0.13, shard: 0.24, flame: 0.36, wisp: 0.62, orb: 0.8, nova: 0.3, drop: 0.3, slash: 0.2, bolt: 0.075, leaf: 0.34, chip: 0.6, smolder: 1, ray: 0.17, rune: 0.1, toll: 0.1 };
/** How soft an edge is, as a share of that width, over the pixel every edge has. */
const SOFT: Partial<Record<CutShape, number>> = { wisp: 0.6, flame: 0.06, orb: 0.05, smolder: 0.3 };

/** How far inside a shape (u, v) is, in the same measure as u and v (less than 0 outside), and how much light falls on it there.
 *  It lies along u from -1 to 1 and points at 1. */
function inside(shape: CutShape, way: number, u: number, v: number): { deep: number; lit: number } {
  const seed = way * 31 + 7;
  switch (shape) {
    case "spark": {
      // a streak: a round head, and a tail to nothing
      const t = (u + 1) / 1.82, wide = THICK.spark * (t <= 0 ? 0 : t >= 1 ? 0 : Math.pow(t, 1.15) * Math.min(1, Math.sqrt((1 - t) * 9)));
      return { deep: wide > 0 ? wide - Math.abs(v) : -Math.hypot(Math.max(-1 - u, u - 0.82, 0), v), lit: t };
    }
    case "drop": {
      const t = (u + 1) / 1.9, wide = THICK.drop * (t <= 0 || t >= 1 ? 0 : Math.pow(t, 1.5) * Math.min(1, Math.sqrt((1 - t) * 4.2)));
      return { deep: wide > 0 ? wide - Math.abs(v) : -Math.hypot(Math.max(-1 - u, u - 0.9, 0), v), lit: v < 0 ? 1 : 0.45 };
    }
    case "shard": {
      // a long splinter with a ridge: one face catches the light
      const at = 0.12 + way * 0.16, half = THICK.shard * (1 - way * 0.14), lean = (way - 1) * 0.05;
      const wide = u > at ? half * (1 - (u - at) / (1 - at)) : half * (1 - ((at - u) / (at + 1)) * 0.94);
      const ridge = lean + (u - at) * 0.05, deep = Math.min(wide - Math.abs(v), (1 - Math.abs(u)) * 0.6);
      return { deep, lit: v < ridge ? 1 : 0.38 };
    }
    case "flame": {
      // a tongue: full near its foot, bent, with a second tip beside the first
      const t = (u + 1) / 2, bend = Math.sin(u * 2.4 + way * 2.1) * 0.17 * t;
      const tongue = (foot: number, tip: number, wide: number, side: number) => {
        const s = (t - foot) / (tip - foot);
        if (s <= 0 || s >= 1) return -Math.hypot(Math.max(foot - t, t - tip, 0) * 2, v - side);
        return wide * Math.pow(s, 0.42) * Math.pow(1 - s, 0.85) * 1.75 - Math.abs(v - bend - side * s);
      };
      const first = tongue(0.02, 1, THICK.flame, 0), second = tongue(0.1, 0.62 + way * 0.08, THICK.flame * 0.62, way === 1 ? -0.42 : 0.42);
      return { deep: Math.max(first, second) - (torn(u * 3.4 + 5, v * 3.4 + 5, seed) - 0.5) * 0.13, lit: 1 - t };
    }
    case "wisp": {
      // a curl of smoke: a comma whose edge is torn
      const r = Math.hypot(u, v), angle = Math.atan2(v, u) + way * 2.1, turned = ((angle + r * 2.2) / (Math.PI * 2) + 2) % 1;
      const n = torn(u * 2.3 + 11 + way * 5, v * 2.3 + 3, seed);
      return { deep: THICK.wisp * (0.72 + 0.45 * turned) - r + (n - 0.5) * 0.62, lit: clamp(0.5 - v * 0.7) };
    }
    case "orb": {
      // a ball that seethes: its rim is uneven
      const r = Math.hypot(u, v), n = torn(u * 3 + 7, v * 3 + 2 + way * 9, seed);
      return { deep: THICK.orb - r + (n - 0.5) * 0.3, lit: 1 };
    }
    case "nova": {
      // what a blow throws open: a hot middle and splinters of uneven length all round
      const r = Math.hypot(u, v), n = torn(u * 4 + 7, v * 4 + 2, seed), rays = 9 + way * 2;
      let deep = 0.3 - r + (n - 0.5) * 0.12;
      for (let i = 0; i < rays; i++) {
        const a = ((i + chance(i, seed) * 0.8) / rays) * Math.PI * 2, far = 0.45 + 0.53 * chance(i + 30, seed), along = u * Math.cos(a) + v * Math.sin(a), off = Math.abs(v * Math.cos(a) - u * Math.sin(a));
        if (along > 0 && along < far) deep = Math.max(deep, (0.09 + 0.09 * chance(i + 60, seed)) * Math.pow(1 - along / far, 0.7) - off);
      }
      return { deep, lit: 1 };
    }
    case "slash": {
      // the arc a blade cuts, its tips drawn out
      const r = Math.hypot(u, v + 0.62), a = Math.atan2(u, v + 0.62), reach = 1.02 + way * 0.08, s = clamp(1 - Math.abs(a) / reach);
      const wide = THICK.slash * Math.pow(s, 0.8);
      return { deep: s > 0 ? Math.min(wide - Math.abs(r - 1.02 + wide * 0.5), 0.98 - Math.abs(u)) : -0.3, lit: r > 1.02 - wide * 0.3 ? 1 : 0.5 };
    }
    case "bolt": {
      // a fork of lightning: a jagged line, and one that leaves it
      let deep = -9, lit = 1;
      const y = (i: number) => (i === 0 || i === 6 ? 0 : (chance(i, seed) - 0.5) * 0.62), x = (i: number) => -1 + (i / 6) * 2;
      for (let i = 0; i < 6; i++) {
        const { off, along } = fromLine(u, v, x(i), y(i), x(i + 1), y(i + 1)), s = (i + along) / 6;
        deep = Math.max(deep, THICK.bolt * Math.min(1, Math.sin(Math.PI * clamp(s * 0.9 + 0.05)) + 0.25) - off);
      }
      const from = 2 + (way % 2), up = way === 1 ? -1 : 1, twig = fromLine(u, v, x(from), y(from), x(from) + 0.42, y(from) + 0.42 * up), more = fromLine(u, v, x(from) + 0.42, y(from) + 0.42 * up, x(from) + 0.86, y(from) + 0.5 * up);
      const thin = Math.max(THICK.bolt * 0.62 - twig.off, THICK.bolt * 0.62 * (1 - more.along) - more.off);
      if (thin > deep) { deep = thin; lit = 0.7; }
      return { deep, lit };
    }
    case "leaf": {
      const wide = THICK.leaf * (1 - way * 0.12) * Math.sqrt(Math.max(0, 1 - u * u)) * (1 - Math.max(0, u) * 0.45), bend = u * u * 0.18 - 0.08;
      const off = v - bend, vein = Math.abs(off) < 0.045 && u > -0.95 && u < 0.7;
      return { deep: Math.abs(u) < 1 ? wide - Math.abs(off) : -0.2, lit: vein ? 0.25 : off < 0 ? 1 : 0.6 };
    }
    case "chip": {
      // a broken stone: flat faces, the upper ones in the light
      let deep = 9, face = 0;
      const sides = 5 + (way % 2);
      for (let i = 0; i < sides; i++) {
        const a = ((i + chance(i, seed) * 0.7) / sides) * Math.PI * 2, d = THICK.chip * (0.8 + chance(i + 20, seed) * 0.45) - (u * Math.cos(a) + v * Math.sin(a));
        if (d < deep) { deep = d; face = Math.sin(a); }
      }
      return { deep, lit: deep > THICK.chip * 0.45 ? 0.72 : clamp(0.5 - face * 0.55) };
    }
    case "ray": {
      // a cross of light, its upright beam the longer
      const beam = (along: number, off: number, long: number, wide: number) => (Math.abs(along) < long ? wide * Math.pow(1 - Math.abs(along) / long, 0.75) - Math.abs(off) : -Math.hypot(Math.abs(along) - long, off));
      return { deep: Math.max(beam(v, u, 1, 0.15), beam(u, v + 0.12, 0.52 - way * 0.05, 0.13), 0.2 - Math.hypot(u, v + 0.12)), lit: 1 };
    }
    case "rune": {
      // a sign: a long diamond in outline, and another mark in each
      const far = Math.abs(u) + Math.abs(v) * 1.6, line = (at: number, wide: number) => wide - Math.abs(far - at) * 0.53;
      const mark = way === 0 ? 0.17 - Math.hypot(u, v) : way === 1 ? line(0.36, 0.075) : Math.max(Math.min(0.075 - Math.abs(u), 0.3 - Math.abs(v)), Math.min(0.075 - Math.abs(v), 0.44 - Math.abs(u)));
      return { deep: Math.max(line(0.86, 0.09), mark), lit: 1 };
    }
    case "toll": {
      // a ring of sound, broken here and there
      const r = Math.hypot(u, v), whole = clamp((torn((u / (r || 1)) * 2.2 + 6, (v / (r || 1)) * 2.2 + 6, seed) - 0.24) * 4.5);
      return { deep: 0.1 * whole - Math.abs(r - 0.86), lit: 1 };
    }
    case "smolder": return { deep: 0.92 - Math.hypot(u, v), lit: 1 };
  }
}

type Field = { deep: Float32Array; lit: Float32Array; hole: Float32Array };
const fields = new Map<string, Field>();

/** A shape before it has a color, `side` pixels square with `margin` (a share of half its length) round it. */
function fieldOf(shape: CutShape, way: number, side: number, margin: number): Field {
  const key = `${shape}|${way}|${side}|${margin}`, had = fields.get(key);
  if (had) return had;
  const n = side * side, made: Field = { deep: new Float32Array(n), lit: new Float32Array(n), hole: new Float32Array(n) };
  for (let y = 0, i = 0; y < side; y++) for (let x = 0; x < side; x++, i++) {
    const u = (((x + 0.5) / side) * 2 - 1) * (1 + margin), v = (((y + 0.5) / side) * 2 - 1) * (1 + margin), at = inside(shape, way, u, v);
    made.deep[i] = at.deep;
    made.lit[i] = at.lit;
    made.hole[i] = torn(u * 3.6 + 20, v * 3.6 + 20, way * 17 + 3);
  }
  if (fields.size > 200) fields.clear();
  fields.set(key, made);
  return made;
}

export interface CutLook { shape: CutShape; /** 0 to 1: how much of it is white-hot */ core: number; glow: number; /** how far the glow reaches, as a share of half its length */ reach: number; brightness: number }

/** Shapes that are made of something, not of light: they have lit and dark sides and no hot middle. */
const SOLID = new Set<CutShape>(["leaf", "chip", "wisp", "drop"]);

/** One picture of a shape (red, green, blue, alpha) in a color, at this share of its life: `gone` of it is eaten away by then. */
export function cutPixels(look: CutLook, color: Rgb, way: number, side: number, margin: number, gone = 0): Uint8ClampedArray {
  const { shape } = look, px = new Uint8ClampedArray(side * side * 4), { deep, lit, hole } = fieldOf(shape, way, side, margin);
  const thick = THICK[shape], pixel = ((1 + margin) * 2) / side, soft = pixel * 1.1 + thick * (SOFT[shape] ?? 0), solid = SOLID.has(shape), bright = look.brightness;
  const eaten = solid && shape !== "wisp" ? 0 : gone * gone * thick * 1.15, core = clamp(look.core), hot = 1 - core * 0.85;
  for (let i = 0, j = 0; i < deep.length; i++, j += 4) {
    const d = deep[i]! - eaten * (0.35 + 1.3 * hole[i]!), body = ease(clamp(d / soft + 0.5));
    const near = look.glow > 0 && look.reach > 0 ? clamp(1 + Math.min(0, d) / look.reach) : 0, halo = Math.min(0.75, look.glow * 0.3) * near * near * near * (1 - gone * 0.6);
    const alpha = body + halo * (1 - body);
    if (alpha < 0.004) continue;
    const share = clamp(d / thick), light = lit[i]!;
    // the rim is deeper than the color, the middle goes to white
    const rim = solid ? 0.52 + 0.62 * light : 0.62 + 0.38 * clamp(share * 3.2), facet = shape === "shard" || shape === "slash" ? 0.6 + 0.4 * light : 1;
    const white = solid ? (shape === "drop" ? core * 0.8 * clamp(1 - Math.abs(share - 0.55) * 4) * (light > 0.9 ? 1 : 0) : 0)
      : core <= 0 ? 0 : ease(clamp((share - hot * 0.7) / (0.12 + (1 - hot * 0.7) * 0.75))) * (shape === "shard" ? light : 1) * (1 - gone * 0.55);
    for (let c = 0; c < 3; c++) {
      const own = Math.min(255, color[c]! * bright);
      // (hotter, a color goes to white by way of the ones beside it, as fire does through yellow)
      const shown = 255 * (1 - Math.pow(1 - Math.min(0.985, (own * rim * facet) / 255), 1 + white * WHITE));
      px[j + c] = (shown * body + own * halo * (1 - body)) / alpha;
    }
    px[j + 3] = alpha * 255;
  }
  return px;
}

/** How many pixels square a picture of a shape is: about four to one of the world's, so that it stays sharp enlarged. */
export const cutSide = (shape: CutShape, size: number, margin: number): number => {
  const wanted = size * (1 + margin) * (shape === "wisp" ? 1.8 : 4);
  return wanted <= 20 ? 20 : wanted <= 32 ? 32 : wanted <= 48 ? 48 : 64;
};
