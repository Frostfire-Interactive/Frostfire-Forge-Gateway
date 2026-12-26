// Opens the graphics card by way of WebGPU, where the browser has it.
import { Card } from "./card.js";
import type { GpuShader } from "./shader.js";
import type { CanvasContext, Gpu } from "./types.js";

/** Errors said in the console. A wrong call is wrong in every frame: after so many it is no use to go on. */
const TOLD = 10;
/** ms the card may take to open. A driver that never answers must not leave the screen black. */
const PATIENCE = 6000;

/**
 * The card for a canvas on which nothing was opened yet, once it is ready to draw with these shaders. Null when there is none:
 * the canvas is then still as it was. `lost` is told when the card is gone, `useless` when it does not do what it is told.
 */
export async function openCard(canvas: HTMLCanvasElement, shaders: readonly GpuShader[], lost: () => void, useless: () => void, patience = PATIENCE): Promise<Card | null> {
  const wait = { over: false };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((done) => {
    timer = setTimeout(() => {
      wait.over = true;
      console.warn("glgpu: WebGPU is not used: it does not answer");
      done(null);
    }, patience);
  });
  try {
    return await Promise.race([open(canvas, shaders, lost, useless, wait), late]);
  } finally {
    clearTimeout(timer);
  }
}

async function open(canvas: HTMLCanvasElement, shaders: readonly GpuShader[], lost: () => void, useless: () => void, wait: { over: boolean }): Promise<Card | null> {
  const gpu = (navigator as unknown as { gpu?: Gpu }).gpu;
  try {
    const adapter = await gpu?.requestAdapter();
    // (one that is only made up by the processor is slower than WebGL may be)
    if (!gpu || !adapter || (adapter.info?.isFallbackAdapter ?? adapter.isFallbackAdapter)) return null;
    const { limits } = adapter;
    const device = await adapter.requestDevice({ requiredLimits: { maxTextureDimension2D: Math.min(limits.maxTextureDimension2D!, 16384), maxTextureArrayLayers: limits.maxTextureArrayLayers } });
    let told = 0;
    device.addEventListener("uncapturederror", (event) => {
      if (++told > TOLD) return;
      console.error(`glgpu: ${(event as unknown as { error: { message: string } }).error.message}`);
      if (told === TOLD) useless();
    });
    const format = gpu.getPreferredCanvasFormat();
    // (the canvas can only be asked for one kind of context: not before it is known that this one works)
    device.pushErrorScope("validation");
    const card = new Card(device, () => canvas.getContext("webgpu") as unknown as CanvasContext, format, canvas);
    for (const shader of shaders) card.make(shader);
    const wrong = await device.popErrorScope();
    if (wrong || wait.over) {
      if (wrong) console.warn(`glgpu: WebGPU is not used: ${wrong.message}`);
      device.destroy();
      return null;
    }
    void device.lost.then(({ reason, message }) => {
      console.warn(`glgpu: the graphics card is gone (${reason}) ${message}`);
      lost();
    });
    return card;
  } catch (error) {
    console.warn("glgpu: WebGPU is not used:", error);
    return null;
  }
}
