// Cloud shadows: by day, the shadows of the clouds drift over the ground with the wind. How much of the ground lies in
// shadow is the share of the sky under cloud: a real place's reading (the weather's `clouds`, systems/weatherapi.ts in
// the engine), else a guess from how the weather looks. A clear sky casts a few small shadows, a cloudy one big ones, and
// an overcast sky no distinct shadows at all, only a dimmer, even light. At night there is no sun to cast them.

/** How much of the sky is cloud, 0 to 1: the weather's `clouds` (0 to 100) when it has one, else a guess from its look. */
export function cloudCoverOf(type: string | null, weatherData: any): number {
  const clouds = Number(weatherData?.clouds);
  if (weatherData?.clouds != null && Number.isFinite(clouds)) return Math.min(1, Math.max(0, clouds / 100));
  switch (type) {
    case "clear": return 0.2;
    case "partial_cloudy": return 0.45;
    case "cloudy": return 0.85;
    case "rainy": return 0.85;
    case "snowy": return 0.8;
    case "thunderstorm": return 0.95;
    case "blizzard": return 0.95;
    case "fog": return 0.6;
    case "sandstorm": return 0.3;
    case "darkness": return 0;
    default: return 0.2;
  }
}

/** Size of the noise field the shadows are cut from, in cells: it tiles, so it is drawn repeated. */
export const FIELD = 128;

/** A smooth noise field that tiles, values 0 to 1, FIELD x FIELD: four octaves of value noise. */
export function cloudField(seed = 11): Float32Array {
  let s = seed;
  const random = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const out = new Float32Array(FIELD * FIELD);
  let weight = 0;
  for (const [period, amp] of [[4, 1], [8, 0.5], [16, 0.25], [32, 0.12]] as const) {
    const lattice = Float32Array.from({ length: period * period }, random);
    const at = (x: number, y: number) => lattice[((y % period) + period) % period * period + ((x % period) + period) % period];
    const cell = FIELD / period;
    for (let y = 0; y < FIELD; y++) {
      const gy = y / cell, y0 = Math.floor(gy), ty = gy - y0, sy = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < FIELD; x++) {
        const gx = x / cell, x0 = Math.floor(gx), tx = gx - x0, sx = tx * tx * (3 - 2 * tx);
        const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
        const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
        out[y * FIELD + x] += amp * (top + (bottom - top) * sy);
      }
    }
    weight += amp;
  }
  for (let i = 0; i < out.length; i++) out[i] /= weight;
  return out;
}

/** How soft a shadow's edge is, in the field's values. */
const EDGE = 0.05;

/**
 * How dark each cell of the field is in shadow (0 to 1) when `cover` of the sky is cloud: the cells whose noise is in the
 * top `cover` share are shaded, so that share of the ground lies in shadow, with a soft edge.
 */
export function shadowMask(field: Float32Array, cover: number): Float32Array {
  const out = new Float32Array(field.length);
  if (cover <= 0) return out;
  if (cover >= 1) return out.fill(1);
  const sorted = Float32Array.from(field).sort();
  const cut = sorted[Math.min(sorted.length - 1, Math.floor((1 - cover) * sorted.length))];
  for (let i = 0; i < field.length; i++) {
    const t = (field[i] - (cut - EDGE)) / (2 * EDGE);
    const c = Math.min(1, Math.max(0, t));
    out[i] = c * c * (3 - 2 * c);
  }
  return out;
}

/** How dark the shadows are at full day (their darkest), and how much the light dims under a sky all of cloud. */
export const SHADOW_DARK = 0.16, OVERCAST_DIM = 0.06;

/**
 * How strongly the patches of shadow, and the even dimness of an overcast sky, are drawn: the patches fade out as the sky
 * closes over (no sun gets through to cast them), and the dimness grows. Both are nothing without daylight.
 */
export function shadowStrength(cover: number, daylight: number): { patches: number; overcast: number } {
  const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const day = Math.min(1, Math.max(0, daylight));
  return { patches: SHADOW_DARK * day * (1 - smooth(0.8, 1, cover)), overcast: OVERCAST_DIM * day * smooth(0.7, 1, cover) };
}

/** How far apart the shadows' cover is cached, as a share of the sky: between two, both are drawn, weighed. */
const STEP = 0.05;
/** How many world px one tile of the field covers: a cloud's shadow is some hundreds of px across. */
export const TILE = 2400;

/**
 * Where the repeating shadow pattern starts in the view, 0 to TILE px: the clouds' drift less the view's corner, wrapped
 * to one tile so the number stays small (a far drift would otherwise lose precision on the GPU and jitter).
 */
export function patternOffset(drift: number, view: number): number {
  const at = (drift - view) % TILE;
  return at < 0 ? at + TILE : at;
}
const SHADE = [10, 14, 26];

let field: Float32Array | null = null;
const masks = new Map<number, HTMLCanvasElement>();
let driftX = 0, driftY = 0;
/** The cover shown, eased toward the weather's so a change of weather does not pop. */
let shownCover = -1;

function maskCanvas(step: number): HTMLCanvasElement {
  let canvas = masks.get(step);
  if (canvas) return canvas;
  field ??= cloudField();
  const mask = shadowMask(field, step * STEP);
  canvas = document.createElement("canvas");
  canvas.width = canvas.height = FIELD;
  const c = canvas.getContext("2d")!;
  const image = c.createImageData(FIELD, FIELD);
  for (let i = 0; i < mask.length; i++) {
    image.data[i * 4] = SHADE[0];
    image.data[i * 4 + 1] = SHADE[1];
    image.data[i * 4 + 2] = SHADE[2];
    image.data[i * 4 + 3] = Math.round(mask[i] * 255);
  }
  c.putImageData(image, 0, 0);
  masks.set(step, canvas);
  return canvas;
}

export interface CloudShadowView {
  deltaMs: number;
  /** The share of the sky under cloud, 0 to 1. */
  cover: number;
  daylight: number;
  mph: number;
  windDirection: string | null;
  viewX: number;
  viewY: number;
  viewWidth: number;
  viewHeight: number;
}

/** Draws the cloud shadows, in world px (the canvas scaled to the zoom, its origin at viewX, viewY). */
export function drawCloudShadows(ctx: CanvasRenderingContext2D, v: CloudShadowView): void {
  const target = Math.min(1, Math.max(0, v.cover));
  shownCover = shownCover < 0 ? target : shownCover + (target - shownCover) * Math.min(1, v.deltaMs / 4000);
  const { patches, overcast } = shadowStrength(shownCover, v.daylight);
  if (patches < 0.004 && overcast < 0.004) return;

  // The clouds go with the wind, slowly even when the air is still down here.
  const speed = (8 + Math.max(0, v.mph) * 0.9) * v.deltaMs / 1000;
  const dir = String(v.windDirection ?? "").toLowerCase();
  if (dir === "left") driftX -= speed; else if (dir === "up") driftY -= speed; else if (dir === "down") driftY += speed; else driftX += speed;
  driftX %= TILE * 1000; driftY %= TILE * 1000;

  ctx.save();
  if (patches >= 0.004) {
    ctx.imageSmoothingEnabled = true;
    const at = shownCover / STEP, low = Math.floor(at), mix = at - low;
    // One repeating fill over the whole view, not a tile drawn beside a tile: tiles drawn at a fraction of a pixel leave
    // a lighter hairline where they meet, which blinks as the clouds drift and looks like a faulty screen.
    const scale = TILE / FIELD;
    const transform = { a: scale, b: 0, c: 0, d: scale, e: patternOffset(driftX, v.viewX), f: patternOffset(driftY, v.viewY) };
    for (const [step, share] of [[low, 1 - mix], [low + 1, mix]] as const) {
      if (share < 0.01 || step * STEP > 1) continue;
      const pattern = ctx.createPattern(maskCanvas(step), "repeat");
      if (!pattern) continue;
      pattern.setTransform(transform);
      ctx.globalAlpha = patches * share;
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, v.viewWidth, v.viewHeight);
    }
  }
  if (overcast >= 0.004) {
    ctx.globalAlpha = overcast;
    ctx.fillStyle = `rgb(${SHADE.join(",")})`;
    ctx.fillRect(0, 0, v.viewWidth, v.viewHeight);
  }
  ctx.restore();
}
