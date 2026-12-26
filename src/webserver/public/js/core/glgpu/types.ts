// The part of WebGPU that is used here. (TypeScript's own list of what a browser has does not know it yet.)

export interface Gpu { requestAdapter(): Promise<Adapter | null>; getPreferredCanvasFormat(): string }
export interface Adapter { limits: Record<string, number>; info?: { isFallbackAdapter?: boolean; vendor?: string; architecture?: string }; isFallbackAdapter?: boolean; requestDevice(wanted: object): Promise<Device> }

export interface Device extends EventTarget {
  readonly queue: Queue;
  readonly limits: Record<string, number>;
  readonly lost: Promise<{ reason: string; message: string }>;
  createBuffer(of: { size: number; usage: number; mappedAtCreation?: boolean }): Buffer;
  createTexture(of: object): Texture;
  createSampler(of: object): object;
  createShaderModule(of: { label?: string; code: string }): object;
  createBindGroupLayout(of: object): object;
  createPipelineLayout(of: object): object;
  createBindGroup(of: object): object;
  createRenderPipeline(of: object): object;
  createRenderPipelineAsync(of: object): Promise<object>;
  createCommandEncoder(): Encoder;
  pushErrorScope(kind: "validation" | "internal" | "out-of-memory"): void;
  popErrorScope(): Promise<{ message: string } | null>;
  destroy(): void;
}

export interface Queue {
  submit(what: object[]): void;
  writeBuffer(to: Buffer, at: number, from: ArrayBufferLike, start: number, size: number): void;
  writeTexture(to: object, from: ArrayBufferView, layout: { offset: number; bytesPerRow: number; rowsPerImage: number }, size: readonly number[]): void;
  copyExternalImageToTexture(from: object, to: object, size: readonly number[]): void;
  onSubmittedWorkDone(): Promise<void>;
}

export interface Buffer { getMappedRange(): ArrayBuffer; unmap(): void; destroy(): void }
export interface Texture { readonly width: number; readonly height: number; createView(of?: object): object; destroy(): void }
export interface Encoder { beginRenderPass(of: object): Pass; copyTextureToTexture(from: object, to: object, size: readonly number[]): void; finish(): object }
export interface Pass {
  setPipeline(to: object): void;
  setBindGroup(at: number, to: object, offsets?: readonly number[]): void;
  setVertexBuffer(at: number, to: Buffer, from?: number): void;
  setViewport(x: number, y: number, width: number, height: number, near: number, far: number): void;
  setScissorRect(x: number, y: number, width: number, height: number): void;
  draw(corners: number, instances?: number, first?: number): void;
  end(): void;
}
export interface CanvasContext { configure(as: object): void; unconfigure(): void; getCurrentTexture(): Texture }

/** GPUBufferUsage, GPUTextureUsage and GPUShaderStage. */
export const BUFFER = { COPY_DST: 0x8, VERTEX: 0x20, UNIFORM: 0x40 } as const;
export const TEXTURE = { COPY_SRC: 0x1, COPY_DST: 0x2, BINDING: 0x4, RENDER: 0x10 } as const;
export const STAGE = { VERTEX: 0x1, FRAGMENT: 0x2 } as const;
