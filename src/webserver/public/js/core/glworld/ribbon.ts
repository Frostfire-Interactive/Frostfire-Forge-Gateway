// A band along a line that is thicker here and thinner there, drawn by the graphics card (the wind's streaks).
import { link, type Program } from "../glmap/context.js";
import { RIBBON_GPU } from "./wgsl.js";
import type { Matrix } from "./placing.js";
import { scaleOf } from "./placing.js";

const VS = `#version 300 es
layout(location = 0) in vec2 aAt;
layout(location = 1) in vec2 aSide;
uniform vec2 uView;
out vec2 vSide;
void main() {
  vSide = aSide;
  gl_Position = vec4(aAt.x / uView.x * 2.0 - 1.0, 1.0 - aAt.y / uView.y * 2.0, 0.0, 1.0);
}`;

const FS = `#version 300 es
precision highp float;
uniform vec4 uColor;
in vec2 vSide;
out vec4 color;
void main() {
  // how much of the pixel lies between its two edges
  float covered = clamp(min(vSide.x + 0.5, vSide.y) - max(vSide.x - 0.5, -vSide.y), 0.0, 1.0);
  color = uColor * covered;
}`;

/** Numbers for each corner: where it is, how far to the side of the line, and how far the band goes there. */
const FLOATS = 4;

/** The corners of a band: two for each of `n` places, a pixel past its edges. `half`: how far it goes to each side, by (ox, oy). Screen pixels. */
export function corners(m: Matrix, xs: ArrayLike<number>, ys: ArrayLike<number>, ox: ArrayLike<number>, oy: ArrayLike<number>, n: number, wide: number, into: Float32Array): void {
  const scale = scaleOf(m) * wide, X = (i: number) => m.a * xs[i]! + m.c * ys[i]! + m.e, Y = (i: number) => m.b * xs[i]! + m.d * ys[i]! + m.f;
  for (let i = 0; i < n; i++) {
    const before = Math.max(0, i - 1), after = Math.min(n - 1, i + 1), dx = X(after) - X(before), dy = Y(after) - Y(before), long = Math.hypot(dx, dy) || 1;
    const half = Math.hypot(ox[i]!, oy[i]!) * scale, out = half + 1, x = X(i), y = Y(i);
    for (const [k, side] of [[0, -out], [1, out]] as const) {
      const at = (i * 2 + k) * FLOATS;
      into[at] = x - (dy / long) * side;
      into[at + 1] = y + (dx / long) * side;
      into[at + 2] = side;
      into[at + 3] = half;
    }
  }
}

export class Ribbons {
  private readonly program: Program;
  private readonly shape: WebGLVertexArrayObject;
  private readonly buffer: WebGLBuffer;
  private numbers = new Float32Array(FLOATS * 2 * 256);

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.program = link(gl, VS, FS, RIBBON_GPU, "aAt");
    this.shape = gl.createVertexArray()!;
    this.buffer = gl.createBuffer()!;
    gl.bindVertexArray(this.shape);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    for (const at of [0, 1]) {
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, 2, gl.FLOAT, false, FLOATS * 4, at * 8);
    }
    gl.bindVertexArray(null);
  }

  /** Draws one where the card is set to draw. `color`: with its alpha taken in. */
  draw(view: { width: number; height: number }, m: Matrix, xs: ArrayLike<number>, ys: ArrayLike<number>, ox: ArrayLike<number>, oy: ArrayLike<number>, n: number, wide: number, color: readonly [number, number, number, number]): void {
    if (n < 2) return;
    const { gl, program } = this, size = n * 2 * FLOATS;
    if (this.numbers.length < size) this.numbers = new Float32Array(size);
    corners(m, xs, ys, ox, oy, n, wide, this.numbers);
    gl.useProgram(program.program);
    gl.uniform2f(program.u("uView"), view.width, view.height);
    gl.uniform4f(program.u("uColor"), ...color);
    gl.bindVertexArray(this.shape);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.numbers.subarray(0, size), gl.STREAM_DRAW);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, n * 2);
    gl.bindVertexArray(null);
  }
}
