// The graphics card by way of WebGPU. It takes the calls of WebGL that the map (glmap) and the world (glworld) make, so both are
// drawn by the same code whichever way there is to the card. What is drawn is written down and sent in one go (`send`), at the
// latest when the browser is done with the script that drew it.
import { placesOf, sourceOf, type GpuShader, type Place } from "./shader.js";
import { BUFFER, STAGE, TEXTURE, type Buffer, type CanvasContext, type Device, type Encoder, type Pass, type Texture } from "./types.js";

/** WebGL's names for things, with its own numbers. */
const NAMES = {
  ZERO: 0, NONE: 0, ONE: 1, TRIANGLES: 4, TRIANGLE_STRIP: 5, ONE_MINUS_SRC_COLOR: 0x0301, ONE_MINUS_SRC_ALPHA: 0x0303, DST_ALPHA: 0x0304, DST_COLOR: 0x0306,
  BLEND: 0x0be2, SCISSOR_TEST: 0x0c11, UNPACK_ROW_LENGTH: 0x0cf2, UNPACK_SKIP_ROWS: 0x0cf3, UNPACK_SKIP_PIXELS: 0x0cf4, UNPACK_ALIGNMENT: 0x0cf5,
  MAX_TEXTURE_SIZE: 0x0d33, TEXTURE_2D: 0x0de1, UNSIGNED_BYTE: 0x1401, UNSIGNED_INT: 0x1405, FLOAT: 0x1406, HALF_FLOAT: 0x140b, RED: 0x1903, RGBA: 0x1908,
  NEAREST: 0x2600, LINEAR: 0x2601, LINEAR_MIPMAP_LINEAR: 0x2703, TEXTURE_MAG_FILTER: 0x2800, TEXTURE_MIN_FILTER: 0x2801, TEXTURE_WRAP_S: 0x2802, TEXTURE_WRAP_T: 0x2803,
  REPEAT: 0x2901, COLOR_BUFFER_BIT: 0x4000, FUNC_ADD: 0x8006, MAX: 0x8008, RGBA8: 0x8058, UNPACK_IMAGE_HEIGHT: 0x806e, CLAMP_TO_EDGE: 0x812f, RG_INTEGER: 0x8228,
  R8: 0x8229, R32UI: 0x8236, RG32UI: 0x823c, TEXTURE0: 0x84c0, TEXTURE1: 0x84c1, TEXTURE2: 0x84c2, TEXTURE3: 0x84c3, RGBA16F: 0x881a, ARRAY_BUFFER: 0x8892,
  STREAM_DRAW: 0x88e0, STATIC_DRAW: 0x88e4, MAX_ARRAY_TEXTURE_LAYERS: 0x88ff, TEXTURE_2D_ARRAY: 0x8c1a, READ_FRAMEBUFFER: 0x8ca8, COLOR_ATTACHMENT0: 0x8ce0,
  FRAMEBUFFER: 0x8d40, RGBA32UI: 0x8d70, RGBA8UI: 0x8d7c, RED_INTEGER: 0x8d94, RGBA_INTEGER: 0x8d99, UNPACK_PREMULTIPLY_ALPHA_WEBGL: 0x9241, UNPACK_COLORSPACE_CONVERSION_WEBGL: 0x9243,
} as const;

type Format = { name: string; bytes: number; numbers: boolean };
const FORMATS: Record<number, Format> = {
  [NAMES.RGBA8]: { name: "rgba8unorm", bytes: 4, numbers: false },
  [NAMES.RGBA16F]: { name: "rgba16float", bytes: 8, numbers: false },
  [NAMES.R8]: { name: "r8unorm", bytes: 1, numbers: false },
  [NAMES.R32UI]: { name: "r32uint", bytes: 4, numbers: true },
  [NAMES.RG32UI]: { name: "rg32uint", bytes: 8, numbers: true },
  [NAMES.RGBA32UI]: { name: "rgba32uint", bytes: 16, numbers: true },
  [NAMES.RGBA8UI]: { name: "rgba8uint", bytes: 4, numbers: true },
};
/** The canvas counts as one more. */
const FORMAT_NUMBERS = new Map(["canvas", ...Object.values(FORMATS).map((format) => format.name)].map((name, i) => [name, i]));

const FACTORS: Record<number, string> = {
  [NAMES.ZERO]: "zero", [NAMES.ONE]: "one", [NAMES.ONE_MINUS_SRC_COLOR]: "one-minus-src", [NAMES.ONE_MINUS_SRC_ALPHA]: "one-minus-src-alpha", [NAMES.DST_ALPHA]: "dst-alpha", [NAMES.DST_COLOR]: "dst",
};

type Tex = {
  id: number; gpu: Texture | null; view: object | null; format: Format | null; width: number; height: number; pages: number; levels: number;
  /** How it is read, as bits: smoothed when made smaller, when made larger, from its smaller copies; repeating to the side, and down. */
  how: number;
  /** The last sending that draws from it or on it. */
  used: number;
  /** The groups it is in. */
  groups: Set<Group>;
};
type Group = { key: string; of: Map<string, Group>; gpu: object };
type Framebuffer = { texture: Tex | null; page: number; view: object | null; of: Texture | null };
type Data = { still: Buffer | null; chunk: Chunk | null; from: number };
type Attribute = { data: Data; format: string; stride: number; from: number; each: boolean };
type Shape = { attributes: Map<number, Attribute>; layout: { number: number; buffers: object[]; order: Data[] } | null };

export class GpuProgram {
  readonly places: Map<string, Place>;
  readonly size: number;
  readonly bytes: ArrayBuffer;
  readonly floats: Float32Array;
  readonly ints: Int32Array;
  /** The unit each texture is read from. */
  readonly units: number[];
  readonly kinds: string[];
  readonly names: string[];
  readonly pipelines = new Map<number, object>();
  readonly groups = new Map<string, Group>();
  /** Where its uniforms were put as they are now, in which sending. */
  sent = -1;
  chunk: Chunk | null = null;
  from = 0;

  constructor(readonly number: number, readonly shader: GpuShader, readonly module: object, readonly layout: object, readonly pipelineLayout: object) {
    ({ places: this.places, size: this.size } = placesOf(shader.uniforms));
    this.bytes = new ArrayBuffer(this.size);
    this.floats = new Float32Array(this.bytes);
    this.ints = new Int32Array(this.bytes);
    this.names = Object.keys(shader.textures);
    this.kinds = Object.values(shader.textures);
    this.units = this.names.map(() => 0);
  }
}

/** A uniform, or the texture (`unit`) of a program. */
type Location = { program: GpuProgram; at: number; unit: number };

type Chunk = { id: number; gpu: Buffer; bytes: Uint8Array; used: number };

/** Room for what is handed over with a sending: uniforms, or corners. It is written to the card in one go. */
class Room {
  private readonly chunks: Chunk[] = [];
  private at = 0;
  constructor(private readonly device: Device, private readonly usage: number, private readonly size: number, private readonly align: number) {}

  take(bytes: number): Chunk {
    let chunk = this.chunks[this.at];
    while (chunk && chunk.used + bytes > chunk.bytes.length) chunk = this.chunks[++this.at];
    if (!chunk) {
      const size = Math.max(this.size, Math.ceil(bytes / 4096) * 4096);
      chunk = { id: this.chunks.length, gpu: this.device.createBuffer({ size, usage: this.usage | BUFFER.COPY_DST }), bytes: new Uint8Array(size), used: 0 };
      this.chunks.push(chunk);
    }
    return chunk;
  }

  /** Puts something there. Gives where it begins. */
  put(chunk: Chunk, what: Uint8Array): number {
    const from = chunk.used;
    chunk.bytes.set(what, from);
    chunk.used = Math.ceil((from + what.length) / this.align) * this.align;
    return from;
  }

  write(): void {
    for (const chunk of this.chunks) {
      if (chunk.used) this.device.queue.writeBuffer(chunk.gpu, 0, chunk.bytes.buffer, 0, Math.min(chunk.bytes.length, Math.ceil(chunk.used / 4) * 4));
      chunk.used = 0;
    }
    this.at = 0;
  }
}

const CLEAR: GpuShader = {
  name: "clear", uniforms: { uColor: "vec4f" }, textures: {},
  code: `@vertex fn vertex(@location(0) corner: vec2f) -> @builtin(position) vec4f { return placed(corner * 2.0 - 1.0); }
@fragment fn fragment() -> @location(0) vec4f { return u.uColor; }`,
};
const SMALLER = `@group(0) @binding(0) var larger: texture_2d<f32>;
@group(0) @binding(1) var largerS: sampler;
struct Corner { @builtin(position) position: vec4f, @location(0) at: vec2f }
@vertex fn vertex(@builtin(vertex_index) i: u32) -> Corner {
  let at = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return Corner(vec4f(at.x * 2.0 - 1.0, 1.0 - at.y * 2.0, 0.0, 1.0), at);
}
@fragment fn fragment(corner: Corner) -> @location(0) vec4f { return textureSampleLevel(larger, largerS, corner.at, 0.0); }`;

const SMOOTH_SMALL = 1, SMOOTH_LARGE = 2, SMOOTH_LEVELS = 4, REPEAT_X = 8, REPEAT_Y = 16;
/** Texture units there are. */
const UNITS = 32;

export interface Card extends Readonly<typeof NAMES> {}
export class Card {
  private encoder: Encoder | null = null;
  private pass: Pass | null = null;
  /** What the pass draws on; null: the canvas. */
  private passOnto: Framebuffer | null = null;
  private passWidth = 0;
  private passHeight = 0;
  /** Counts what is sent. */
  private sending = 1;
  private readonly gone: Texture[] = [];
  private readonly uniforms: Room;
  private readonly corners: Room;
  private readonly programs: GpuProgram[] = [];
  private readonly samplers: object[] = [];
  private readonly empty = new Map<string, Tex>();
  private readonly layouts: string[] = [];
  private readonly blends = new Map<string, number>();
  private readonly blendings: (object | null)[] = [];
  private readonly smaller: { module: object; pipelines: Map<string, object> };
  private clearing: { program: GpuProgram; shape: Shape } | null = null;
  private ids = 0;

  // What is set, as in WebGL
  private onto: Framebuffer | null = null;
  private from: Framebuffer | null = null;
  private program: GpuProgram | null = null;
  private shape: Shape | null = null;
  private data: Data | null = null;
  private unit = 0;
  private readonly flat: (Tex | null)[] = new Array(UNITS).fill(null);
  private readonly paged: (Tex | null)[] = new Array(UNITS).fill(null);
  private view: readonly [number, number, number, number] = [0, 0, 0, 0];
  private cut: readonly [number, number, number, number] = [0, 0, 0, 0];
  private cutting = false;
  private blending = false;
  private blendColor: readonly [number, number] = [1, 0];
  private blendAlpha: readonly [number, number] = [1, 0];
  private lightest = false;
  private blend = -1;
  private clearTo: readonly [number, number, number, number] = [0, 0, 0, 0];
  private premultiply = false;
  private rowLength = 0;
  private imageHeight = 0;
  private skipPixels = 0;
  private skipRows = 0;

  // What the pass has set already
  private setPipeline: object | null = null;
  private setGroup: object | null = null;
  private setFrom = -1;
  private readonly setBuffers: { gpu: Buffer | null; from: number }[] = [{ gpu: null, from: 0 }, { gpu: null, from: 0 }];
  private setView = false;

  /** For measuring: how often something was sent, and drawn. */
  readonly counts = { sent: 0, draws: 0, passes: 0, pipelines: 0, groups: 0 };

  private context: CanvasContext | null = null;

  constructor(readonly device: Device, private readonly contextOf: () => CanvasContext, private readonly canvasFormat: string, readonly canvas: HTMLCanvasElement) {
    this.uniforms = new Room(device, BUFFER.UNIFORM, 1 << 19, device.limits.minUniformBufferOffsetAlignment || 256);
    this.corners = new Room(device, BUFFER.VERTEX, 1 << 20, 4);
    this.smaller = { module: device.createShaderModule({ label: "smaller", code: SMALLER }), pipelines: new Map() };
    this.make(CLEAR);
  }

  // Sending

  /** Sends all that was drawn to the card. */
  send(): void {
    const { encoder } = this;
    if (!encoder) return;
    this.close();
    this.encoder = null;
    this.uniforms.write();
    this.corners.write();
    this.device.queue.submit([encoder.finish()]);
    this.sending++;
    this.counts.sent++;
    for (const texture of this.gone.splice(0)) texture.destroy();
  }

  private open(): Encoder {
    if (this.encoder) return this.encoder;
    // (the browser shows the canvas after the script that drew on it: by then it has to be sent)
    queueMicrotask(() => this.send());
    return (this.encoder = this.device.createCommandEncoder());
  }

  private close(): void {
    this.pass?.end();
    this.pass = null;
  }

  /** What is written to a texture is there at once, before all that waits to be sent. That has to be drawn with what it had. */
  private settle(texture: Tex): void {
    if (texture.used === this.sending) this.send();
  }

  private begin(clear: boolean): Pass {
    this.close();
    const { onto } = this, encoder = this.open();
    let view: object;
    if (onto) {
      const texture = onto.texture!;
      if (!onto.view || onto.of !== texture.gpu) {
        onto.of = texture.gpu;
        onto.view = texture.gpu!.createView({ dimension: "2d", baseMipLevel: 0, mipLevelCount: 1, baseArrayLayer: onto.page, arrayLayerCount: 1 });
      }
      view = onto.view;
      texture.used = this.sending;
      this.passWidth = texture.width;
      this.passHeight = texture.height;
    } else {
      if (!this.context) (this.context = this.contextOf()).configure({ device: this.device, format: this.canvasFormat, alphaMode: "opaque" });
      const texture = this.context.getCurrentTexture();
      view = texture.createView();
      this.passWidth = texture.width;
      this.passHeight = texture.height;
    }
    const [r, g, b, a] = this.clearTo;
    this.pass = encoder.beginRenderPass({ colorAttachments: [{ view, loadOp: clear ? "clear" : "load", storeOp: "store", clearValue: { r, g, b, a } }] });
    this.passOnto = onto;
    this.setPipeline = this.setGroup = null;
    this.setFrom = -1;
    for (const buffer of this.setBuffers) buffer.gpu = null;
    this.setView = false;
    this.counts.passes++;
    return this.pass;
  }

  // Programs

  /** Has a shader ready to draw with. */
  make(shader: GpuShader): GpuProgram {
    const had = this.programs.find((program) => program.shader === shader);
    if (had) return had;
    const { device } = this, entries: object[] = [{ binding: 0, visibility: STAGE.VERTEX | STAGE.FRAGMENT, buffer: { type: "uniform", hasDynamicOffset: true } }];
    for (const type of Object.values(shader.textures)) {
      entries.push({ binding: entries.length, visibility: STAGE.FRAGMENT, texture: { sampleType: type.startsWith("number") ? "uint" : type === "smooth" ? "float" : "unfilterable-float", viewDimension: type === "pages" || type === "numberPages" ? "2d-array" : "2d" } });
      if (type === "smooth") entries.push({ binding: entries.length, visibility: STAGE.FRAGMENT, sampler: { type: "filtering" } });
    }
    const layout = device.createBindGroupLayout({ entries });
    const program = new GpuProgram(this.programs.length, shader, device.createShaderModule({ label: shader.name, code: sourceOf(shader) }), layout, device.createPipelineLayout({ bindGroupLayouts: [layout] }));
    this.programs.push(program);
    return program;
  }

  /** The place of a uniform or texture; null for one the shader does not have. */
  place(program: GpuProgram, name: string): Location | null {
    const unit = program.names.indexOf(name);
    if (unit >= 0) return { program, at: -1, unit };
    const place = program.places.get(name);
    return place ? { program, at: place.at / 4, unit: -1 } : null;
  }

  useProgram(program: GpuProgram | null): void { this.program = program; }

  private write(at: Location | null, values: Float32Array | Int32Array, a: number, b?: number, c?: number, d?: number): void {
    if (!at) return;
    const i = at.at;
    if (values[i] === a && (b === undefined || values[i + 1] === b) && (c === undefined || values[i + 2] === c) && (d === undefined || values[i + 3] === d)) return;
    values[i] = a;
    if (b !== undefined) values[i + 1] = b;
    if (c !== undefined) values[i + 2] = c;
    if (d !== undefined) values[i + 3] = d;
    at.program.sent = -1;
  }

  private list(at: Location | null, values: Float32Array | Int32Array, list: ArrayLike<number>): void {
    if (!at) return;
    for (let i = 0; i < list.length; i++) {
      if (values[at.at + i] === list[i]) continue;
      values[at.at + i] = list[i]!;
      at.program.sent = -1;
    }
  }

  uniform1i(at: Location | null, a: number): void {
    if (at && at.unit >= 0) at.program.units[at.unit] = a;
    else if (at) this.write(at, at.program.ints, a);
  }
  uniform2i(at: Location | null, a: number, b: number): void { if (at) this.write(at, at.program.ints, a, b); }
  uniform4i(at: Location | null, a: number, b: number, c: number, d: number): void { if (at) this.write(at, at.program.ints, a, b, c, d); }
  // (as the numbers are kept: another one would seem new each time)
  uniform1f(at: Location | null, a: number): void { if (at) this.write(at, at.program.floats, Math.fround(a)); }
  uniform2f(at: Location | null, a: number, b: number): void { if (at) this.write(at, at.program.floats, Math.fround(a), Math.fround(b)); }
  uniform3f(at: Location | null, a: number, b: number, c: number): void { if (at) this.write(at, at.program.floats, Math.fround(a), Math.fround(b), Math.fround(c)); }
  uniform4f(at: Location | null, a: number, b: number, c: number, d: number): void { if (at) this.write(at, at.program.floats, Math.fround(a), Math.fround(b), Math.fround(c), Math.fround(d)); }
  uniform1iv(at: Location | null, list: ArrayLike<number>): void { if (at) this.list(at, at.program.ints, list); }
  uniform1fv(at: Location | null, list: ArrayLike<number>): void { if (at) this.list(at, at.program.floats, list); }
  uniform4fv(at: Location | null, list: ArrayLike<number>): void { if (at) this.list(at, at.program.floats, list); }

  // Textures

  createTexture(): Tex {
    return { id: ++this.ids, gpu: null, view: null, format: null, width: 0, height: 0, pages: 0, levels: 1, how: 0, used: 0, groups: new Set() };
  }

  deleteTexture(texture: Tex | null): void {
    if (!texture) return;
    this.release(texture);
    for (const bound of [this.flat, this.paged]) for (let i = 0; i < UNITS; i++) if (bound[i] === texture) bound[i] = null;
  }

  private release(texture: Tex): void {
    for (const group of texture.groups) group.of.delete(group.key);
    texture.groups.clear();
    if (!texture.gpu) return;
    // (what waits to be sent may still need it)
    if (texture.used === this.sending) this.gone.push(texture.gpu);
    else texture.gpu.destroy();
    texture.gpu = null;
  }

  activeTexture(unit: number): void { this.unit = unit - NAMES.TEXTURE0; }
  bindTexture(target: number, texture: Tex | null): void { (target === NAMES.TEXTURE_2D ? this.flat : this.paged)[this.unit] = texture; }
  private bound(target: number): Tex { return (target === NAMES.TEXTURE_2D ? this.flat : this.paged)[this.unit]!; }

  texParameteri(target: number, what: number, to: number): void {
    const texture = this.bound(target);
    const set = (bit: number, on: boolean) => { texture.how = on ? texture.how | bit : texture.how & ~bit; };
    if (what === NAMES.TEXTURE_MAG_FILTER) set(SMOOTH_LARGE, to === NAMES.LINEAR);
    else if (what === NAMES.TEXTURE_MIN_FILTER) { set(SMOOTH_SMALL, to !== NAMES.NEAREST); set(SMOOTH_LEVELS, to === NAMES.LINEAR_MIPMAP_LINEAR); }
    else if (what === NAMES.TEXTURE_WRAP_S) set(REPEAT_X, to === NAMES.REPEAT);
    else set(REPEAT_Y, to === NAMES.REPEAT);
  }

  private store(texture: Tex, format: number, width: number, height: number, pages: number, paged: boolean): void {
    this.release(texture);
    const kind = FORMATS[format]!;
    texture.id = ++this.ids;
    texture.format = kind;
    texture.width = width;
    texture.height = height;
    texture.pages = pages;
    // (only the mask of the snow has smaller copies of itself)
    texture.levels = kind.name === "r8unorm" ? Math.floor(Math.log2(Math.max(width, height))) + 1 : 1;
    texture.gpu = this.device.createTexture({ size: [width, height, pages], format: kind.name, mipLevelCount: texture.levels, usage: TEXTURE.BINDING | TEXTURE.COPY_DST | TEXTURE.COPY_SRC | (kind.numbers ? 0 : TEXTURE.RENDER) });
    texture.view = texture.gpu.createView({ dimension: paged ? "2d-array" : "2d" });
  }

  texStorage2D(target: number, _levels: number, format: number, width: number, height: number): void { this.store(this.bound(target), format, width, height, 1, false); }
  texStorage3D(target: number, _levels: number, format: number, width: number, height: number, pages: number): void { this.store(this.bound(target), format, width, height, pages, true); }

  texImage2D(target: number, level: number, format: number, ...rest: any[]): void {
    const texture = this.bound(target);
    if (rest.length === 3) {
      const [layout, type, source] = rest as [number, number, TexImageSource & { width: number; height: number }], { width, height } = source;
      this.store(texture, format, width, height, 1, false);
      this.texSubImage2D(target, level, 0, 0, width, height, layout, type, source);
      return;
    }
    const [width, height, , layout, type, data] = rest as [number, number, number, number, number, ArrayBufferView | null];
    this.store(texture, format, width, height, 1, false);
    if (data) this.texSubImage2D(target, level, 0, 0, width, height, layout, type, data);
  }

  texSubImage2D(target: number, level: number, x: number, y: number, width: number, height: number, _layout: number, _type: number, source: ArrayBufferView | TexImageSource): void {
    if (width > 0 && height > 0) this.fill(this.bound(target), level, x, y, 0, width, height, 1, source);
  }
  texSubImage3D(target: number, level: number, x: number, y: number, page: number, width: number, height: number, pages: number, _layout: number, _type: number, source: ArrayBufferView): void {
    this.fill(this.bound(target), level, x, y, page, width, height, pages, source);
  }

  private fill(texture: Tex, level: number, x: number, y: number, page: number, width: number, height: number, pages: number, source: ArrayBufferView | TexImageSource): void {
    this.settle(texture);
    const { queue } = this.device, to = { texture: texture.gpu, mipLevel: level, origin: [x, y, page] };
    if (ArrayBuffer.isView(source)) {
      const { bytes } = texture.format!, row = this.rowLength || width;
      queue.writeTexture(to, source, { offset: (this.skipRows * row + this.skipPixels) * bytes, bytesPerRow: row * bytes, rowsPerImage: this.imageHeight || height }, [width, height, pages]);
      return;
    }
    const origin = [this.skipPixels, this.skipRows], onto = { ...to, premultipliedAlpha: this.premultiply };
    try {
      queue.copyExternalImageToTexture({ source, origin }, onto, [width, height]);
    } catch (error) {
      // (a browser that takes no pictures of the page, only canvases)
      if (!(error instanceof TypeError)) throw error;
      const canvas = new OffscreenCanvas(width, height);
      canvas.getContext("2d")!.drawImage(source as CanvasImageSource, -origin[0]!, -origin[1]!);
      queue.copyExternalImageToTexture({ source: canvas }, onto, [width, height]);
    }
  }

  pixelStorei(what: number, to: number | boolean): void {
    if (what === NAMES.UNPACK_PREMULTIPLY_ALPHA_WEBGL) this.premultiply = !!to;
    else if (what === NAMES.UNPACK_ROW_LENGTH) this.rowLength = +to;
    else if (what === NAMES.UNPACK_IMAGE_HEIGHT) this.imageHeight = +to;
    else if (what === NAMES.UNPACK_SKIP_PIXELS) this.skipPixels = +to;
    else if (what === NAMES.UNPACK_SKIP_ROWS) this.skipRows = +to;
  }

  /** Makes the smaller copies of a texture, each from the one before. */
  generateMipmap(target: number): void {
    const texture = this.bound(target), { device } = this, format = texture.format!.name;
    this.close();
    const encoder = this.open();
    let pipeline = this.smaller.pipelines.get(format) as { getBindGroupLayout(i: number): object } | undefined;
    if (!pipeline) {
      const { module } = this.smaller;
      pipeline = device.createRenderPipeline({ layout: "auto", vertex: { module }, fragment: { module, targets: [{ format }] } }) as { getBindGroupLayout(i: number): object };
      this.smaller.pipelines.set(format, pipeline);
    }
    for (let level = 1; level < texture.levels; level++) {
      const view = (at: number) => texture.gpu!.createView({ baseMipLevel: at, mipLevelCount: 1 });
      const pass = encoder.beginRenderPass({ colorAttachments: [{ view: view(level), loadOp: "clear", storeOp: "store" }] });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: view(level - 1) }, { binding: 1, resource: this.sampler(SMOOTH_SMALL | SMOOTH_LARGE) }] }));
      pass.draw(3);
      pass.end();
    }
    texture.used = this.sending;
  }

  private sampler(how: number): object {
    const filter = (bit: number) => (how & bit ? "linear" : "nearest"), wrap = (bit: number) => (how & bit ? "repeat" : "clamp-to-edge");
    return (this.samplers[how] ??= this.device.createSampler({ minFilter: filter(SMOOTH_SMALL), magFilter: filter(SMOOTH_LARGE), mipmapFilter: filter(SMOOTH_LEVELS), addressModeU: wrap(REPEAT_X), addressModeV: wrap(REPEAT_Y) }));
  }

  // What is drawn on

  createFramebuffer(): Framebuffer { return { texture: null, page: 0, view: null, of: null }; }
  deleteFramebuffer(framebuffer: Framebuffer | null): void { if (framebuffer && this.onto === framebuffer) this.onto = null; }
  bindFramebuffer(target: number, framebuffer: Framebuffer | null): void { if (target === NAMES.READ_FRAMEBUFFER) this.from = framebuffer; else this.onto = framebuffer; }
  framebufferTexture2D(_target: number, _at: number, _kind: number, texture: Tex, _level: number): void { this.onto!.texture = texture; }
  framebufferTextureLayer(target: number, _at: number, texture: Tex, _level: number, page: number): void { Object.assign((target === NAMES.READ_FRAMEBUFFER ? this.from : this.onto)!, { texture, page }); }

  copyTexSubImage3D(target: number, _level: number, x: number, y: number, page: number, fromX: number, fromY: number, width: number, height: number): void {
    const to = this.bound(target), { texture, page: fromPage } = this.from!;
    this.close();
    this.open().copyTextureToTexture({ texture: texture!.gpu, origin: [fromX, fromY, fromPage] }, { texture: to.gpu, origin: [x, y, page] }, [width, height, 1]);
    to.used = texture!.used = this.sending;
  }

  viewport(x: number, y: number, width: number, height: number): void { this.view = [x, y, width, height]; this.setView = false; }
  scissor(x: number, y: number, width: number, height: number): void { this.cut = [x, y, width, height]; this.setView = false; }
  clearColor(r: number, g: number, b: number, a: number): void { this.clearTo = [r, g, b, a]; }

  clear(_what: number): void {
    const { onto } = this, { width, height } = onto ? onto.texture! : this.canvas, [x, y, across, down] = this.cut;
    if (!this.cutting || (x <= 0 && y <= 0 && x + across >= width && y + down >= height)) { this.begin(true); return; }
    // (a part of it is drawn over)
    const had = { program: this.program, shape: this.shape, blending: this.blending, view: this.view };
    if (!this.clearing) {
      const shape: Shape = { attributes: new Map(), layout: null }, data = { still: this.still(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1])), chunk: null, from: 0 };
      shape.attributes.set(0, { data, format: "float32x2", stride: 8, from: 0, each: false });
      this.clearing = { program: this.make(CLEAR), shape };
    }
    const { program, shape } = this.clearing;
    this.uniform4f(this.place(program, "uColor"), ...this.clearTo);
    Object.assign(this, { program, shape });
    this.viewport(0, 0, width, height);
    if (had.blending) this.disable(NAMES.BLEND);
    this.drawArrays(NAMES.TRIANGLE_STRIP, 0, 4);
    if (had.blending) this.enable(NAMES.BLEND);
    this.viewport(...had.view);
    Object.assign(this, { program: had.program, shape: had.shape });
  }

  // How it is laid over what is there

  enable(what: number): void { this.turn(what, true); }
  disable(what: number): void { this.turn(what, false); }
  private turn(what: number, on: boolean): void {
    if (what === NAMES.SCISSOR_TEST) { if (this.cutting !== on) this.setView = false; this.cutting = on; }
    else if (what === NAMES.BLEND && this.blending !== on) { this.blending = on; this.blend = -1; }
  }
  blendFunc(from: number, to: number): void { this.blendFuncSeparate(from, to, from, to); }
  blendFuncSeparate(from: number, to: number, fromAlpha: number, toAlpha: number): void { this.blendColor = [from, to]; this.blendAlpha = [fromAlpha, toAlpha]; this.blend = -1; }
  blendEquation(how: number): void { this.lightest = how === NAMES.MAX; this.blend = -1; }

  /** The number of the way things are laid now. */
  private blendNumber(): number {
    if (this.blend >= 0) return this.blend;
    const part = ([from, to]: readonly [number, number], alpha: boolean) => {
      if (this.lightest) return { operation: "max", srcFactor: "one", dstFactor: "one" };
      const name = (factor: number) => { const said = FACTORS[factor]!; return alpha ? (said === "one-minus-src" ? "one-minus-src-alpha" : said === "dst" ? "dst-alpha" : said) : said; };
      return { operation: "add", srcFactor: name(from), dstFactor: name(to) };
    };
    const how = this.blending ? { color: part(this.blendColor, false), alpha: part(this.blendAlpha, true) } : null, key = JSON.stringify(how);
    let number = this.blends.get(key);
    if (number === undefined) { this.blends.set(key, (number = this.blendings.length)); this.blendings.push(how); }
    return (this.blend = number);
  }

  // Corners

  createVertexArray(): Shape { return { attributes: new Map(), layout: null }; }
  bindVertexArray(shape: Shape | null): void { this.shape = shape; }
  createBuffer(): Data { return { still: null, chunk: null, from: 0 }; }
  bindBuffer(_target: number, data: Data | null): void { this.data = data; }

  private still(what: Float32Array): Buffer {
    const buffer = this.device.createBuffer({ size: what.byteLength, usage: BUFFER.VERTEX, mappedAtCreation: true });
    new Float32Array(buffer.getMappedRange()).set(what);
    buffer.unmap();
    return buffer;
  }

  /** (what is there for one drawing alone has to be drawn before anything else is sent) */
  bufferData(_target: number, what: Float32Array, how: number): void {
    const data = this.data!;
    if (how === NAMES.STATIC_DRAW) { data.still = this.still(what); return; }
    this.open();
    data.chunk = this.corners.take(what.byteLength);
    data.from = this.corners.put(data.chunk, new Uint8Array(what.buffer, what.byteOffset, what.byteLength));
  }

  enableVertexAttribArray(_at: number): void {}
  vertexAttribPointer(at: number, size: number, type: number, _normalized: boolean, stride: number, from: number): void {
    const format = type === NAMES.UNSIGNED_BYTE ? "unorm8x4" : size === 1 ? "float32" : `float32x${size}`;
    this.shape!.attributes.set(at, { data: this.data!, format, stride: stride || size * 4, from, each: false });
    this.shape!.layout = null;
  }
  vertexAttribDivisor(at: number, each: number): void {
    this.shape!.attributes.get(at)!.each = each > 0;
    this.shape!.layout = null;
  }

  private layoutOf(shape: Shape): NonNullable<Shape["layout"]> {
    if (shape.layout) return shape.layout;
    const order: Data[] = [], buffers: { arrayStride: number; stepMode: string; attributes: object[] }[] = [];
    for (const [shaderLocation, { data, format, stride, from: offset, each }] of shape.attributes) {
      let i = order.indexOf(data);
      if (i < 0) { i = order.push(data) - 1; buffers.push({ arrayStride: stride, stepMode: each ? "instance" : "vertex", attributes: [] }); }
      buffers[i]!.attributes.push({ shaderLocation, format, offset });
    }
    const key = JSON.stringify(buffers);
    let number = this.layouts.indexOf(key);
    if (number < 0) number = this.layouts.push(key) - 1;
    return (shape.layout = { number, buffers, order });
  }

  // Drawing

  drawArrays(mode: number, first: number, count: number): void { this.draw(mode, first, count, 1); }
  drawArraysInstanced(mode: number, first: number, count: number, instances: number): void { this.draw(mode, first, count, instances); }

  private draw(mode: number, first: number, count: number, instances: number): void {
    const { program, shape, onto } = this;
    if (!program || !shape) return;
    const pass = this.pass && this.passOnto === onto ? this.pass : this.begin(false);
    if (!this.setView && !this.look(pass)) return;

    const layout = this.layoutOf(shape), strip = mode === NAMES.TRIANGLE_STRIP;
    const pipeline = this.pipelineOf(program, layout, strip, onto ? onto.texture!.format!.name : "canvas");
    if (pipeline !== this.setPipeline) pass.setPipeline((this.setPipeline = pipeline));

    if (program.sent !== this.sending) {
      program.sent = this.sending;
      program.chunk = this.uniforms.take(program.size);
      program.from = this.uniforms.put(program.chunk, new Uint8Array(program.bytes));
    }
    const group = this.groupOf(program);
    if (group !== this.setGroup || program.from !== this.setFrom) pass.setBindGroup(0, (this.setGroup = group), [(this.setFrom = program.from)]);

    for (let i = 0; i < layout.order.length; i++) {
      const { still, chunk, from } = layout.order[i]!, gpu = still ?? chunk!.gpu, set = this.setBuffers[i]!;
      if (set.gpu === gpu && set.from === from) continue;
      pass.setVertexBuffer(i, (set.gpu = gpu), (set.from = from));
    }
    pass.draw(count, instances, first);
    this.counts.draws++;
  }

  /** Sets the part of what is drawn on that is seen. False when it is none. */
  private look(pass: Pass): boolean {
    const { passWidth: wide, passHeight: high } = this, turned = !this.passOnto;
    const [x, y, width, height] = this.view;
    if (width <= 0 || height <= 0) return false;
    pass.setViewport(x, turned ? high - y - height : y, width, height, 0, 1);
    const [left, low, across, down] = this.cutting ? this.cut : [0, 0, wide, high];
    const x0 = Math.min(wide, Math.max(0, left)), x1 = Math.min(wide, Math.max(x0, left + across)), y0 = Math.min(high, Math.max(0, low)), y1 = Math.min(high, Math.max(y0, low + down));
    pass.setScissorRect(x0, turned ? high - y1 : y0, x1 - x0, y1 - y0);
    return (this.setView = true);
  }

  private pipelineOf(program: GpuProgram, layout: NonNullable<Shape["layout"]>, strip: boolean, format: string): object {
    const blend = this.blendNumber(), key = ((layout.number * 64 + blend) * 16 + FORMAT_NUMBERS.get(format)!) * 2 + (strip ? 1 : 0);
    const had = program.pipelines.get(key);
    if (had) return had;
    const { module, pipelineLayout } = program, constants = { CANVAS: format === "canvas" ? 1 : 0 }, how = this.blendings[blend];
    const pipeline = this.device.createRenderPipeline({
      label: program.shader.name,
      layout: pipelineLayout,
      vertex: { module, entryPoint: "vertex", constants, buffers: layout.buffers },
      fragment: { module, entryPoint: "fragment", constants, targets: [{ format: format === "canvas" ? this.canvasFormat : format, ...(how ? { blend: how } : {}) }] },
      primitive: { topology: strip ? "triangle-strip" : "triangle-list" },
    });
    program.pipelines.set(key, pipeline);
    this.counts.pipelines++;
    return pipeline;
  }

  private groupOf(program: GpuProgram): object {
    const { kinds, units } = program;
    let key = `${program.chunk!.id}`;
    for (let i = 0; i < kinds.length; i++) {
      const texture = this.textureOf(kinds[i]!, units[i]!);
      texture.used = this.sending;
      key += `,${texture.id}.${texture.how}`;
    }
    const had = program.groups.get(key);
    if (had) return had.gpu;
    const entries: object[] = [{ binding: 0, resource: { buffer: program.chunk!.gpu, size: program.size } }], group: Group = { key, of: program.groups, gpu: program };
    for (let i = 0; i < kinds.length; i++) {
      const texture = this.textureOf(kinds[i]!, units[i]!);
      texture.groups.add(group);
      entries.push({ binding: entries.length, resource: texture.view });
      if (kinds[i] === "smooth") entries.push({ binding: entries.length, resource: this.sampler(texture.how) });
    }
    group.gpu = this.device.createBindGroup({ layout: program.layout, entries });
    program.groups.set(key, group);
    this.counts.groups++;
    return group.gpu;
  }

  /** What is bound to a unit, or an empty one of its kind: WebGPU wants something there also when the shader does not read it. */
  private textureOf(kind: string, unit: number): Tex {
    const paged = kind === "pages" || kind === "numberPages", numbers = kind.startsWith("number"), bound = (paged ? this.paged : this.flat)[unit];
    if (bound?.gpu && bound.format!.numbers === numbers) return bound;
    let empty = this.empty.get(kind);
    if (!empty) {
      empty = this.createTexture();
      this.store(empty, numbers ? NAMES.R32UI : NAMES.RGBA8, 1, 1, 1, paged);
      this.empty.set(kind, empty);
    }
    return empty;
  }

  getParameter(what: number): number { return this.device.limits[what === NAMES.MAX_TEXTURE_SIZE ? "maxTextureDimension2D" : "maxTextureArrayLayers"]!; }
  /** (textures with half floats can always be drawn on) */
  getExtension(_name: string): object { return {}; }
}
Object.assign(Card.prototype, NAMES);
