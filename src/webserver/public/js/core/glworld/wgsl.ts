// The world's shaders for WebGPU (glgpu/card.ts): those of batch.ts, passes.ts and ribbon.ts, line by line. What each does and why
// is told there. A change to one is made in both; the map render test compares what they draw.
import type { GpuShader } from "../glgpu/shader.js";
import { FULLSCREEN_WGSL } from "../glmap/wgsl.js";

/** batch.ts, drawing from as many `textures`, with fades of `fade` colors. */
export const batchShader = (textures: number, fade: number): GpuShader => ({
  name: "pictures",
  uniforms: { uView: "vec2f", uShift: "vec2f" },
  textures: Object.fromEntries(Array.from({ length: textures }, (_, i) => [`uTextures[${i}]`, "smooth" as const])),
  code: `struct Corner {
  @builtin(position) position: vec4f, @location(0) at: vec2f,
  @location(1) @interpolate(flat) across: vec2f, @location(2) @interpolate(flat) down: vec2f, @location(3) @interpolate(flat) size: vec2f,
  @location(4) @interpolate(flat) part: vec4f, @location(5) @interpolate(flat) color: vec4f, @location(6) @interpolate(flat) how: vec4f, @location(7) @interpolate(flat) row: f32,
}
@vertex fn vertex(@location(0) aCorner: vec2f, @location(1) iAt: vec2f, @location(2) iAxes: vec4f, @location(3) iPart: vec4f, @location(4) iAlpha: f32, @location(5) iColor: vec4f, @location(6) iHow: vec4f) -> Corner {
  var v: Corner;
  v.size = vec2f(length(iAxes.xy), length(iAxes.zw));
  let most = max(v.size, vec2f(1e-4));
  let reach = select(1.5, 0.5, all(u.uShift == vec2f(0.0))) / most;
  v.across = vec2f(iAxes.x, iAxes.z) / most;
  v.down = vec2f(iAxes.y, iAxes.w) / most;
  let corner = aCorner * (1.0 + 2.0 * reach) - reach;
  v.at = corner * v.size;
  v.part = iPart;
  v.how = floor(iHow * 255.0 + 0.5);
  v.color = select(vec4f(iColor.rgb * iColor.a, iColor.a), vec4f(1.0), v.how.y == 2.0) * iAlpha;
  v.row = floor(iColor.r * 255.0 + 0.5);
  let at = iAt + iAxes.xy * corner.x + iAxes.zw * corner.y;
  v.position = placed(vec2f(at.x / u.uView.x * 2.0 - 1.0, 1.0 - at.y / u.uView.y * 2.0));
  return v;
}
var<private> v: Corner;
fn texel(at: vec2f) -> vec4f {
  switch (i32(v.how.x)) {
${Array.from({ length: textures }, (_, i) => `    case ${i + 1}: { return textureSampleLevel(uTextures${i}, uTextures${i}S, at / vec2f(textureDimensions(uTextures${i})), 0.0); }`).join("\n")}
    default: { return vec4f(1.0); }
  }
}
fn seen(spot: vec2f) -> vec4f {
  if (v.how.y == 3.0) {
    let edge = v.size.x * 0.5;
    let far = length(spot - v.size * 0.5);
    var within = clamp(edge - far + 0.5, 0.0, 1.0);
    if (v.part.x > 0.0) { within *= clamp(far - edge + v.part.x + 0.5, 0.0, 1.0); }
    return v.color * within;
  }
  var covered: vec2f;
  if (v.how.w > 0.5) { covered = clamp(min(spot + 0.5, v.size) - max(spot - 0.5, vec2f(0.0)), vec2f(0.0), vec2f(1.0)); }
  else { covered = step(vec2f(0.0), spot) * (1.0 - step(v.size, spot)); }
  let share = covered.x * covered.y;
  if (share <= 0.0) { return vec4f(0.0); }
  var color = v.color * share;
  if (v.how.x > 0.5) {
    var at = v.part.xy + v.part.zw * (spot / max(v.size, vec2f(1e-4)));
    if (v.how.y == 2.0) { color *= texel(vec2f(min(length(at), 1.0) * ${fade - 1}.0 + 0.5, v.row + 0.5)); }
    else if (v.how.y == 4.0) { color *= texel(at); }
    else {
      if (v.how.y < 0.5) { at = floor(at) + 0.5; }
      color *= texel(clamp(at, v.part.xy + 0.5, max(v.part.xy + 0.5, v.part.xy + v.part.zw - 0.5)));
    }
  }
  return color;
}
@fragment fn fragment(corner: Corner) -> @location(0) vec4f {
  v = corner;
  var color: vec4f;
  if (all(u.uShift == vec2f(0.0))) { color = seen(v.at); }
  else {
    let part = abs(u.uShift);
    let side = -sign(u.uShift.x) * v.across;
    let under = -sign(u.uShift.y) * v.down;
    color = seen(v.at) * (1.0 - part.x) * (1.0 - part.y);
    if (part.x > 0.0) { color += seen(v.at + side) * part.x * (1.0 - part.y); }
    if (part.y > 0.0) { color += seen(v.at + under) * (1.0 - part.x) * part.y; }
    if (part.x > 0.0 && part.y > 0.0) { color += seen(v.at + side + under) * part.x * part.y; }
  }
  if (all(color == vec4f(0.0))) { discard; }
  if (v.how.z > 0.5) { color.a = 0.0; }
  return color;
}`,
});

/** passes.ts LAY_FS; `ghostly`: what it does to a color \`c\`, in the terms of both languages. */
export const layShader = (ghostly: readonly string[]): GpuShader => ({
  name: "lay", uniforms: { uGrey: "i32" }, textures: { uSrc: "exact" },
  code: `${FULLSCREEN_WGSL}
@fragment fn fragment(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let size = vec2i(textureDimensions(uSrc));
  let here = vec2i(pixel(position, f32(size.y)));
  var color = textureLoad(uSrc, here, 0);
  if (u.uGrey == 0) { return color; }
  if (u.uGrey == 2) {
    color = vec4f(0.0);
    for (var y = -1; y <= 1; y++) {
      for (var x = -1; x <= 1; x++) {
        let far = abs(x) + abs(y);
        color += textureLoad(uSrc, clamp(here + vec2i(x, y), vec2i(0), size - 1), 0) * select(select(0.0113, 0.0838, far == 1), 0.6196, far == 0);
      }
    }
  }
  var c = vec3f(dot(color.rgb, vec3f(0.2126, 0.7152, 0.0722)));
  if (u.uGrey == 2) {
${ghostly.map((table) => `    c = clamp(c * ${table.replace(/^mat3\(/, "mat3x3f(")}, vec3f(0.0), vec3f(color.a));`).join("\n")}
  }
  return vec4f(c, color.a);
}`,
});

/** passes.ts GRADE_FS */
export const GRADE_GPU: GpuShader = {
  name: "grade",
  uniforms: {
    uHas: "vec4i", uFlashAt: "vec4f", uTop: "vec3f", uDark: "f32", uBottom: "vec3f", uWarmth: "f32", uWarm: "vec3f", uCool: "f32", uCoolIn: "vec3f", uSun: "f32", uCoolOut: "vec3f", uFlash: "f32",
    uFlashIn: "vec3f", uMiddle: "f32", uFlashMid: "vec3f", uFlashOut: "vec3f", uSize: "vec2f",
  },
  textures: { uScene: "exact", uDodge: "smooth", uLift: "smooth", uLight: "smooth", uRays: "smooth" },
  code: `${FULLSCREEN_WGSL}
fn grain(p: vec2f) -> f32 {
  var q = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
fn screened(under: vec3f, light: vec3f) -> vec3f { return under + light - under * light; }
fn dodged(under: vec3f, light: vec3f) -> vec3f { return min(under / max(1.0 - light, vec3f(1e-4)), vec3f(1.0)); }
@fragment fn fragment(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let here = pixel(position, u.uSize.y);
  let at = here / u.uSize;
  let seen = vec2f(at.x, 1.0 - at.y);
  var c = textureLoad(uScene, vec2i(here), 0).rgb;
  if (u.uDark > 0.0) { c *= mix(vec3f(1.0), screened(mix(u.uTop, u.uBottom, seen.y), u.uWarm * u.uWarmth * max(0.0, 1.0 - seen.y / 0.7)), u.uDark); }
  if (u.uHas.x > 0) {
    let light = textureSampleLevel(uDodge, uDodgeS, at, 0.0);
    if (light.a > 0.0) { c = mix(c, dodged(c, min(light.rgb / light.a, vec3f(1.0))), min(light.a, 1.0)); }
  }
  if (u.uHas.y > 0) { c = dodged(c, min(textureSampleLevel(uLift, uLiftS, at, 0.0).rgb, vec3f(1.0)) * (1.0 - 0.06 * (1.0 - grain(here + 7.0)))); }
  if (u.uCool > 0.0) { c = screened(c, mix(u.uCoolIn, u.uCoolOut, min(1.0, length((seen - vec2f(0.5, 0.4)) / vec2f(1.2, 1.0)))) * u.uCool); }
  if (u.uHas.w > 0) { c = screened(c, textureSampleLevel(uRays, uRaysS, seen, 0.0).rgb * u.uSun); }
  if (u.uFlash > 0.0) {
    let far = min(1.0, length((seen - u.uFlashAt.xy) / u.uFlashAt.zw));
    var flash: vec3f;
    if (far < u.uMiddle) { flash = mix(u.uFlashIn, u.uFlashMid, far / u.uMiddle); } else { flash = mix(u.uFlashMid, u.uFlashOut, (far - u.uMiddle) / (1.0 - u.uMiddle)); }
    c = screened(c, flash * u.uFlash);
  }
  if (u.uHas.z > 0) { c = screened(c, min(textureSampleLevel(uLight, uLightS, at, 0.0).rgb + grain(here) / 255.0, vec3f(1.0))); }
  return vec4f(c, 1.0);
}`,
};

/** ribbon.ts */
export const RIBBON_GPU: GpuShader = {
  name: "ribbon", uniforms: { uColor: "vec4f", uView: "vec2f" }, textures: {},
  code: `struct Corner { @builtin(position) position: vec4f, @location(0) side: vec2f }
@vertex fn vertex(@location(0) aAt: vec2f, @location(1) aSide: vec2f) -> Corner {
  return Corner(placed(vec2f(aAt.x / u.uView.x * 2.0 - 1.0, 1.0 - aAt.y / u.uView.y * 2.0)), aSide);
}
@fragment fn fragment(corner: Corner) -> @location(0) vec4f {
  let side = corner.side;
  return u.uColor * clamp(min(side.x + 0.5, side.y) - max(side.x - 0.5, -side.y), 0.0, 1.0);
}`,
};
