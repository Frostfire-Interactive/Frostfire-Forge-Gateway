import {
  TILE_VS, TILE_FS, TILE_STACK_FS, FULLSCREEN_VS, TRIM_FS, BLUR_FS,
  SHADOW_COMPOSITE_VS, SHADOW_COMPOSITE_FS, SHIFT_FS,
} from "./shaders.js";
import { BLUR_GPU, SHADOW_COMPOSITE_GPU, SHIFT_GPU, TILE_GPU, TILE_STACK_GPU, TRIM_GPU } from "./wgsl.js";
import { forgetSettings, skipUnchanged } from "./unchanged.js";
import { Card } from "../glgpu/card.js";
import { openCard } from "../glgpu/open.js";
import type { GpuShader } from "../glgpu/shader.js";
import { fallBackTo, PHONE, WEBGPU_RENDERER } from "../renderpath.js";

export interface Program {
  program: WebGLProgram;
  uniforms: Map<string, WebGLUniformLocation | null>;
  u(name: string): WebGLUniformLocation | null;
}

export interface GLState {
  /** The card by way of WebGL, or by way of WebGPU (glgpu/card.ts), which takes the same calls. */
  gl: WebGL2RenderingContext;
  webgpu: boolean;
  canvas: HTMLCanvasElement;
  quad: WebGLVertexArrayObject;
  tile: Program;
  /** The tile program draws all layers it is given at once (shaders.ts TILE_STACK_FS), not each by itself. */
  stacks: boolean;
  trim: Program;
  blur: Program;
  shift: Program;
  shadowComposite: Program;
  maxTextureSize: number;
  maxArrayLayers: number;
}

let state: GLState | null = null;
/** The game's own canvas, when the world is drawn on it with WebGL as well (glworld). */
let shared: HTMLCanvasElement | null = null;
let unavailable = false;
let contextLost = false;
/** WebGPU is asked for and is not there yet. */
let opening = false;
let generation = 0;
const restoreListeners: Array<() => void> = [];

const TILE = PHONE ? TILE_STACK_GPU : TILE_GPU;
const SHADERS = [TILE, TRIM_GPU, BLUR_GPU, SHIFT_GPU, SHADOW_COMPOSITE_GPU];

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type)!;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`glmap: shader compile failed: ${log}`);
  }
  return shader;
}

/** Has the card make a program of a shader, which is written for WebGL (`vs`, `fs`) and for WebGPU (`gpu`). */
export function link(gl: WebGL2RenderingContext, vs: string, fs: string, gpu: GpuShader, first = "aCorner"): Program {
  if (gl instanceof Card) return linkGpu(gl, gpu);
  const program = gl.createProgram()!;
  const v = compile(gl, gl.VERTEX_SHADER, vs);
  const f = compile(gl, gl.FRAGMENT_SHADER, fs);
  gl.attachShader(program, v);
  gl.attachShader(program, f);
  gl.bindAttribLocation(program, 0, first);
  gl.linkProgram(program);
  gl.deleteShader(v);
  gl.deleteShader(f);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`glmap: program link failed: ${gl.getProgramInfoLog(program)}`);
  }
  const uniforms = new Map<string, WebGLUniformLocation | null>();
  return {
    program,
    uniforms,
    u(name: string) {
      if (!uniforms.has(name)) uniforms.set(name, gl.getUniformLocation(program, name));
      return uniforms.get(name)!;
    },
  };
}

function linkGpu(card: Card, shader: GpuShader): Program {
  const program = card.make(shader), uniforms: Program["uniforms"] = new Map();
  return {
    program: program as unknown as WebGLProgram,
    uniforms,
    u(name: string) {
      if (!uniforms.has(name)) uniforms.set(name, card.place(program, name) as unknown as WebGLUniformLocation | null);
      return uniforms.get(name)!;
    },
  };
}

function build(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext): GLState {
  // Unit quad (two triangles) shared by every pass.
  const quad = gl.createVertexArray()!;
  gl.bindVertexArray(quad);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

  return {
    gl,
    webgpu: gl instanceof Card,
    canvas,
    quad,
    tile: link(gl, TILE_VS, PHONE ? TILE_STACK_FS : TILE_FS, TILE),
    stacks: PHONE,
    trim: link(gl, FULLSCREEN_VS, TRIM_FS, TRIM_GPU),
    blur: link(gl, FULLSCREEN_VS, BLUR_FS, BLUR_GPU),
    shift: link(gl, FULLSCREEN_VS, SHIFT_FS, SHIFT_GPU),
    shadowComposite: link(gl, SHADOW_COMPOSITE_VS, SHADOW_COMPOSITE_FS, SHADOW_COMPOSITE_GPU),
    maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE),
    maxArrayLayers: gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS),
  };
}

/** A card that was lost may take a while to be back: it is asked for this often, a second apart. */
const TRIES = 8;
/** One that is lost so many times within so many ms will be again. */
const LOSSES = 3, WITHIN = 300_000;
let losses: number[] = [];

/** Phones give no card to a page that is not seen. */
const seen = (): Promise<void> => new Promise((done) => {
  if (!document.hidden) return done();
  const look = () => {
    if (document.hidden) return;
    document.removeEventListener("visibilitychange", look);
    done();
  };
  document.addEventListener("visibilitychange", look);
});

/** The browser gives WebGL back by itself. Phones at times do not, after the page was away: then it is loaded anew. */
async function waitForGL(): Promise<void> {
  // (only while the page is seen: until then there is nothing to wait for)
  for (let i = 0; i < TRIES; i++) {
    await seen();
    await new Promise((done) => setTimeout(done, 1000));
    if (!contextLost) return;
  }
  console.warn("glmap: WebGL did not come back: the page is loaded anew");
  window.location.reload();
}

/**
 * Opens WebGPU for the game's canvas. It is not there at once: until then nothing can be drawn, as while a card is lost. WebGL steps
 * in where there is none. Once the canvas was drawn on with WebGPU it cannot be with WebGL: one that fails later has the page loaded anew.
 */
async function openGpu(canvas: HTMLCanvasElement, shaders: readonly GpuShader[]): Promise<void> {
  opening = true;
  const again = generation > 0;
  const open = () => openCard(canvas, shaders, () => {
    state = null;
    if (unavailable) return;
    const now = performance.now();
    losses = [...losses.filter((at) => now - at < WITHIN), now];
    if (losses.length >= LOSSES) giveUp("glmap: the graphics card is lost time and again");
    else void openGpu(canvas, shaders);
  }, () => giveUp("glmap: WebGPU does not draw what it is told"));
  if (again) await seen();
  let card = await open();
  for (let i = 1; !card && again && i < TRIES; i++) {
    await new Promise((done) => setTimeout(done, 1000));
    await seen();
    card = await open();
  }
  opening = false;
  if (unavailable) return;
  if (card) {
    try {
      state = build(canvas, card as unknown as WebGL2RenderingContext);
      generation++;
      return;
    } catch (error) {
      console.error(error);
    }
  }
  if (again) giveUp("glmap: the graphics card did not come back");
  else if (!getGL() && unavailable) fallBackTo("desktop", "glmap: neither WebGPU nor WebGL is available");
}

function giveUp(why: string): void {
  if (unavailable) return;
  state = null;
  unavailable = true;
  fallBackTo("webgl", why);
}

export function getGL(): GLState | null {
  if (state) return contextLost ? null : state;
  if (unavailable || opening) return null;

  const canvas = shared ?? document.createElement("canvas");
  if (!shared) canvas.width = canvas.height = 1;
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: false,
    powerPreference: "high-performance",
  });
  if (!gl) {
    unavailable = true;
    console.error("glmap: WebGL2 is not available; the map cannot be rendered.");
    return null;
  }

  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    contextLost = true;
    console.warn("glmap: WebGL context lost");
    void waitForGL();
  });
  canvas.addEventListener("webglcontextrestored", () => {
    try {
      forgetSettings(gl);
      state = build(canvas, gl);
      generation++;
      contextLost = false;
      for (const listener of restoreListeners) listener();
    } catch (error) {
      console.error("glmap: failed to restore WebGL context", error);
    }
  });

  try {
    skipUnchanged(gl);
    state = build(canvas, gl);
    generation++;
  } catch (error) {
    unavailable = true;
    console.error(error);
    return null;
  }
  return state;
}

/** Has the map drawn on this canvas, and not on one of its own that is copied to it. To be called before anything is drawn. False when it cannot be.
 *  `shaders`: those of WebGPU that are needed besides the map's. */
export function shareCanvas(canvas: HTMLCanvasElement, shaders: readonly GpuShader[]): boolean {
  shared = canvas;
  if (WEBGPU_RENDERER && "gpu" in navigator) {
    void openGpu(canvas, [...SHADERS, ...shaders]);
    return true;
  }
  if (getGL()) return true;
  shared = null;
  return false;
}

/** How the card is reached; null while it is not. */
export const cardWay = (): "webgpu" | "webgl" | null => (state && !contextLost ? (state.webgpu ? "webgpu" : "webgl") : null);

/** Has the card draw all it was told, so that the canvas can be read. (WebGL does so by itself.) */
export function sendDrawn(): void {
  if (state?.webgpu) (state.gl as unknown as Card).send();
}

export const isShared = (): boolean => shared !== null;

export function getGeneration(): number {
  return generation;
}

export function ensureCanvasSize(s: GLState, width: number, height: number): void {
  // (the game's has the size of the screen)
  if (shared) return;
  const w = Math.max(s.canvas.width, Math.ceil(width));
  const h = Math.max(s.canvas.height, Math.ceil(height));
  if (w !== s.canvas.width || h !== s.canvas.height) {
    s.canvas.width = w;
    s.canvas.height = h;
  }
}

// What the passes draw on: the canvas or a layer of the world (glworld), or first a texture as large as it that is moved onto
// it (index.ts drawMoved).
let onto: WebGLFramebuffer | null = null;
/** Has what is drawn next go there. Gives where it went before. */
export const drawOnto = (target: WebGLFramebuffer | null): WebGLFramebuffer | null => { const was = onto; onto = target; return was; };
export const bindOnto = (gl: WebGL2RenderingContext): void => gl.bindFramebuffer(gl.FRAMEBUFFER, onto);

// Target the top-left width x height region of the canvas and clear it (see-through, or to black), and as many as `rows` say under it.
export function beginCanvasPass(s: GLState, width: number, height: number, rows = 1, black = false): void {
  const gl = s.gl;
  ensureCanvasSize(s, width, height * rows);
  bindOnto(gl);
  gl.viewport(0, s.canvas.height - height, width, height);
  gl.enable(gl.SCISSOR_TEST);
  gl.scissor(0, s.canvas.height - height * rows, width, height * rows);
  gl.clearColor(0, 0, 0, black ? 1 : 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
}
