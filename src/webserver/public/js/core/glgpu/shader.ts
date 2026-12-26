// What a shader for WebGPU is made of. Its uniforms and textures have the names they have in GLSL and are set by them; the lines
// that declare them are written here, so that where each value lies is known on both sides.

/** What a uniform is: a number or a few, or as many of one as said. (Those that are listed lie four to a vector.) */
export type UniformType = "f32" | "i32" | "vec2f" | "vec2i" | "vec3f" | "vec4f" | "vec4i" | readonly ["f32" | "i32" | "vec4f", number];

/** How a texture is read: "smooth" with a sampler (<name>S), the others texel by texel. */
export type TextureType = "smooth" | "exact" | "pages" | "numbers" | "numberPages";

export type GpuShader = {
  name: string;
  uniforms: Readonly<Record<string, UniformType>>;
  textures: Readonly<Record<string, TextureType>>;
  /** With the functions `vertex` and `fragment`. Uniforms are read from `u`. */
  code: string;
};

/** Where a uniform lies in the buffer, in bytes. */
export type Place = { at: number; size: number };

const SIZES: Record<string, readonly [size: number, align: number]> = { f32: [4, 4], i32: [4, 4], vec2f: [8, 8], vec2i: [8, 8], vec3f: [12, 16], vec4f: [16, 16], vec4i: [16, 16] };

/** Where each uniform lies, and how large all of them are together. */
export function placesOf(uniforms: GpuShader["uniforms"]): { places: Map<string, Place>; size: number } {
  const places = new Map<string, Place>();
  let end = 0;
  for (const [name, type] of Object.entries(uniforms)) {
    const listed = typeof type !== "string";
    const [size, align] = listed ? [type[0] === "vec4f" ? type[1] * 16 : Math.ceil(type[1] / 4) * 16, 16] : SIZES[type]!;
    const at = Math.ceil(end / align) * align;
    places.set(name, { at, size });
    end = at + size;
  }
  return { places, size: Math.max(16, Math.ceil(end / 16) * 16) };
}

const typeOf = (type: UniformType): string => {
  if (typeof type === "string") return type;
  const [of, count] = type;
  return of === "vec4f" ? `array<vec4f, ${count}>` : `array<vec4<${of}>, ${Math.ceil(count / 4)}>`;
};

const TEXTURES: Record<TextureType, string> = { smooth: "texture_2d<f32>", exact: "texture_2d<f32>", pages: "texture_2d_array<f32>", numbers: "texture_2d<u32>", numberPages: "texture_2d_array<u32>" };

/** Where a function that the card begins with starts. (Safari takes no constant that such a function does not use.) */
const ENTRY = /@(?:vertex|fragment) fn [^{]*\{/g;

/** The name of one of several textures ("uTextures[3]") in the shader. */
export const spelled = (name: string): string => name.replace(/\[(\d+)\]$/, "$1");

/**
 * The whole source. WebGL's rows go up from the bottom and WebGPU's down from the top. On a texture they are drawn as WebGL has
 * them, so that all who read it find what they expect; only on the canvas (CANVAS) they are turned round, as it is looked at.
 */
export function sourceOf(shader: GpuShader): string {
  let binding = 1;
  const textures = Object.entries(shader.textures).map(([name, type]) => {
    const lines = `@group(0) @binding(${binding++}) var ${spelled(name)}: ${TEXTURES[type]};`;
    return type === "smooth" ? `${lines}\n@group(0) @binding(${binding++}) var ${spelled(name)}S: sampler;` : lines;
  });
  const fields = Object.entries(shader.uniforms).map(([name, type]) => `  ${name}: ${typeOf(type)},`);
  return `override CANVAS: bool = false;
struct Uniforms {
${fields.length ? fields.join("\n") : "  none: vec4f,"}
}
@group(0) @binding(0) var<uniform> u: Uniforms;
${textures.join("\n")}
// gl_Position, and gl_FragCoord.xy on something \`height\` high
fn placed(at: vec2f) -> vec4f { return vec4f(at.x, select(-at.y, at.y, CANVAS), 0.0, 1.0); }
fn pixel(position: vec4f, height: f32) -> vec2f { return vec2f(position.x, select(position.y, height - position.y, CANVAS)); }
${shader.code.replace(ENTRY, "$&\n  _ = CANVAS;")}`;
}

/** The constants of a GLSL source, so that they are written once. */
export function constantsOf(glsl: string): string {
  const types: Record<string, string> = { float: "f32", int: "i32", uint: "u32", vec2: "vec2f", vec3: "vec3f" };
  const lines: string[] = [];
  for (const [, type, list] of glsl.matchAll(/^const (float|int|uint|vec2|vec3) ([^;]+);/gm)) {
    for (const one of type!.startsWith("vec") ? [list!] : list!.split(",")) {
      const [name, value] = one.split("=").map((part) => part.trim());
      lines.push(`const ${name}: ${types[type!]} = ${value!.replace(/\bvec([23])\(/g, "vec$1f(")};`);
    }
  }
  return lines.join("\n");
}
