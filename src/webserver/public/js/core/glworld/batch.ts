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
// what it gives the pixel at this place of it
vec4 seen(vec2 spot) {
  // a disc, or a ring as wide as vPart.x
  if (vHow.y == 3.0) {
    float edge = vSize.x * 0.5, far = length(spot - vSize * 0.5), within = clamp(edge - far + 0.5, 0.0, 1.0);
    if (vPart.x > 0.0) within *= clamp(far - edge + vPart.x + 0.5, 0.0, 1.0);
    return vColor * within;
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
  if (uShift == vec2(0.0)) color = seen(vAt);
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
export type Laying = "over" | "screen" | "multiply" | "out" | "atop" | "add" | "lightest";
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
    const laying = operation === "lighter" && this.target?.clear ? "add" : layingOf(operation);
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
