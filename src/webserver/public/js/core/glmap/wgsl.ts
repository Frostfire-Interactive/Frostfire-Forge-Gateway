// The map's shaders for WebGPU (glgpu/card.ts): those of shaders.ts, function by function, with its constants. What each does and
// why is told there. A change to one is made in both; the map render test compares what they draw.
import { constantsOf, type GpuShader, type UniformType } from "../glgpu/shader.js";
import { MAX_BLUR_TAPS, MAX_OCCLUDERS, MAX_SLICES_PER_DRAW, MAX_STACK_TILES, SNOW_GLSL, WAVE_GLSL } from "./shaders.js";

const WAVE_WGSL = `
fn waveShade(c: vec4f) -> i32 {
  if (c.a < 0.5) { return -1; }
  let l = dot(c.rgb / c.a, vec3f(0.299, 0.587, 0.114));
  if (l >= WAVE_LIT) { return 2; }
  return select(0, 1, l >= WAVE_MID);
}

fn waveHash(c: vec2i) -> u32 {
  var h = (u32(c.x) * 0x8DA6B343u) ^ (u32(c.y) * 0xD8163841u);
  h ^= h >> 13u;
  h *= 0x5BD1E995u;
  h ^= h >> 15u;
  return h;
}

struct Seed { at: vec2f, id: vec2i }
fn waveSeed(p: vec2f, size: f32) -> Seed {
  let g = p / size;
  let base = vec2i(floor(g));
  var best = 1e9;
  var seed = Seed(g, base);
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let c = base + vec2i(i, j);
      let h = waveHash(c);
      let s = vec2f(c) + 0.15 + 0.7 * vec2f(f32(h & 0xFFFFu), f32(h >> 16u)) / 65535.0;
      let d = g - s;
      let dd = dot(d, d);
      if (dd < best) {
        best = dd;
        seed = Seed(s, c);
      }
    }
  }
  return Seed(seed.at * size, seed.id);
}

fn waveBlob(w: vec2f) -> vec2f {
  let blob = waveSeed(floor(w) + 0.5, WAVE_BLOB);
  let clump = waveSeed(blob.at, WAVE_CLUMP).id;
  let phase = f32((waveHash(clump) >> 3u) & 1023u) / 1023.0 * 1.6 + f32(clump.x) * WAVE_CLUMP * 0.004 + f32(clump.y) * WAVE_CLUMP * 0.002;
  let at = f32((waveHash(blob.id * vec2i(7, 11) + vec2i(13, 5)) >> 7u) & 1023u) / 1023.0;
  return vec2f(phase, 0.5 + WAVE_SPREAD * (at - 0.5));
}

fn waveSwing(t: f32) -> f32 { return sin(t) * 0.8 + sin(t * 2.3) * 0.2; }

fn waveAmp(wave: u32) -> f32 { return max(WAVE_FULL_PX * f32(wave & 0x7Fu) / 100.0 * u.uWind, min(1.0, u.uWind * 4.0)); }

fn clumpShift(w: vec2f, wave: u32) -> f32 {
  let b = waveBlob(w);
  return floor(waveAmp(wave) * waveSwing(u.uTime + b.x) + b.y);
}

fn tileAt(entry: u32) -> vec3i {
  let cellPlus = entry & WAVE_CELL_MASK;
  if (cellPlus == 0u) { return vec3i(0, 0, -1); }
  let cell = i32(cellPlus) - 1;
  let perPage = u.uAtlasCols * u.uAtlasRows;
  let page = cell / perPage;
  let within = cell - page * perPage;
  let cellXY = vec2i(within % u.uAtlasCols, within / u.uAtlasCols);
  return vec3i(cellXY * vec2i(u.uTile), page);
}
fn tileTexelAt(raw: u32, at: vec3i, tf: vec2f) -> vec4f {
  var f = fract(tf);
  if ((raw & 0x80000000u) != 0u) { f.x = 1.0 - f.x; }
  if ((raw & 0x40000000u) != 0u) { f.y = 1.0 - f.y; }
  if ((raw & 0x20000000u) != 0u) { f = f.yx; }
  let inTile = clamp(vec2i(floor(f * u.uTile)), vec2i(0), vec2i(u.uTile) - 1);
  return textureLoad(uAtlas, at.xy + inTile, at.z, 0);
}
fn tileTexel(raw: u32, entry: u32, tf: vec2f) -> vec4f {
  let at = tileAt(entry);
  if (at.z < 0) { return vec4f(0.0); }
  return tileTexelAt(raw, at, tf);
}

fn gidOf(raw: u32) -> i32 { return i32(raw & 0x0FFFFFFFu); }
fn remapped(gid: i32) -> u32 { return textureLoad(uRemap, vec2i(gid % u.uRemapWidth, gid / u.uRemapWidth), 0).r; }
fn inChunk(t: vec2i) -> bool { return t.x >= 0 && t.y >= 0 && t.x < u.uChunkTiles.x && t.y < u.uChunkTiles.y; }
struct Tile { raw: u32, entry: u32 }
fn tileOf(t: vec2i, slice: i32) -> Tile {
  let raw = textureLoad(uChunk, t, slice, 0).r;
  let gid = gidOf(raw);
  if (raw == 0u || gid >= u.uRemapSize) { return Tile(raw, 0u); }
  return Tile(raw, remapped(gid));
}

fn waveTexel(t: vec2i, raw: u32, entry: u32, p: vec2f, own: vec2f, slice: i32) -> vec4f {
  let qtf = p / u.uTile;
  let qt = vec2i(floor(qtf));
  if (all(qt == t)) { return tileTexel(raw, entry, qtf); }
  if (inChunk(qt)) {
    let q = tileOf(qt, slice);
    if ((q.entry >> 24u) != 0u) { return tileTexel(q.raw, q.entry, qtf); }
  }
  return tileTexel(raw, entry, own / u.uTile);
}

struct Waved { there: bool, c: vec4f, wave: u32 }
fn waveAt(t: vec2i, raw: u32, entry: u32, p: vec2f, slice: i32) -> Waved {
  let qtf = p / u.uTile;
  let qt = vec2i(floor(qtf));
  if (all(qt == t)) { return Waved(true, tileTexel(raw, entry, qtf), entry >> 24u); }
  if (!inChunk(qt)) { return Waved(false, vec4f(0.0), 0u); }
  let q = tileOf(qt, slice);
  let wave = q.entry >> 24u;
  if (wave == 0u) { return Waved(false, vec4f(0.0), 0u); }
  return Waved(true, tileTexel(q.raw, q.entry, qtf), wave);
}

fn waveColor(t: vec2i, raw: u32, entry: u32, local: vec2f, world: vec2f, yInTile: f32, slice: i32) -> vec4f {
  let wave = entry >> 24u;
  if ((wave & 0x80u) != 0u) {
    let d = floor(waveAmp(wave) * waveSwing(u.uTime) * (1.0 - yInTile) + 0.5);
    return waveTexel(t, raw, entry, local - vec2f(d, 0.0), local, slice);
  }
  let own = tileTexel(raw, entry, local / u.uTile);
  let ownShade = waveShade(own);
  if (ownShade < 0) { return own; }
  let tries = 2 * i32(waveAmp(wave) + 0.5 + WAVE_SPREAD * 0.5) + 1;
  for (var i = 0; i < 9; i++) {
    if (i >= tries) { break; }
    let k = f32((i + 1) / 2) * select(-1.0, 1.0, (i & 1) == 1);
    let q = waveAt(t, raw, entry, local - vec2f(k, 0.0), slice);
    if (!q.there) { continue; }
    if ((q.wave & 0x80u) != 0u || waveShade(q.c) < 1) { continue; }
    if (clumpShift(world - vec2f(k, 0.0), q.wave) == k) { return q.c; }
  }
  if (ownShade == 0) { return own; }
  let q = waveAt(t, raw, entry, local - vec2f(clumpShift(world, wave), 0.0), slice);
  if (q.there && q.c.a >= 0.5) { return q.c; }
  return own;
}
`;

const SNOW_WGSL = `
fn snowEven(x: f32) -> f32 {
  if (x < SNOW_B) { return x * x / (2.0 * SNOW_A * SNOW_B); }
  if (x < SNOW_A) { return (x - SNOW_B * 0.5) / SNOW_A; }
  let r = 1.0 - x;
  return 1.0 - r * r / (2.0 * SNOW_A * SNOW_B);
}

fn snowCellBit(d: vec2i) -> u32 {
  let k = (d.y + 1) * 3 + d.x + 1;
  return 1u << u32(select(k - 1, k, k < 4));
}
fn snowSize() -> vec2i { return vec2i(textureDimensions(uSnowCell)); }
fn snowCellOf(p: vec2f, size: vec2i) -> vec2i { return vec2i(floor((p - u.uSnowRect.xy) / u.uSnowRect.zw * vec2f(size))); }
fn snowCellData(cell: vec2i, size: vec2i) -> vec4u {
  if (cell.x < 0 || cell.y < 0 || cell.x >= size.x || cell.y >= size.y) { return vec4u(0u); }
  return textureLoad(uSnowCell, cell, 0);
}
fn snowNoise(at: vec2f) -> f32 { return textureSampleLevel(uSnowNoise, uSnowNoiseS, at, 0.0).r; }

fn snowRoomAt(world: vec2f, here: vec4u) -> f32 {
  let uv = (world - u.uSnowRect.xy) / u.uSnowRect.zw;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) { return 0.0; }
  if (here.r == 0u && (here.g & SNOW_CELL_STOPS_ANY) == 0u) { return 1.0; }
  let wander = snowNoise(world / SNOW_WANDER_PX + 0.11);
  let size = snowSize();
  let tile = u.uSnowRect.zw / vec2f(size);
  let c = uv * vec2f(size);
  let cell = vec2i(floor(c));
  var d = 1e9;
  for (var dy = -1; dy <= 1; dy++) {
    for (var dx = -1; dx <= 1; dx++) {
      var lo = vec2f(cell + vec2i(dx, dy));
      var hi = lo + 1.0;
      if (dx == 0 && dy == 0) {
        if ((here.g & SNOW_CELL_SELF) == 0u) { continue; }
      } else if (dx != 0 && dy != 0) {
        if ((here.g & (16u << u32(select(0, 2, dy > 0) + select(0, 1, dx > 0)))) == 0u) { continue; }
      } else {
        var side = 6u;
        if (dx < 0) { side = 0u; } else if (dx > 0) { side = 2u; } else if (dy < 0) { side = 4u; }
        let how = (here.r >> side) & 3u;
        if (how == 0u) { continue; }
        if (how != 1u) {
          if (dx != 0) { if (how == 2u) { hi.y -= 0.5; } else { lo.y += 0.5; } }
          else { if (how == 2u) { hi.x -= 0.5; } else { lo.x += 0.5; } }
        }
      }
      let gap = max(max(lo - c, c - hi), vec2f(0.0)) * tile;
      d = min(d, length(gap));
    }
  }
  let t = min(tile.x, tile.y);
  return smoothstep(0.0, SNOW_FADE * t, d - wander * SNOW_WANDER * t);
}

fn snowOnTile(gid: i32, world: vec2f) -> bool {
  if (u.uSnowMasked == 0 || gid <= 0) { return false; }
  let size = snowSize();
  return (snowCellData(snowCellOf(world, size), size).g & SNOW_CELL_SNOW) != 0u;
}

fn snowGroundOf(cell: vec2i, size: vec2i) -> vec4u {
  if (u.uSnowLooks == 0 || (snowCellData(cell, size).g & SNOW_CELL_SNOW) == 0u) { return vec4u(0u); }
  let gid = gidOf(textureLoad(uSnowTop, cell, 0).r);
  let at = vec2i(gid % 4096, gid / 4096);
  let rows = vec2i(textureDimensions(uSnowGround));
  if (gid <= 0 || at.x >= rows.x || at.y >= rows.y) { return vec4u(0u); }
  return textureLoad(uSnowGround, at, 0);
}
fn snowKey(rgb: vec3f) -> i32 {
  let q = vec3i(clamp(rgb, vec3f(0.0), vec3f(1.0)) * 255.0 + 0.5) >> vec3u(2u);
  return (q.r << 12u) | (q.g << 6u) | q.b;
}
fn snowGroundColour(rgb: vec3f, ground: vec4u) -> bool { return any(ground == vec4u(u32(snowKey(rgb)) + 1u)); }
fn snowOnGroundArt(rgb: vec3f, world: vec2f) -> bool {
  if (u.uSnowMasked == 0) { return false; }
  let size = snowSize();
  return snowGroundColour(rgb, snowGroundOf(snowCellOf(world, size), size));
}

// The art over up to four cells: where each lies, and the colours of the ground under it.
struct Arts { raws: array<u32, 4>, at: array<vec3i, 4>, ground: array<vec4u, 4> }
fn snowArtAt(q: vec2f, tile: vec2f, lo: vec2i, arts: ptr<function, Arts>) -> f32 {
  let c = (q - u.uSnowRect.xy) / tile;
  let o = vec2i(floor(c)) - lo;
  let k2 = clamp(o, vec2i(0), vec2i(1));
  let k = k2.x + 2 * k2.y;
  let raw = (*arts).raws[k];
  let t = tileTexelAt(raw, (*arts).at[k], c);
  return select(0.0, t.a, all(o == k2) && raw != 0u && !snowGroundColour(t.rgb, (*arts).ground[k]));
}
fn snowUnderArt(p: vec2f, cell: vec2i, here: vec4u) -> vec2f {
  if (here.a == 0u && (here.g & SNOW_CELL_ART) == 0u) { return vec2f(0.0); }
  let size = vec2i(textureDimensions(uSnowTop));
  let tile = u.uSnowRect.zw / vec2f(size);
  let lo = vec2i(floor((p - SNOW_SHADOW_PX - u.uSnowRect.xy) / tile));
  let hi = vec2i(floor((p + SNOW_SHADOW_PX - u.uSnowRect.xy) / tile));
  var arts: Arts;
  var found = false;
  for (var k = 0; k < 4; k++) {
    let n = lo + vec2i(k & 1, k >> 1u);
    if (n.x > hi.x || n.y > hi.y) { continue; }
    let d = n - cell;
    var art = false;
    if (all(d == vec2i(0))) { art = (here.g & SNOW_CELL_ART) != 0u; } else { art = (here.a & snowCellBit(d)) != 0u; }
    if (!art) { continue; }
    found = true;
    let raw = textureLoad(uSnowTop, n, 0).g;
    let gid = gidOf(raw);
    if (gid >= u.uRemapSize) { continue; }
    let at = tileAt(remapped(gid));
    if (at.z < 0) { continue; }
    arts.raws[k] = raw;
    arts.at[k] = at;
    arts.ground[k] = snowGroundOf(n, size);
  }
  if (!found) { return vec2f(0.0); }
  let own = snowArtAt(p, tile, lo, &arts);
  if (own >= 0.99) { return vec2f(1.0); }
  var nearby = 0.0;
  for (var k = 0; k < 8; k++) {
    let t = f32(k) * 0.7853982;
    nearby += snowArtAt(p + vec2f(cos(t), sin(t)) * SNOW_SHADOW_PX, tile, lo, &arts);
  }
  return vec2f(own, nearby / 8.0);
}

fn snowLook(c: vec3f) -> f32 {
  let k = snowKey(c);
  return textureLoad(uSnowLook, vec2i(k % 4096, k / 4096), 0).r;
}

fn snowBareShare(cell: vec2i, size: vec2i) -> f32 { return f32(snowCellData(cell, size).b) / 255.0; }
fn snowColoursDecide(world: vec2f) -> f32 {
  let uv = (world - u.uSnowRect.xy) / u.uSnowRect.zw;
  let near = smoothstep(0.2, 0.4, textureSampleLevel(uSnowMask, uSnowMaskS, uv, 1.0).r);
  if (near <= 0.0) { return 0.0; }
  let size = snowSize();
  let c = uv * vec2f(size) - 0.5;
  let b = vec2i(floor(c));
  let f = c - vec2f(b);
  let share = mix(mix(snowBareShare(b, size), snowBareShare(b + vec2i(1, 0), size), f.x),
                  mix(snowBareShare(b + vec2i(0, 1), size), snowBareShare(b + vec2i(1, 1), size), f.x), f.y);
  return near * smoothstep(0.05, 0.2, share);
}

fn snowOver(rgb: vec3f, px: vec2f, onArt: bool) -> vec3f {
  let size = snowSize();
  let cell = snowCellOf(px, size);
  var here = vec4u(0u);
  var room = 1.0;
  if (u.uSnowMasked == 1) {
    here = snowCellData(cell, size);
    room = snowRoomAt(px, here);
  }
  if (u.uSnowLooks == 1 && (room < 1.0 || (here.g & SNOW_CELL_BARE_SIDE) != 0u)) {
    let decide = snowColoursDecide(px);
    if (decide > 0.0) {
      let look = snowLook(rgb);
      room = mix(room, mix(room, 1.0, abs(2.0 * look - 1.0) * room) * smoothstep(0.35, 0.65, look), decide);
    }
  }
  if (room <= 0.0) { return rgb; }
  let drift = snowNoise(px / SNOW_DRIFT_PX);
  let clump = snowNoise(px / SNOW_CLUMP_PX + 0.37);
  let grain = snowNoise(px / SNOW_GRAIN_PX + 0.71);
  let lum = dot(rgb, vec3f(0.299, 0.587, 0.114));
  let n = mix(snowEven(SNOW_A * drift + SNOW_B * clump), grain, SNOW_FLECKS) + (lum - 0.3) * SNOW_DETAIL;
  let edge = u.uSnow * (1.0 + 2.0 * SNOW_PAD) - SNOW_PAD;
  var a = (1.0 - smoothstep(edge - SNOW_SOFT * 0.5, edge + SNOW_SOFT * 0.5, n)) * smoothstep(0.0, 1.0, room);
  if (a <= 0.0) { return rgb; }
  var art = vec2f(0.0);
  if (u.uSnowMasked == 1 && !onArt) { art = snowUnderArt(px, cell, here); }
  a *= 1.0 - art.x;
  if (a <= 0.0) { return rgb; }
  let depth = max(smoothstep(0.0, 0.22, edge - n), smoothstep(0.85, 1.0, u.uSnow)) * room;
  var snow = mix(SNOW_SHADE, SNOW_LIT, 0.45 + 0.55 * smoothstep(0.2, 0.8, clump));
  snow *= 1.0 + (lum - 0.3) * mix(0.3, 0.12, depth) + (grain - 0.5) * 0.06;
  snow = mix(SNOW_SHADE * 0.9, snow, 0.35 + 0.65 * depth);
  snow = mix(snow, SNOW_SHADE * 0.82, smoothstep(0.0, 0.5, art.y) * 0.45);
  return mix(rgb, clamp(snow, vec3f(0.0), vec3f(1.0)), a * (0.8 + 0.2 * depth));
}
`;

const TILE_UNIFORMS: Record<string, UniformType> = {
  uOrigin: "vec2f", uSize: "vec2f", uScale: "vec2f", uTranslate: "vec2f", uViewport: "vec2f", uTile: "vec2f", uChunkTiles: "vec2i", uClip: "vec4f", uSnowRect: "vec4f",
  uFlipY: "f32", uAlpha: "f32", uTime: "f32", uWind: "f32", uSnow: "f32",
  uRemapWidth: "i32", uRemapSize: "i32", uAtlasCols: "i32", uAtlasRows: "i32", uSilhouette: "i32", uYSort: "i32", uHasBelow: "i32", uBelowSlice: "i32", uWaves: "i32", uSnowMasked: "i32", uSnowLooks: "i32", uCount: "i32", uOccluderCount: "i32",
  uSlices: ["i32", MAX_SLICES_PER_DRAW], uOccluders: ["vec4f", MAX_OCCLUDERS], uOccluderFeet: ["f32", MAX_OCCLUDERS],
};

const TILE_WGSL = `
${constantsOf(WAVE_GLSL)}
${constantsOf(SNOW_GLSL)}
const SAMPLE_NUDGE = vec2f(0.02);
struct Corner { @builtin(position) position: vec4f, @location(0) local: vec2f, @location(1) world: vec2f, @location(2) @interpolate(flat) slice: i32 }
@vertex fn vertex(@location(0) aCorner: vec2f, @builtin(instance_index) instance: u32) -> Corner {
  let corner = aCorner * u.uSize;
  let local = corner + SAMPLE_NUDGE;
  let clip = ((u.uOrigin + corner) * u.uScale + u.uTranslate) / u.uViewport * 2.0 - 1.0;
  return Corner(placed(vec2f(clip.x, clip.y * u.uFlipY)), local, u.uOrigin + local, u.uSlices[instance / 4u][instance % 4u]);
}

var<private> vLocal: vec2f;
var<private> vWorld: vec2f;
${WAVE_WGSL}
${SNOW_WGSL}
fn objectBase(t: vec2i, slice: i32) -> f32 {
  var by = t.y;
  for (var i = 0; i < ${MAX_STACK_TILES}; i++) {
    let ny = by + 1;
    var v = 0u;
    if (ny < u.uChunkTiles.y) { v = textureLoad(uChunk, vec2i(t.x, ny), slice, 0).r; }
    else if (u.uHasBelow == 1 && ny - u.uChunkTiles.y < u.uChunkTiles.y) { v = textureLoad(uChunkBelow, vec2i(t.x, ny - u.uChunkTiles.y), u.uBelowSlice, 0).r; }
    if (v == 0u) { break; }
    by = ny;
  }
  return vWorld.y - vLocal.y + f32(by + 1) * u.uTile.y;
}

fn characterBehind(baseY: f32) -> bool {
  for (var i = 0; i < min(u.uOccluderCount, ${MAX_OCCLUDERS}); i++) {
    let o = u.uOccluders[i];
    if (vWorld.x >= o.x && vWorld.x < o.z && vWorld.y >= o.y && vWorld.y < o.w && u.uOccluderFeet[i / 4][i % 4] < baseY) { return true; }
  }
  return false;
}

fn onMap() -> bool { return vWorld.x >= u.uClip.x && vWorld.y >= u.uClip.y && vWorld.x < u.uClip.z && vWorld.y < u.uClip.w; }

fn layerColor(local: vec2f, at: vec2f, slice: i32) -> vec4f {
  let tf = local / u.uTile;
  let t = vec2i(floor(tf));
  let raw = textureLoad(uChunk, t, slice, 0).r;
  if (raw == 0u) { return vec4f(0.0); }
  if (u.uYSort != 0 && (u.uYSort == 2) != characterBehind(objectBase(t, slice))) { return vec4f(0.0); }
  let gid = gidOf(raw);
  if (gid >= u.uRemapSize) { return vec4f(0.0); }
  let entry = remapped(gid);
  var c: vec4f;
  if (u.uWaves == 1 && (entry >> 24u) != 0u) { c = waveColor(t, raw, entry, local, at, fract(tf.y), slice); } else { c = tileTexel(raw, entry, tf); }
  if (u.uSnow > 0.0 && u.uSilhouette == 0 && c.a > 0.99) {
    if ((entry & SNOW_OK) != 0u) {
      if (snowOnTile(gid, at)) { c = vec4f(snowOver(c.rgb, at, false), c.a); }
    } else if (snowOnGroundArt(c.rgb, at)) { c = vec4f(snowOver(c.rgb, at, true), c.a); }
  }
  return c;
}
fn shown(c: vec4f) -> vec4f { return select(c * u.uAlpha, vec4f(0.0, 0.0, 0.0, c.a), u.uSilhouette == 1); }
`;

const BEGIN = `@fragment fn fragment(corner: Corner) -> @location(0) vec4f {
  vLocal = corner.local;
  vWorld = corner.world;
  if (!onMap()) { discard; }
  let local = clamp(vLocal, vec2f(0.0), vec2f(u.uChunkTiles) * u.uTile - vec2f(0.001));
  let at = vWorld - vLocal + local;`;

const tile = (name: string, fragment: string): GpuShader => ({
  name,
  uniforms: TILE_UNIFORMS,
  textures: { uChunk: "numberPages", uRemap: "numbers", uAtlas: "pages", uChunkBelow: "numberPages", uSnowMask: "smooth", uSnowNoise: "smooth", uSnowTop: "numbers", uSnowLook: "exact", uSnowCell: "numbers", uSnowGround: "numbers" },
  code: `${TILE_WGSL}\n${BEGIN}\n${fragment}\n}`,
});

export const TILE_GPU = tile("tile", `  let c = layerColor(local, at, corner.slice);
  if (c.a <= 0.0) { discard; }
  return shown(c);`);

export const TILE_STACK_GPU = tile("tile stack", `  var all_ = vec4f(0.0);
  for (var i = 0; i < min(u.uCount, ${MAX_SLICES_PER_DRAW}); i++) {
    all_ += layerColor(local, at, u.uSlices[i / 4][i % 4]) * (1.0 - all_.a);
    if (all_.a >= 0.998) { break; }
  }
  if (all_.a <= 0.0) { discard; }
  return shown(all_);`);

/** The corners of what covers all that is drawn on. */
export const FULLSCREEN_WGSL = "@vertex fn vertex(@location(0) corner: vec2f) -> @builtin(position) vec4f { return placed(corner * 2.0 - 1.0); }";

export const SHIFT_GPU: GpuShader = {
  name: "shift", uniforms: { uShift: "vec2f" }, textures: { uSrc: "exact" },
  code: `${FULLSCREEN_WGSL}
@fragment fn fragment(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let size = vec2i(textureDimensions(uSrc));
  let p = vec2i(pixel(position, f32(size.y)));
  let q = clamp(p - vec2i(sign(u.uShift)), vec2i(0), size - 1);
  let part = abs(u.uShift);
  let near = mix(textureLoad(uSrc, p, 0), textureLoad(uSrc, vec2i(q.x, p.y), 0), part.x);
  let far = mix(textureLoad(uSrc, vec2i(p.x, q.y), 0), textureLoad(uSrc, q, 0), part.x);
  return mix(near, far, part.y);
}`,
};

export const TRIM_GPU: GpuShader = {
  name: "trim", uniforms: { uSize: "vec2i", uTrim: "i32" }, textures: { uSrc: "exact" },
  code: `${FULLSCREEN_WGSL}
@fragment fn fragment(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let p = vec2i(position.xy);
  let q = p + vec2i(0, u.uTrim);
  if (q.y >= u.uSize.y) { return vec4f(0.0); }
  return vec4f(0.0, 0.0, 0.0, textureLoad(uSrc, p, 0).a * textureLoad(uSrc, q, 0).a);
}`,
};

export const BLUR_GPU: GpuShader = {
  name: "blur", uniforms: { uDir: "vec2i", uSize: "vec2i", uTaps: "i32", uWeights: ["f32", MAX_BLUR_TAPS + 1] }, textures: { uSrc: "exact" },
  code: `${FULLSCREEN_WGSL}
fn weight(i: i32) -> f32 { return u.uWeights[i / 4][i % 4]; }
@fragment fn fragment(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let p = vec2i(position.xy);
  var sum = textureLoad(uSrc, p, 0).a * weight(0);
  for (var i = 1; i <= min(u.uTaps, ${MAX_BLUR_TAPS}); i++) {
    let a = p + u.uDir * i;
    let b = p - u.uDir * i;
    if (a.x < u.uSize.x && a.y < u.uSize.y) { sum += textureLoad(uSrc, a, 0).a * weight(i); }
    if (b.x >= 0 && b.y >= 0) { sum += textureLoad(uSrc, b, 0).a * weight(i); }
  }
  return vec4f(0.0, 0.0, 0.0, sum);
}`,
};

export const SHADOW_COMPOSITE_GPU: GpuShader = {
  name: "shadows", uniforms: { uClip: "vec4f", uOrigin: "vec2f", uSize: "vec2f", uScale: "vec2f", uTranslate: "vec2f", uViewport: "vec2f", uUvScale: "vec2f", uAlpha: "f32" }, textures: { uShadow: "smooth" },
  code: `struct Corner { @builtin(position) position: vec4f, @location(0) uv: vec2f, @location(1) world: vec2f }
@vertex fn vertex(@location(0) corner: vec2f) -> Corner {
  let world = u.uOrigin + corner * u.uSize;
  let clip = (world * u.uScale + u.uTranslate) / u.uViewport * 2.0 - 1.0;
  return Corner(placed(vec2f(clip.x, -clip.y)), corner * u.uUvScale, world);
}
@fragment fn fragment(corner: Corner) -> @location(0) vec4f {
  let at = corner.world;
  if (at.x < u.uClip.x || at.y < u.uClip.y || at.x >= u.uClip.z || at.y >= u.uClip.w) { discard; }
  return vec4f(0.0, 0.0, 0.0, textureSampleLevel(uShadow, uShadowS, corner.uv, 0.0).a * u.uAlpha);
}`,
};
