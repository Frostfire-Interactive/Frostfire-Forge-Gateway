// Many pictures and filled rects sent to the graphics card in one go: each is a line of numbers, and one call draws them all, in
// the order they were added.
import { link, type Program } from "../glmap/context.js";
import type { Matrix } from "./placing.js";
import { batchShader } from "./wgsl.js";

/** How many different textures one call can draw from, and the first of the units they are bound to (the map and its snow use those before; there are 32 at least). */
const TEXTURES = 8, FIRST_UNIT = 16;
/** Numbers for each: place (6), part of the texture (4), alpha, color, how it is drawn. */
const FLOATS = 13;
const MOST = 8192;
/** The colors of a fade from its middle to its edge, as many as this. */
export const FADE = 256;

const VS = `#version 300 es
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec2 iAt;
layout(location = 2) in vec4 iAxes;
layout(location = 3) in vec4 iPart;
layout(location = 4) in float iAlpha;
layout(location = 5) in vec4 iColor;
layout(location = 6) in vec4 iHow;
uniform vec2 uView;
uniform vec2 uShift;
out vec2 vAt;
flat out vec2 vAcross;
flat out vec2 vDown;
flat out vec2 vSize;
flat out vec4 vPart;
flat out vec4 vColor;
flat out vec4 vHow;
flat out float vRow;
void main() {
  vSize = vec2(length(iAxes.xy), length(iAxes.zw));
  // (half a pixel past each edge, for the pixels it runs through, and one more for those it is moved onto)
  vec2 most = max(vSize, vec2(1e-4)), reach = (uShift == vec2(0.0) ? 0.5 : 1.5) / most;
  // where the next pixel of the screen lies in it, to the side and under
  vAcross = vec2(iAxes.x, iAxes.z) / most;
  vDown = vec2(iAxes.y, iAxes.w) / most;
  vec2 corner = aCorner * (1.0 + 2.0 * reach) - reach;
  vAt = corner * vSize;
  vPart = iPart;
  vHow = floor(iHow * 255.0 + 0.5);
  // (a fade has its row where others have their color)
  bool fade = vHow.y == 2.0;
  vColor = (fade ? vec4(1.0) : vec4(iColor.rgb * iColor.a, iColor.a)) * iAlpha;
  vRow = floor(iColor.r * 255.0 + 0.5);
  vec2 at = iAt + iAxes.xy * corner.x + iAxes.zw * corner.y;
  gl_Position = vec4(at.x / uView.x * 2.0 - 1.0, 1.0 - at.y / uView.y * 2.0, 0.0, 1.0);
}`;

const FS = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uTextures[${TEXTURES}];
uniform vec2 uShift;
in vec2 vAt;
flat in vec2 vAcross;
flat in vec2 vDown;
flat in vec2 vSize;
flat in vec4 vPart;
flat in vec4 vColor;
flat in vec4 vHow;
flat in float vRow;
out vec4 color;
vec4 texel(vec2 at) {
  int from = int(vHow.x);
${Array.from({ length: TEXTURES }, (_, i) => `  if (from == ${i + 1}) return textureLod(uTextures[${i}], at / vec2(textureSize(uTextures[${i}], 0)), 0.0);`).join("\n")}
  return vec4(1.0);
}
float chance(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
// uneven all over, 0 to 1, without corners; the same again after so many steps to the side
float uneven(vec2 p, float around) {
  vec2 at = floor(p), part = p - at;
  part = part * part * (3.0 - 2.0 * part);
  float a = at.x - around * floor(at.x / around), b = a + 1.0 >= around ? 0.0 : a + 1.0;
  return mix(mix(chance(vec2(a, at.y)), chance(vec2(b, at.y)), part.x), mix(chance(vec2(a, at.y + 1.0)), chance(vec2(b, at.y + 1.0)), part.x), part.y);
}
vec4 over(vec4 under, vec3 c, float a) { return vec4(c * a, a) + under * (1.0 - a); }
// (light: it hides little of what is under it)
vec4 shine(vec4 under, vec3 c, float a) { return vec4(under.rgb + c * a, min(1.0, under.a + a * 0.35)); }
// Ground a boss marks (mark): a hot rim whose light spills to both sides, within it energy that winds round a circle and runs the way
// a cone or a lane strikes, gone toward the middle, and a torn front that heats the ground as the cast goes on.
// Ground that smolders: an even glow that comes and goes in patches, and embers, single pixels that light up and die down.
vec4 smolder(vec2 at, float deep, float wide, float t, vec3 base) {
  if (deep < 0.0) return vec4(0.0);
  float slow = uneven(at / 26.0 + vec2(500.0 + t * 0.25, 400.0 - t * 0.18), 4096.0) * 0.65 + uneven(at / 11.0 + vec2(1500.0 - t * 0.2, 200.0 + t * 0.3), 4096.0) * 0.35;
  float soft = smoothstep(0.0, min(16.0, wide * 0.5), deep), heat = smoothstep(0.25, 0.75, slow) * (0.9 + 0.1 * sin(t * 2.2));
  vec4 c = over(vec4(0.0), base * vec3(0.62, 0.34, 0.2), soft * 0.30);
  c = over(c, base, soft * (0.18 + 0.14 * heat));
  vec2 home = floor(at / 10.0) + 500.0, own = vec2(chance(home), chance(home + 57.0)), off = floor(at) - floor((home - 499.85 + own * 0.7) * 10.0);
  float lit = sin(fract(t * (0.22 + 0.2 * own.y) + own.x * 9.0) * 3.1416), far = abs(off.x) + abs(off.y);
  float ember = step(0.55, chance(home + 91.0)) * lit * lit * (far < 0.5 ? 1.0 : far < 1.5 ? 0.4 : 0.0);
  return min(shine(c, vec3(1.0, 0.72, 0.28), soft * ember), vec4(1.0));
}
vec4 marked(vec2 spot) {
  float k = vPart.w, t = vPart.z, state = vPart.y, part = vPart.x, done = clamp(state, 0.0, 1.0);
  // how deep inside its edge, how far it is swept, how far from where it begins (px of the map); along the border or the strike, and across
  float deep = 0.0, swept = 0.0, wide = 1.0, from = 0.0, around = 4096.0;
  vec2 flow = vec2(0.0), on = vec2(0.0);
  if (vHow.y == 8.0) {
    vec2 at = vec2(spot.x, spot.y - vSize.y * 0.5) / k - vec2(12.0, 0.0), size = vSize / k - 24.0;
    deep = min(min(at.x, size.x - at.x), size.y * 0.5 - abs(at.y));
    swept = done * size.x - at.x;
    wide = size.y * 0.5;
    from = at.x / size.x;
    flow = vec2(at.y / 13.0, at.x / 46.0 - t * 1.9);
    on = at;
  } else {
    vec2 at = (spot - vSize * 0.5) / k;
    float size = vSize.x * 0.5 / k - 12.0, far = length(at), turn = atan(at.y, at.x);
    on = at;
    from = far / size;
    swept = done * size - far;
    if (vHow.y == 6.0) {
      deep = size - far;
      wide = size;
      if (part > 0.0) {
        deep = min(deep, far - part);
        swept = far - (size - (size - part) * done);
        wide = (size - part) * 0.5;
        from = (far - part) / (size - part);
      }
      around = max(3.0, floor(size / 18.0));
      flow = vec2((turn / 6.2831853 + deep / (size + 40.0) * 0.8 + t * 7.0 / size) * around, deep / 17.0 + t * 0.7);
    } else {
      vec2 side = vec2(cos(part), sin(part)), up = vec2(at.x, abs(at.y));
      float past = length(up - side * clamp(dot(up, side), 0.0, size)) * sign(up.y * side.x - up.x * side.y);
      deep = -max(far - size, past);
      wide = size * min(0.5, part * 0.6);
      flow = vec2(turn * size / 20.0, far / 46.0 - t * 1.9);
    }
  }
  if (deep < -9.0) return vec4(0.0);
  vec3 base = vColor.rgb / max(vColor.a, 1e-4), hot = min(base + vec3(0.22, 0.44, 0.10), vec3(1.0)), dark = base * vec3(0.8, 0.45, 0.6);
  if (state < 0.0) return smolder(on, deep, wide, t, base) * vColor.a * -state;
  float inside = clamp(deep * k + 0.5, 0.0, 1.0), warp = uneven(flow + vec2(0.0, 3.0), around) - 0.5;
  float energy = uneven(flow + vec2(warp * 1.6, warp * 0.8), around) * 0.62 + uneven(flow * 2.0 + vec2(warp * 2.4 + 5.0, 9.0 - t * 0.5), around * 2.0) * 0.38;
  float spill = smoothstep(-9.0, -1.0, deep), streaks = smoothstep(0.36, 0.80, energy);
  if (state > 1.0) {
    // it struck: a flash, and a wave that runs out to the edge and leaves the ground behind it to cool
    float still = 2.0 - state, ran = 1.0 - still * still, off = ran * 1.15 - from + (energy - 0.5) * 0.25, wave = off > 0.0 ? exp(-off / 0.22) : exp(off / 0.05);
    vec4 burst = over(vec4(0.0), mix(dark, base, still), inside * still * (0.15 + 0.35 * streaks));
    burst = over(burst, mix(base, hot, 0.5 + 0.5 * still), inside * wave * still * (0.35 + 0.65 * streaks));
    burst = shine(burst, mix(hot, vec3(1.0, 0.95, 0.85), still), inside * (wave * still * (0.25 + 0.6 * streaks) + still * still * still * 0.45));
    return min(shine(burst, mix(base, hot, still), exp(-abs(deep) / 4.0) * spill * still * 0.8), vec4(1.0)) * vColor.a;
  }
  float band = min(wide * 0.9, vHow.y == 6.0 ? 40.0 : 30.0), haste = clamp((done - 0.72) / 0.28, 0.0, 1.0), pulse = 0.5 + 0.5 * sin(t * 6.0 + haste * haste * 14.0);
  float edge = exp(-max(deep, 0.0) / (band * 0.55)), veins = smoothstep(0.50 - edge * 0.22, 0.86 - edge * 0.18, energy);
  // the ground darkens under it, so that its light shows on snow as on earth
  vec4 seen = over(vec4(0.0), dark * 0.45, inside * (0.20 + 0.22 * exp(-max(deep, 0.0) / band)));
  seen = over(seen, base * 0.9, inside * veins * (0.16 + 0.62 * edge));
  seen = shine(seen, mix(base, hot, 0.35), inside * veins * veins * edge * 0.75);
  float ragged = swept + (energy - 0.5) * 18.0 * clamp(deep / 14.0, 0.0, 1.0), gone = smoothstep(-2.0, 4.0, ragged), front = ragged > 0.0 ? exp(-ragged / 20.0) : exp(ragged / 3.5);
  seen = over(seen, base * 0.8, inside * gone * (0.05 + 0.16 * streaks));
  seen = over(seen, base, inside * front * (0.08 + 0.55 * streaks));
  seen = shine(seen, mix(base, hot, 0.6), inside * front * front * (0.05 + 0.75 * streaks * streaks));
  float rim = exp(-abs(deep - 1.4) / 1.3);
  seen = shine(seen, mix(dark, base, 0.55), exp(-abs(deep) / 6.5) * spill * (0.62 + 0.25 * pulse * haste));
  seen = over(seen, mix(base, hot, min(1.0, 0.45 + 0.5 * smoothstep(0.3, 0.8, energy) + 0.3 * haste)), clamp(rim * (0.75 + 0.5 * energy), 0.0, 1.0));
  seen = shine(seen, vec3(1.0, 0.92, 0.8), rim * haste * (0.2 + 0.45 * pulse));
  return min(seen, vec4(1.0)) * vColor.a;
}
// what it gives the pixel at this place of it
vec4 seen(vec2 spot) {
  // a disc, or a ring as wide as vPart.x
  if (vHow.y == 3.0) {
    float edge = vSize.x * 0.5, far = length(spot - vSize * 0.5), within = clamp(edge - far + 0.5, 0.0, 1.0);
    if (vPart.x > 0.0) within *= clamp(far - edge + vPart.x + 0.5, 0.0, 1.0);
    return vColor * within;
  }
  // a slice of a disc that opens to the right, vPart.yz to each side (cosine, sine) and vPart.w long, or its outline vPart.x wide
  if (vHow.y == 5.0) {
    vec2 at = spot - vSize * 0.5;
    at.y = abs(at.y);
    float past = length(at - vPart.yz * clamp(dot(at, vPart.yz), 0.0, vPart.w)) * sign(at.y * vPart.y - at.x * vPart.z), off = max(length(at) - vPart.w, past);
    return vColor * clamp((vPart.x > 0.0 ? vPart.x * 0.5 - abs(off) : -off) + 0.5, 0.0, 1.0);
  }
  vec2 covered;
  // how much of the pixel lies in it, or whether its middle does (vHow.w)
  if (vHow.w > 0.5) covered = clamp(min(spot + 0.5, vSize) - max(spot - 0.5, 0.0), 0.0, 1.0);
  else covered = step(vec2(0.0), spot) * (1.0 - step(vSize, spot));
  float share = covered.x * covered.y;
  if (share <= 0.0) return vec4(0.0);
  vec4 color = vColor * share;
  if (vHow.x > 0.5) {
    vec2 at = vPart.xy + vPart.zw * (spot / max(vSize, vec2(1e-4)));
    // a round fade: how far from its middle, along the row with its colors
    if (vHow.y == 2.0) color *= texel(vec2(min(length(at), 1.0) * ${FADE - 1}.0 + 0.5, vRow + 0.5));
    // one picture beside the other, without end
    else if (vHow.y == 4.0) color *= texel(at);
    else {
    // (without smoothing the middle of the texel is taken; never one past the part that is drawn)
    if (vHow.y < 0.5) at = floor(at) + 0.5;
    color *= texel(clamp(at, vPart.xy + 0.5, max(vPart.xy + 0.5, vPart.xy + vPart.zw - 0.5)));
    }
  }
  return color;
}
void main() {
  // Moved by a part of a pixel: each pixel gets of the picture, as it lies on whole ones, what then lies on it. So a pixel
  // of the art stays as wide as the others and as sharp as it can be, and goes along evenly.
  if (vHow.y > 5.5) {
    vec2 spot = vAt - uShift.x * vAcross - uShift.y * vDown;
    color = marked(spot);
  }
  else if (uShift == vec2(0.0)) color = seen(vAt);
  else {
    vec2 part = abs(uShift), side = -sign(uShift.x) * vAcross, under = -sign(uShift.y) * vDown;
    color = seen(vAt) * (1.0 - part.x) * (1.0 - part.y);
    if (part.x > 0.0) color += seen(vAt + side) * part.x * (1.0 - part.y);
    if (part.y > 0.0) color += seen(vAt + under) * (1.0 - part.x) * part.y;
    if (part.x > 0.0 && part.y > 0.0) color += seen(vAt + side + under) * part.x * part.y;
  }
  if (color == vec4(0.0)) discard;
  // light is added: it hides nothing of what is there
  if (vHow.z > 0.5) color.a = 0.0;
}`;

export const BATCH_GPU = batchShader(TEXTURES, FADE);

/** The ways to lay something over what is there that need the card set differently. "over" is also how light is added. */
export type Laying = "over" | "screen" | "multiply" | "out" | "atop" | "add" | "lightest" | "unlit";
const LAYINGS: Partial<Record<GlobalCompositeOperation, Laying>> = {
  "source-over": "over", "lighter": "over", "screen": "screen", "multiply": "multiply", "destination-out": "out", "source-atop": "atop", "lighten": "lightest",
};

const STILL: Matrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
const sizeOf = ({ width, height }: { width: number; height: number }) => ({ width, height });

/** The way for a canvas's operation; one the world does not use is laid over plainly. */
export const layingOf = (operation: GlobalCompositeOperation): Laying => LAYINGS[operation] ?? "over";

/** Sets the card to lay what it draws over what is there. */
export function lay(gl: WebGL2RenderingContext, laying: Laying): void {
  gl.enable(gl.BLEND);
  gl.blendEquation(laying === "lightest" ? gl.MAX : gl.FUNC_ADD);
  // (what is there stays as opaque as it is)
  if (laying === "over") gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  else if (laying === "screen") gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_COLOR, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  else if (laying === "multiply") gl.blendFuncSeparate(gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  else if (laying === "out") gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
  // (a scene is opaque: how much there is of it is how much the light falls on it, so what is laid over this is lit again)
  else if (laying === "unlit") gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
  else if (laying === "atop") gl.blendFunc(gl.DST_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  else gl.blendFunc(gl.ONE, gl.ONE);
}

/** What is drawn on: the canvas (no framebuffer), or a layer as large as it or smaller, on which everything has the same place.
 *  `clear`: it can be seen through where nothing was drawn. */
export type Target = { framebuffer: WebGLFramebuffer | null; width: number; height: number; clear: boolean };

export class Batch {
  private readonly program: Program;
  private readonly shape: WebGLVertexArrayObject;
  private readonly buffer: WebGLBuffer;
  private readonly view: WebGLUniformLocation | null;
  private readonly by: WebGLUniformLocation | null;
  private shift = { x: 0, y: 0 };
  private floats = new Float32Array(FLOATS * 512);
  private bytes = new Uint8Array(this.floats.buffer);
  private count = 0;
  private laying: Laying = "over";
  private target: Target | null = null;
  /** Whether the light leaves what is added as it is. Only on a scene: what can be seen through needs to say how much. */
  unlit = false;
  private readonly textures: WebGLTexture[] = [];
  /** Calls that drew, for measuring. */
  draws = 0;

  constructor(private readonly gl: WebGL2RenderingContext, private readonly canvas: { width: number; height: number }) {
    this.program = link(gl, VS, FS, BATCH_GPU);
    this.view = this.program.u("uView");
    this.by = this.program.u("uShift");
    gl.useProgram(this.program.program);
    for (let i = 0; i < TEXTURES; i++) gl.uniform1i(this.program.u(`uTextures[${i}]`), FIRST_UNIT + i);

    this.shape = gl.createVertexArray()!;
    gl.bindVertexArray(this.shape);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.buffer = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    for (const [at, size, type, from] of [[1, 2, gl.FLOAT, 0], [2, 4, gl.FLOAT, 2], [3, 4, gl.FLOAT, 6], [4, 1, gl.FLOAT, 10], [5, 4, gl.UNSIGNED_BYTE, 11], [6, 4, gl.UNSIGNED_BYTE, 12]] as const) {
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, size, type, type === gl.UNSIGNED_BYTE, FLOATS * 4, from * 4);
      gl.vertexAttribDivisor(at, 1);
    }
    gl.bindVertexArray(null);
  }

  /** What is added from here on is drawn there (null: on the canvas). */
  onto(target: Target | null): void {
    if (target === this.target) return;
    this.flush();
    this.target = target;
  }

  /** Whether what is drawn on can be seen through where nothing was drawn. */
  get clear(): boolean { return !!this.target?.clear; }

  /** How far what is added now is moved. */
  get moved(): { x: number; y: number } { return this.shift; }

  /** What is added from here on is drawn this much of a pixel to the right and down (less than one). */
  move(x: number, y: number): void {
    if (x === this.shift.x && y === this.shift.y) return;
    this.flush();
    this.shift = { x, y };
  }

  /** Adds a rect of the world (x, y, w, h, as `m` puts it on the screen) with a part of a texture, or in one color. */
  add(m: Matrix, x: number, y: number, w: number, h: number, alpha: number, operation: GlobalCompositeOperation, soft: boolean,
    texture: WebGLTexture | null, sx: number, sy: number, sw: number, sh: number, smooth: boolean, red = 255, green = 255, blue = 255, opacity = 1): void {
    // (light that is added hides nothing: on what is opaque it goes along with the rest, "over" with an alpha of none)
    const laying = operation === "lighter" && this.target?.clear ? "add" : this.unlit && operation === "source-over" ? "unlit" : layingOf(operation);
    if (laying !== this.laying || this.count >= MOST) { this.flush(); this.laying = laying; }
    let from = 0;
    if (texture) {
      from = this.textures.indexOf(texture) + 1;
      if (from === 0) {
        if (this.textures.length === TEXTURES) this.flush();
        from = this.textures.push(texture);
      }
    }
    const i = this.count++ * FLOATS;
    if (i + FLOATS > this.floats.length) {
      const larger = new Float32Array(this.floats.length * 2);
      larger.set(this.floats);
      this.floats = larger;
      this.bytes = new Uint8Array(larger.buffer);
    }
    const f = this.floats;
    f[i] = m.a * x + m.c * y + m.e;
    f[i + 1] = m.b * x + m.d * y + m.f;
    f[i + 2] = m.a * w;
    f[i + 3] = m.b * w;
    f[i + 4] = m.c * h;
    f[i + 5] = m.d * h;
    f[i + 6] = sx;
    f[i + 7] = sy;
    f[i + 8] = sw;
    f[i + 9] = sh;
    f[i + 10] = alpha * opacity;
    const b = this.bytes, j = (i + 11) * 4;
    b[j] = red;
    b[j + 1] = green;
    b[j + 2] = blue;
    b[j + 3] = 255;
    b[j + 4] = from;
    b[j + 5] = smooth ? 1 : 0;
    b[j + 6] = operation === "lighter" && laying === "over" ? 1 : 0;
    b[j + 7] = soft ? 1 : 0;
  }

  /** Adds a rect filled with a round fade. Its colors are the row of the texture; `part` is the rect as seen from its middle, in its radius. */
  fade(m: Matrix, x: number, y: number, w: number, h: number, alpha: number, operation: GlobalCompositeOperation, texture: WebGLTexture, row: number, part: readonly [number, number, number, number]): void {
    this.add(m, x, y, w, h, alpha, operation, true, texture, ...part, false, row);
    this.bytes[((this.count - 1) * FLOATS + 12) * 4 + 1] = 2;
  }

  /** Adds a rect filled with a picture beside itself without end; `part` is the rect in the picture's pixels. */
  tile(m: Matrix, x: number, y: number, w: number, h: number, alpha: number, operation: GlobalCompositeOperation, texture: WebGLTexture, part: readonly [number, number, number, number]): void {
    this.add(m, x, y, w, h, alpha, operation, true, texture, ...part, true);
    this.bytes[((this.count - 1) * FLOATS + 12) * 4 + 1] = 4;
  }

  /** Adds a disc round (x, y) of the screen, or a ring `width` wide within its edge. */
  round(x: number, y: number, radius: number, width: number, alpha: number, operation: GlobalCompositeOperation, red: number, green: number, blue: number, opacity: number): void {
    this.add(STILL, x - radius, y - radius, radius * 2, radius * 2, alpha, operation, true, null, width, 0, 0, 0, false, red, green, blue, opacity);
    this.bytes[((this.count - 1) * FLOATS + 12) * 4 + 1] = 3;
  }

  /** Adds a slice of a disc round (x, y) of the screen, `half` to each side of `angle`, or its outline `width` wide. */
  slice(x: number, y: number, radius: number, angle: number, half: number, width: number, alpha: number, operation: GlobalCompositeOperation, red: number, green: number, blue: number, opacity: number): void {
    const a = Math.cos(angle), b = Math.sin(angle), out = radius + width / 2;
    this.add({ a, b, c: -b, d: a, e: x, f: y }, -out, -out, out * 2, out * 2, alpha, operation, true, null, width, Math.cos(half), Math.sin(half), radius, false, red, green, blue, opacity);
    this.bytes[((this.count - 1) * FLOATS + 12) * 4 + 1] = 5;
  }

  /** Adds ground a boss marks: a disc or a ring (`shape` its hole), a cone (half its angle) or a lane, `long` and `across` large, from
   *  or round (x, y) of the screen. `state`: 0 to 1 how far the cast is, 1 to 2 how long ago it landed, below 0 how strongly it
   *  smolders. `seconds` moves it, `scale` is how many pixels one of the map's is. */
  mark(kind: "disc" | "cone" | "lane", x: number, y: number, angle: number, long: number, across: number, shape: number, state: number, seconds: number, scale: number, alpha: number, operation: GlobalCompositeOperation, red: number, green: number, blue: number): void {
    const a = Math.cos(angle), b = Math.sin(angle), pad = 12 * scale, m = { a, b, c: -b, d: a, e: x, f: y };
    if (kind === "lane") this.add(m, -pad, -across / 2 - pad, long + pad * 2, across + pad * 2, alpha, operation, true, null, shape, state, seconds, scale, false, red, green, blue);
    else this.add(m, -long - pad, -long - pad, (long + pad) * 2, (long + pad) * 2, alpha, operation, true, null, shape, state, seconds, scale, false, red, green, blue);
    this.bytes[((this.count - 1) * FLOATS + 12) * 4 + 1] = kind === "disc" ? 6 : kind === "cone" ? 7 : 8;
  }

  /** Leaves out what was added and not drawn yet. */
  drop(): void {
    this.count = 0;
    this.textures.length = 0;
  }

  /** Has the card draw where what is added goes. */
  aim(): void {
    const { gl } = this, { framebuffer, width, height } = this.target ?? { framebuffer: null, ...sizeOf(this.canvas) };
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.viewport(0, 0, width, height);
    gl.disable(gl.SCISSOR_TEST);
  }

  /** Draws all that was added. */
  flush(): void {
    if (!this.count) return;
    const { gl, canvas } = this;
    this.aim();
    lay(gl, this.laying);
    gl.useProgram(this.program.program);
    gl.uniform2f(this.view, canvas.width, canvas.height);
    gl.uniform2f(this.by, this.shift.x, this.shift.y);
    for (let i = 0; i < this.textures.length; i++) {
      gl.activeTexture(gl.TEXTURE0 + FIRST_UNIT + i);
      gl.bindTexture(gl.TEXTURE_2D, this.textures[i]!);
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindVertexArray(this.shape);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.floats.subarray(0, this.count * FLOATS), gl.STREAM_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.count);
    gl.bindVertexArray(null);
    if (this.laying === "lightest") gl.blendEquation(gl.FUNC_ADD);
    this.draws++;
    this.drop();
  }
}
