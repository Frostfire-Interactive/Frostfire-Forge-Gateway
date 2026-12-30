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
fn chance(p: vec2f) -> f32 {
  var q = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
fn uneven(p: vec2f, around: f32) -> f32 {
  let at = floor(p);
  var part = p - at;
  part = part * part * (3.0 - 2.0 * part);
  let a = at.x - around * floor(at.x / around);
  let b = select(a + 1.0, 0.0, a + 1.0 >= around);
  return mix(mix(chance(vec2f(a, at.y)), chance(vec2f(b, at.y)), part.x), mix(chance(vec2f(a, at.y + 1.0)), chance(vec2f(b, at.y + 1.0)), part.x), part.y);
}
fn over(under: vec4f, c: vec3f, a: f32) -> vec4f { return vec4f(c * a, a) + under * (1.0 - a); }
fn shine(under: vec4f, c: vec3f, a: f32) -> vec4f { return vec4f(under.rgb + c * a, min(1.0, under.a + a * 0.35)); }
fn smolder(at: vec2f, deep: f32, wide: f32, t: f32, base: vec3f) -> vec4f {
  if (deep < 0.0) { return vec4f(0.0); }
  let slow = uneven(at / 26.0 + vec2f(500.0 + t * 0.25, 400.0 - t * 0.18), 4096.0) * 0.65 + uneven(at / 11.0 + vec2f(1500.0 - t * 0.2, 200.0 + t * 0.3), 4096.0) * 0.35;
  let soft = smoothstep(0.0, min(16.0, wide * 0.5), deep);
  let heat = smoothstep(0.25, 0.75, slow) * (0.9 + 0.1 * sin(t * 2.2));
  var c = over(vec4f(0.0), base * vec3f(0.62, 0.34, 0.2), soft * 0.30);
  c = over(c, base, soft * (0.18 + 0.14 * heat));
  let home = floor(at / 10.0) + 500.0;
  let own = vec2f(chance(home), chance(home + 57.0));
  let off = floor(at) - floor((home - 499.85 + own * 0.7) * 10.0);
  let lit = sin(fract(t * (0.22 + 0.2 * own.y) + own.x * 9.0) * 3.1416);
  let far = abs(off.x) + abs(off.y);
  let ember = step(0.55, chance(home + 91.0)) * lit * lit * select(select(0.0, 0.4, far < 1.5), 1.0, far < 0.5);
  return min(shine(c, vec3f(1.0, 0.72, 0.28), soft * ember), vec4f(1.0));
}
fn marked(spot: vec2f) -> vec4f {
  let k = v.part.w;
  let t = v.part.z;
  let state = v.part.y;
  let part = v.part.x;
  let done = clamp(state, 0.0, 1.0);
  var deep = 0.0;
  var swept = 0.0;
  var wide = 1.0;
  var begun = 0.0;
  var around = 4096.0;
  var flow = vec2f(0.0);
  var on = vec2f(0.0);
  if (v.how.y == 8.0) {
    let at = vec2f(spot.x, spot.y - v.size.y * 0.5) / k - vec2f(12.0, 0.0);
    let size = v.size / k - vec2f(24.0);
    deep = min(min(at.x, size.x - at.x), size.y * 0.5 - abs(at.y));
    swept = done * size.x - at.x;
    wide = size.y * 0.5;
    begun = at.x / size.x;
    flow = vec2f(at.y / 13.0, at.x / 46.0 - t * 1.9);
    on = at;
  } else {
    let at = (spot - v.size * 0.5) / k;
    on = at;
    let size = v.size.x * 0.5 / k - 12.0;
    let far = length(at);
    let turn = atan2(at.y, at.x);
    begun = far / size;
    swept = done * size - far;
    if (v.how.y == 6.0) {
      deep = size - far;
      wide = size;
      if (part > 0.0) {
        deep = min(deep, far - part);
        swept = far - (size - (size - part) * done);
        wide = (size - part) * 0.5;
        begun = (far - part) / (size - part);
      }
      around = max(3.0, floor(size / 18.0));
      flow = vec2f((turn / 6.2831853 + deep / (size + 40.0) * 0.8 + t * 7.0 / size) * around, deep / 17.0 + t * 0.7);
    } else {
      let side = vec2f(cos(part), sin(part));
      let up = vec2f(at.x, abs(at.y));
      let past = length(up - side * clamp(dot(up, side), 0.0, size)) * sign(up.y * side.x - up.x * side.y);
      deep = -max(far - size, past);
      wide = size * min(0.5, part * 0.6);
      flow = vec2f(turn * size / 20.0, far / 46.0 - t * 1.9);
    }
  }
  if (deep < -9.0) { return vec4f(0.0); }
  let base = v.color.rgb / max(v.color.a, 1e-4);
  let hot = min(base + vec3f(0.22, 0.44, 0.10), vec3f(1.0));
  let dark = base * vec3f(0.8, 0.45, 0.6);
  if (state < 0.0) { return smolder(on, deep, wide, t, base) * v.color.a * -state; }
  let inside = clamp(deep * k + 0.5, 0.0, 1.0);
  let warp = uneven(flow + vec2f(0.0, 3.0), around) - 0.5;
  let energy = uneven(flow + vec2f(warp * 1.6, warp * 0.8), around) * 0.62 + uneven(flow * 2.0 + vec2f(warp * 2.4 + 5.0, 9.0 - t * 0.5), around * 2.0) * 0.38;
  let spill = smoothstep(-9.0, -1.0, deep);
  let streaks = smoothstep(0.36, 0.80, energy);
  if (state > 1.0) {
    let still = 2.0 - state;
    let ran = 1.0 - still * still;
    let off = ran * 1.15 - begun + (energy - 0.5) * 0.25;
    let wave = select(exp(off / 0.05), exp(-off / 0.22), off > 0.0);
    var burst = over(vec4f(0.0), mix(dark, base, still), inside * still * (0.15 + 0.35 * streaks));
    burst = over(burst, mix(base, hot, 0.5 + 0.5 * still), inside * wave * still * (0.35 + 0.65 * streaks));
    burst = shine(burst, mix(hot, vec3f(1.0, 0.95, 0.85), still), inside * (wave * still * (0.25 + 0.6 * streaks) + still * still * still * 0.45));
    return min(shine(burst, mix(base, hot, still), exp(-abs(deep) / 4.0) * spill * still * 0.8), vec4f(1.0)) * v.color.a;
  }
  let band = min(wide * 0.9, select(30.0, 40.0, v.how.y == 6.0));
  let haste = clamp((done - 0.72) / 0.28, 0.0, 1.0);
  let pulse = 0.5 + 0.5 * sin(t * 6.0 + haste * haste * 14.0);
  let edge = exp(-max(deep, 0.0) / (band * 0.55));
  let veins = smoothstep(0.50 - edge * 0.22, 0.86 - edge * 0.18, energy);
  var seen = over(vec4f(0.0), dark * 0.45, inside * (0.20 + 0.22 * exp(-max(deep, 0.0) / band)));
  seen = over(seen, base * 0.9, inside * veins * (0.16 + 0.62 * edge));
  seen = shine(seen, mix(base, hot, 0.35), inside * veins * veins * edge * 0.75);
  let ragged = swept + (energy - 0.5) * 18.0 * clamp(deep / 14.0, 0.0, 1.0);
  let gone = smoothstep(-2.0, 4.0, ragged);
  let front = select(exp(ragged / 3.5), exp(-ragged / 20.0), ragged > 0.0);
  seen = over(seen, base * 0.8, inside * gone * (0.05 + 0.16 * streaks));
  seen = over(seen, base, inside * front * (0.08 + 0.55 * streaks));
  seen = shine(seen, mix(base, hot, 0.6), inside * front * front * (0.05 + 0.75 * streaks * streaks));
  let rim = exp(-abs(deep - 1.4) / 1.3);
  seen = shine(seen, mix(dark, base, 0.55), exp(-abs(deep) / 6.5) * spill * (0.62 + 0.25 * pulse * haste));
  seen = over(seen, mix(base, hot, min(1.0, 0.45 + 0.5 * smoothstep(0.3, 0.8, energy) + 0.3 * haste)), clamp(rim * (0.75 + 0.5 * energy), 0.0, 1.0));
  seen = shine(seen, vec3f(1.0, 0.92, 0.8), rim * haste * (0.2 + 0.45 * pulse));
  return min(seen, vec4f(1.0)) * v.color.a;
}
fn seen(spot: vec2f) -> vec4f {
  if (v.how.y == 3.0) {
    let edge = v.size.x * 0.5;
    let far = length(spot - v.size * 0.5);
    var within = clamp(edge - far + 0.5, 0.0, 1.0);
    if (v.part.x > 0.0) { within *= clamp(far - edge + v.part.x + 0.5, 0.0, 1.0); }
    return v.color * within;
  }
  if (v.how.y == 5.0) {
    var at = spot - v.size * 0.5;
    at.y = abs(at.y);
    let past = length(at - v.part.yz * clamp(dot(at, v.part.yz), 0.0, v.part.w)) * sign(at.y * v.part.y - at.x * v.part.z);
    let off = max(length(at) - v.part.w, past);
    return v.color * clamp(select(-off, v.part.x * 0.5 - abs(off), v.part.x > 0.0) + 0.5, 0.0, 1.0);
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
  if (v.how.y > 5.5) {
    let spot = v.at - u.uShift.x * v.across - u.uShift.y * v.down;
    color = marked(spot);
  }
  else if (all(u.uShift == vec2f(0.0))) { color = seen(v.at); }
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
  textures: { uScene: "exact", uDodge: "smooth", uLift: "smooth", uLight: "smooth", uRays: "smooth", uKept: "exact" },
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
  let kept = textureLoad(uKept, vec2i(here), 0);
  return vec4f(mix(kept.rgb, c, kept.a), 1.0);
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
