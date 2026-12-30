// What is done to the whole picture at once: a layer laid over another, the world without its colors (for the dead), and at the
// end of a frame the time of day and all the light, which goes onto the canvas.
import { FULLSCREEN_VS } from "../glmap/shaders.js";
import { getGL, link, type Program } from "../glmap/context.js";
import { changesOf } from "../picturechanges.js";
import { lay, type Laying } from "./batch.js";
import { GRADE_GPU, layShader } from "./wgsl.js";
import type { Layer } from "./layers.js";

export type Rgb = readonly [number, number, number];

/** How the world is lit in a frame (skylight.ts). Colors from 0 to 1. */
export type Look = {
  /** How dark it is, 0 to 1, in the colors the light has left at the top and the bottom of the screen; `warm`: a glow from the top, `warmth` strong. */
  dark: number; top: Rgb; bottom: Rgb; warm: Rgb; warmth: number;
  /** A shine over all, from the middle to the edge, `cool` strong. */
  cool: number; coolIn: Rgb; coolOut: Rgb;
  /** The sun's rays, `sun` strong. */
  sun: number; rays: HTMLCanvasElement | null;
  /** Lightning: from where on the screen (0 to 1), how far it reaches there, where its middle color lies, and its three colors. */
  flash: { level: number; x: number; y: number; wide: number; high: number; middle: number; colors: readonly [Rgb, Rgb, Rgb] } | null;
};

/** The light at night, each on a layer, or null when there is none of it. */
export type Lights = { dodge: Layer | null; lift: Layer | null; light: Layer | null };

/** For those who are dead: "plain" takes the colors away, "ghostly" leaves a cold blue. */
export type Grey = "plain" | "ghostly";

type Table = readonly [number, number, number, number, number, number, number, number, number];

/** What CSS's filters of the same names do to a color, as rows. */
export const sepia = (k: number): Table => { const l = 1 - k; return [0.393 + 0.607 * l, 0.769 - 0.769 * l, 0.189 - 0.189 * l, 0.349 - 0.349 * l, 0.686 + 0.314 * l, 0.168 - 0.168 * l, 0.272 - 0.272 * l, 0.534 - 0.534 * l, 0.131 + 0.869 * l]; };
export const saturate = (k: number): Table => [0.213 + 0.787 * k, 0.715 - 0.715 * k, 0.072 - 0.072 * k, 0.213 - 0.213 * k, 0.715 + 0.285 * k, 0.072 - 0.072 * k, 0.213 - 0.213 * k, 0.715 - 0.715 * k, 0.072 + 0.928 * k];
export const hueRotate = (degrees: number): Table => {
  const c = Math.cos((degrees * Math.PI) / 180), s = Math.sin((degrees * Math.PI) / 180);
  return [0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928, 0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.14, 0.072 - c * 0.072 - s * 0.283, 0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072];
};
const mat = (t: Table): string => `mat3(${t.map((n) => n.toFixed(5)).join(", ")})`;

/** What makes the world of the dead a cold blue, one after the other. */
const GHOSTLY = [sepia(0.4), hueRotate(185), saturate(2.2)].map(mat);
export const LAY_GPU = layShader(GHOSTLY);

const LAY_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uSrc;
uniform int uGrey;
out vec4 color;
vec4 at(ivec2 by) { return texelFetch(uSrc, clamp(ivec2(gl_FragCoord.xy) + by, ivec2(0), textureSize(uSrc, 0) - 1), 0); }
void main() {
  color = at(ivec2(0));
  if (uGrey == 0) return;
  // (blurred by half a pixel)
  if (uGrey == 2) {
    color *= 0.6196;
    color += 0.0838 * (at(ivec2(1, 0)) + at(ivec2(-1, 0)) + at(ivec2(0, 1)) + at(ivec2(0, -1)));
    color += 0.0113 * (at(ivec2(1, 1)) + at(ivec2(-1, 1)) + at(ivec2(1, -1)) + at(ivec2(-1, -1)));
  }
  vec3 c = vec3(dot(color.rgb, vec3(0.2126, 0.7152, 0.0722)));
  if (uGrey == 2) {
    // (each row is multiplied with the color, so the color stands before the table)
${GHOSTLY.map((table) => `    c = clamp(c * ${table}, 0.0, color.a);`).join("\n")}
  }
  color.rgb = c;
}`;

const GRADE_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uScene, uDodge, uLift, uLight, uRays, uKept;
uniform ivec4 uHas;
uniform vec2 uSize;
uniform float uDark, uWarmth, uCool, uSun, uFlash, uMiddle;
uniform vec3 uTop, uBottom, uWarm, uCoolIn, uCoolOut, uFlashIn, uFlashMid, uFlashOut;
uniform vec4 uFlashAt;
out vec4 color;
// always the same for a pixel, and like chance from one to the next
float grain(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
vec3 screened(vec3 under, vec3 light) { return under + light - under * light; }
// what light falling on it makes of it: brighter in its own colors, black stays black
vec3 dodged(vec3 under, vec3 light) { return min(under / max(1.0 - light, 1e-4), 1.0); }
void main() {
  vec2 at = gl_FragCoord.xy / uSize;
  // (down from the top)
  vec2 seen = vec2(at.x, 1.0 - at.y);
  vec3 c = texelFetch(uScene, ivec2(gl_FragCoord.xy), 0).rgb;
  if (uDark > 0.0) c *= mix(vec3(1.0), screened(mix(uTop, uBottom, seen.y), uWarm * uWarmth * max(0.0, 1.0 - seen.y / 0.7)), uDark);
  if (uHas.x > 0) {
    vec4 light = texture(uDodge, at);
    if (light.a > 0.0) c = mix(c, dodged(c, min(light.rgb / light.a, 1.0)), min(light.a, 1.0));
  }
  if (uHas.y > 0) c = dodged(c, min(texture(uLift, at).rgb, 1.0) * (1.0 - 0.06 * (1.0 - grain(gl_FragCoord.xy + 7.0))));
  if (uCool > 0.0) c = screened(c, mix(uCoolIn, uCoolOut, min(1.0, length((seen - vec2(0.5, 0.4)) / vec2(1.2, 1.0)))) * uCool);
  if (uHas.w > 0) c = screened(c, texture(uRays, seen).rgb * uSun);
  if (uFlash > 0.0) {
    float far = min(1.0, length((seen - uFlashAt.xy) / uFlashAt.zw));
    c = screened(c, (far < uMiddle ? mix(uFlashIn, uFlashMid, far / uMiddle) : mix(uFlashMid, uFlashOut, (far - uMiddle) / (1.0 - uMiddle))) * uFlash);
  }
  // (a light that fades over a hundred pixels has few steps to do it in: the grain keeps them from showing as rings)
  if (uHas.z > 0) c = screened(c, min(texture(uLight, at).rgb + grain(gl_FragCoord.xy) / 255.0, 1.0));
  // (its alpha is how much the light and the weather fall on it: batch.ts "unlit")
  vec4 kept = texelFetch(uKept, ivec2(gl_FragCoord.xy), 0);
  color = vec4(mix(kept.rgb, c, kept.a), 1.0);
}`;

/** The first of the units the layers are bound to: after those of batch.ts. */
const UNIT = 24;

export class Passes {
  private readonly layer: Program;
  private readonly grade: Program;
  private rays: { texture: WebGLTexture; of: HTMLCanvasElement; changes: number } | null = null;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.layer = link(gl, FULLSCREEN_VS, LAY_FS, LAY_GPU);
    this.grade = link(gl, FULLSCREEN_VS, GRADE_FS, GRADE_GPU);
  }

  private bind(unit: number, texture: WebGLTexture): void {
    this.gl.activeTexture(this.gl.TEXTURE0 + UNIT + unit);
    this.gl.bindTexture(this.gl.TEXTURE_2D, texture);
  }

  private draw(): void {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindVertexArray(getGL()!.quad);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindVertexArray(null);
  }

  /** Lays a layer over what the card is set to draw on, pixel for pixel. */
  lay(source: Layer, laying: Laying | null, grey: Grey | null = null): void {
    const { gl, layer } = this;
    if (laying) lay(gl, laying);
    else gl.disable(gl.BLEND);
    gl.useProgram(layer.program);
    this.bind(0, source.texture);
    gl.uniform1i(layer.u("uSrc"), UNIT);
    gl.uniform1i(layer.u("uGrey"), grey === "ghostly" ? 2 : grey ? 1 : 0);
    this.draw();
  }

  /** Shows the scene as it is lit. `kept`: what it was before the weather. */
  show(scene: Layer, look: Look, lights: Lights, kept: Layer = scene): void {
    const { gl, grade: { program, u } } = this, at = (name: string) => u(name);
    gl.disable(gl.BLEND);
    gl.useProgram(program);
    this.bind(0, scene.texture);
    for (const [i, light] of [lights.dodge, lights.lift, lights.light].entries()) if (light) this.bind(i + 1, light.texture);
    const rays = look.sun > 0 && look.rays ? this.raysOf(look.rays) : null;
    if (rays) this.bind(4, rays);
    this.bind(5, kept.texture);
    // (a sampler with nothing bound to its unit must not be read: uHas)
    for (const [i, name] of ["uScene", "uDodge", "uLift", "uLight", "uRays", "uKept"].entries()) gl.uniform1i(at(name), UNIT + i);
    gl.uniform4i(at("uHas"), lights.dodge ? 1 : 0, lights.lift ? 1 : 0, lights.light ? 1 : 0, rays ? 1 : 0);
    gl.uniform2f(at("uSize"), scene.width, scene.height);
    const { flash } = look;
    for (const [name, value] of [["uDark", look.dark], ["uWarmth", look.warmth], ["uCool", look.cool], ["uSun", look.sun], ["uFlash", flash?.level ?? 0], ["uMiddle", flash?.middle ?? 0.5]] as const) gl.uniform1f(at(name), value);
    for (const [name, [r, g, b]] of [["uTop", look.top], ["uBottom", look.bottom], ["uWarm", look.warm], ["uCoolIn", look.coolIn], ["uCoolOut", look.coolOut]] as const) gl.uniform3f(at(name), r, g, b);
    if (flash) {
      gl.uniform4f(at("uFlashAt"), flash.x, flash.y, flash.wide, flash.high);
      for (const [i, name] of ["uFlashIn", "uFlashMid", "uFlashOut"].entries()) gl.uniform3f(at(name), ...flash.colors[i]!);
    }
    this.draw();
    gl.enable(gl.BLEND);
  }

  private raysOf(picture: HTMLCanvasElement): WebGLTexture {
    const { gl } = this, changes = changesOf(picture);
    if (this.rays?.of === picture && this.rays.changes === changes) return this.rays.texture;
    const texture = this.rays?.texture ?? gl.createTexture()!;
    this.bind(4, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    for (const [what, how] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, what, how);
    this.rays = { texture, of: picture, changes };
    return texture;
  }
}
