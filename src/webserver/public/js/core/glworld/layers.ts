// The sheets the world is drawn on before it is shown: textures as large as the canvas (or a share of it), on which everything
// has the place it has on the canvas.
import type { Target } from "./batch.js";

/**
 * scene: the world, as it is by daylight. spare: where it goes while its colors are changed.
 * ghosts: those who are dead, who keep their colors. over: what lies over the characters. covers: the roofs and treetops of it. worn: what characters wear, before it is cut to those.
 * kept: the scene before the weather, of which the light and the weather leave some as it is (batch.ts "unlit").
 * light, dodge, lift: the light at night (lightmap.ts).
 */
export type LayerName = "scene" | "spare" | "ghosts" | "over" | "covers" | "worn" | "kept" | "light" | "dodge" | "lift";
export type Layer = Target & { texture: WebGLTexture };

/** Faint light needs the steps between the 256 of a color. `scale`: its share of the canvas's size, for what is soft. */
const KINDS: Record<LayerName, { fine?: boolean; scale?: number }> = {
  scene: {}, spare: {}, ghosts: {}, over: {}, covers: {}, worn: {}, kept: {}, light: { fine: true }, dodge: {}, lift: { fine: true, scale: 0.5 },
};

export class Layers {
  private readonly layers = new Map<LayerName, Layer>();
  private readonly fine: boolean;

  constructor(private readonly gl: WebGL2RenderingContext, private readonly canvas: { width: number; height: number }) {
    this.fine = !!(gl.getExtension("EXT_color_buffer_float") ?? gl.getExtension("EXT_color_buffer_half_float"));
  }

  /** A layer, made (empty) when it is not there yet or the canvas has another size. */
  get(name: LayerName): Layer {
    const { gl, canvas } = this, { fine = false, scale = 1 } = KINDS[name];
    const width = Math.max(1, Math.ceil(canvas.width * scale)), height = Math.max(1, Math.ceil(canvas.height * scale));
    const have = this.layers.get(name);
    if (have && have.width === width && have.height === height) return have;
    if (have) { gl.deleteTexture(have.texture); gl.deleteFramebuffer(have.framebuffer); }
    const texture = gl.createTexture()!, framebuffer = gl.createFramebuffer()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, fine && this.fine ? gl.RGBA16F : gl.RGBA8, width, height);
    for (const [what, how] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, what, how);
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    const layer: Layer = { texture, framebuffer, width, height, clear: name !== "scene" && name !== "spare" };
    this.layers.set(name, layer);
    this.wipe(layer);
    return layer;
  }

  /** Empties a layer: see-through, or black for the scene. */
  wipe(layer: Layer): void {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, layer.clear ? 0 : 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  /** The two have each other's names from now on. */
  swap(a: LayerName, b: LayerName): void {
    const was = this.get(a);
    this.layers.set(a, this.get(b));
    this.layers.set(b, was);
  }
}
