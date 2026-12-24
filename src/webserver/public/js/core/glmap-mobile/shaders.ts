// GLSL for the mobile map renderer (see glmap-mobile/index.ts).
import { SNOW_GLSL } from "../glmap/shaders.js";

export const MAX_SLICES_PER_DRAW = 32;
export const MAX_BLUR_TAPS = 8;
export const MAX_OCCLUDERS = 64;
export const MAX_STACK_TILES = 16;

// Waving tiles (tilewaves.ts); the same as glmap/shaders.ts WAVE_GLSL.
const WAVE_GLSL = `
uniform int uWaves;   // 1 when any tile of the map waves
uniform float uTime;  // wave phase: it runs faster in a stronger wind (index.ts)
uniform float uWind;  // 0 in still air, 1 in a storm (25 mph), up to 1.3 in its gusts (tilewaves.ts)

const uint WAVE_CELL_MASK = 0x7FFFFFu;  // (bit 23: SNOW_OK, SNOW_GLSL)

// Shade bands of the foliage, by luma (MV_Trees: outline and shadow up to 0.23,
// mid leaves 0.27-0.29, lit leaves 0.32-0.48). Shadow never moves; it is what the
// leaves move over, so a leaf that moves off never leaves a hole.
const float WAVE_MID = 0.245;
const float WAVE_LIT = 0.30;
// Leaf blobs and the clumps they make up are about this many px across.
const float WAVE_BLOB = 4.5;
const float WAVE_CLUMP = 9.0;
// How much of a clump's 1 px step lies between its first blob and its last taking it.
const float WAVE_SPREAD = 0.9;

// -1 for a see-through px, else 0 shadow, 1 mid leaf, 2 lit leaf.
int waveShade(vec4 c) {
  if (c.a < 0.5) return -1;
  float l = dot(c.rgb / c.a, vec3(0.299, 0.587, 0.114));
  return l >= WAVE_LIT ? 2 : l >= WAVE_MID ? 1 : 0;
}

uint waveHash(ivec2 c) {
  uint h = (uint(c.x) * 0x8DA6B343u) ^ (uint(c.y) * 0xD8163841u);
  h ^= h >> 13;
  h *= 0x5BD1E995u;
  h ^= h >> 15;
  return h;
}

// The seed nearest point p (px) on a jittered grid of cells size px across, in px,
// and its cell. Cells of such a grid have no straight edges.
vec2 waveSeed(vec2 p, float size, out ivec2 id) {
  vec2 g = p / size;
  ivec2 base = ivec2(floor(g));
  float best = 1e9;
  vec2 seed = g;
  id = base;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      ivec2 c = base + ivec2(i, j);
      uint h = waveHash(c);
      vec2 s = vec2(c) + 0.15 + 0.7 * vec2(float(h & 0xFFFFu), float(h >> 16)) / 65535.0;
      vec2 d = g - s;
      float dd = dot(d, d);
      if (dd < best) {
        best = dd;
        id = c;
        seed = s;
      }
    }
  }
  return seed * size;
}

// The leaf blob holding world px w: when its clump swings (x), and where in each
// 1 px step of the clump the blob takes it (y, 0.05 to 0.95). The foliage is cut
// into small blobs, and blobs into clumps; each clump swings on its own timing,
// within a short spread so every clump of a tree still goes the same way, and a
// slow drift across the world rolls the wind from tree to tree.
vec2 waveBlob(vec2 w) {
  ivec2 blob;
  ivec2 clump;
  vec2 seed = waveSeed(floor(w) + 0.5, WAVE_BLOB, blob);
  waveSeed(seed, WAVE_CLUMP, clump);
  float phase = float((waveHash(clump) >> 3) & 1023u) / 1023.0 * 1.6 + float(clump.x) * WAVE_CLUMP * 0.004 + float(clump.y) * WAVE_CLUMP * 0.002;
  float at = float((waveHash(blob * ivec2(7, 11) + ivec2(13, 5)) >> 7) & 1023u) / 1023.0;
  return vec2(phase, 0.5 + WAVE_SPREAD * (at - 0.5));
}

// -1 to 1. The quicker second swing keeps it from ticking like a metronome.
float waveSwing(float t) {
  return sin(t) * 0.8 + sin(t * 2.3) * 0.2;
}

// How far a tile swings, in px: its strength times the wind, so it is still in still
// air and moves more the harder the wind blows; at strength 100 about 2.5 px in a
// storm, over 3 px in its gusts. Any wind at all (a quarter of a storm's, about
// 2 mph) swings it at least 1 px, so every leaf blob takes its step at the ends of
// each swing: below 1 px only some blobs would, and a small bush with few blobs
// might have none that do, standing still while big trees stir.
const float WAVE_FULL_PX = 2.5;
float waveAmp(uint wave) {
  return max(WAVE_FULL_PX * float(wave & 0x7Fu) / 100.0 * uWind, min(1.0, uWind * 4.0));
}

// Whole px the leaf at world px w is shifted by just now. A clump does not take
// its 1 px step all at once: its blobs take it one by one, in no order, so between
// two steps it is partly over. Every frame a few leaf-shaped blobs move somewhere
// in the canopy (never a row, never a whole clump), and it flows like sub-px
// motion while each px still only ever moves whole.
float clumpShift(vec2 w, uint wave) {
  vec2 b = waveBlob(w);
  return floor(waveAmp(wave) * waveSwing(uTime + b.x) + b.y);
}

// Where the tile of remap entry \`entry\` lies in the atlas: its first texel and its page (-1: none). Worked out once
// for a tile read many times (SNOW_GLSL snowUnderArt), as its integer divisions are slow on some graphics cards.
ivec3 tileAt(uint entry) {
  uint cellPlus = entry & WAVE_CELL_MASK;
  if (cellPlus == 0u) return ivec3(0, 0, -1);
  int cell = int(cellPlus) - 1;
  int perPage = uAtlasCols * uAtlasRows;
  int page = cell / perPage;
  int within = cell - page * perPage;
  ivec2 cellXY = ivec2(within % uAtlasCols, within / uAtlasCols);
  return ivec3(cellXY * ivec2(uTile), page);
}
// The px of tile raw (flips kept) at tile coords tf, the tile lying in the atlas at \`at\` (tileAt, a tile there). No
// branch round its read, so several can be read at once (SNOW_GLSL snowUnderArt).
vec4 tileTexelAt(uint raw, ivec3 at, vec2 tf) {
  // Tiled applies the diagonal flip first, then H/V. Sampling inverts that:
  // undo H and V on the destination coords, then undo the diagonal (swap).
  vec2 f = fract(tf);
  if ((raw & 0x80000000u) != 0u) f.x = 1.0 - f.x;
  if ((raw & 0x40000000u) != 0u) f.y = 1.0 - f.y;
  if ((raw & 0x20000000u) != 0u) f = f.yx;
  ivec2 tileSize = ivec2(uTile);
  ivec2 inTile = clamp(ivec2(floor(f * uTile)), ivec2(0), tileSize - 1);
  return texelFetch(uAtlas, ivec3(at.xy + inTile, at.z), 0);
}
// A tile's colour (premultiplied) at tile coords tf: its atlas cell, flips undone.
vec4 tileTexel(uint raw, uint entry, vec2 tf) {
  ivec3 at = tileAt(entry);
  if (at.z < 0) return vec4(0.0);
  return tileTexelAt(raw, at, tf);
}

// What the waving px at chunk-local point own shows when shifted to p: the px at p,
// in its own tile or in the next tile on this layer if that one waves too. Anywhere
// else (open air, a still tile, past the chunk's edge) its own px, so no gap opens.
vec4 waveTexel(ivec2 t, uint raw, uint entry, vec2 p, vec2 own, int slice) {
  vec2 qtf = p / uTile;
  ivec2 qt = ivec2(floor(qtf));
  if (qt == t) return tileTexel(raw, entry, qtf);
  if (qt.x >= 0 && qt.y >= 0 && qt.x < uChunkTiles.x && qt.y < uChunkTiles.y) {
    uint qraw = texelFetch(uChunk, ivec3(qt, slice), 0).r;
    int qgid = int(qraw & 0x0FFFFFFFu);
    uint qentry = qraw != 0u && qgid < uRemapSize ? texelFetch(uRemap, ivec2(qgid % uRemapWidth, qgid / uRemapWidth), 0).r : 0u;
    if ((qentry >> 24) != 0u) return tileTexel(qraw, qentry, qtf);
  }
  return tileTexel(raw, entry, own / uTile);
}

// The px at chunk-local point p on this layer, if it may move here: in this tile,
// or in the next one if that tile waves too (wave: its wave bits). Elsewhere (open
// air, a still tile, past the chunk's edge) there is none.
bool waveAt(ivec2 t, uint raw, uint entry, vec2 p, int slice, out vec4 c, out uint wave) {
  vec2 qtf = p / uTile;
  ivec2 qt = ivec2(floor(qtf));
  c = vec4(0.0);
  wave = 0u;
  if (qt == t) {
    c = tileTexel(raw, entry, qtf);
    wave = entry >> 24;
    return true;
  }
  if (qt.x < 0 || qt.y < 0 || qt.x >= uChunkTiles.x || qt.y >= uChunkTiles.y) return false;
  uint qraw = texelFetch(uChunk, ivec3(qt, slice), 0).r;
  int qgid = int(qraw & 0x0FFFFFFFu);
  uint qentry = qraw != 0u && qgid < uRemapSize ? texelFetch(uRemap, ivec2(qgid % uRemapWidth, qgid / uRemapWidth), 0).r : 0u;
  wave = qentry >> 24;
  if (wave == 0u) return false;
  c = tileTexel(qraw, qentry, qtf);
  return true;
}

// A waving px's colour. Pixel art only ever moves by whole px, so nothing blurs.
// Sway (trees, bushes): the outline and shadow hold still and the leaf clumps move
// over them (clumpShift). The tile's outline is kept exactly: a see-through px
// stays see-through and a solid one stays solid, so no gap can open, whatever is
// drawn under or beside it. Where a clump moved off, the px it uncovered shows.
// Bend (grass, reeds): each row shifts by whole px, the top the most, the foot not.
vec4 waveColor(ivec2 t, uint raw, uint entry, vec2 local, vec2 world, float yInTile, int slice) {
  uint wave = entry >> 24;
  if ((wave & 0x80u) != 0u) {
    float d = floor(waveAmp(wave) * waveSwing(uTime) * (1.0 - yInTile) + 0.5);
    return waveTexel(t, raw, entry, local - vec2(d, 0.0), local, slice);
  }
  vec4 own = tileTexel(raw, entry, local / uTile);
  int ownShade = waveShade(own);
  if (ownShade < 0) return own;
  // Which leaf lands here: the one k px to the left whose clump is shifted by k.
  // Shifts reach floor(amp + 0.5 + WAVE_SPREAD / 2) px: try 0, 1, -1, 2, -2, ... that far.
  int tries = 2 * int(waveAmp(wave) + 0.5 + WAVE_SPREAD * 0.5) + 1;
  for (int i = 0; i < 9; i++) {
    if (i >= tries) break;
    float k = float((i + 1) / 2) * ((i & 1) == 1 ? 1.0 : -1.0);
    vec4 c;
    uint qwave;
    if (!waveAt(t, raw, entry, local - vec2(k, 0.0), slice, c, qwave)) continue;
    if ((qwave & 0x80u) != 0u || waveShade(c) < 1) continue;
    if (clumpShift(world - vec2(k, 0.0), qwave) == k) return c;
  }
  if (ownShade == 0) return own;
  // This px's leaf moved off and none moved in: show what it uncovered.
  vec4 c;
  uint qwave;
  if (waveAt(t, raw, entry, local - vec2(clumpShift(world, wave), 0.0), slice, c, qwave) && c.a >= 0.5) return c;
  return own;
}
`;

export const TILE_VS = `#version 300 es
const vec2 SAMPLE_NUDGE = vec2(0.02);  // world px
layout(location = 0) in vec2 aCorner;

uniform vec2 uOrigin;     // chunk top-left, world px
uniform vec2 uSize;       // chunk size, world px
uniform vec2 uScale;      // world px -> target px
uniform vec2 uTranslate;  // world px -> target px
uniform vec2 uViewport;   // target size, px
uniform float uFlipY;     // -1 when drawing to the canvas, 1 into a framebuffer

out vec2 vLocal;
out vec2 vWorld;

void main() {
  vec2 corner = aCorner * uSize;
  // Read a hair to the right of and below each pixel's centre. At zooms such as 1.5 many centres lie exactly between two
  // pixels of the art, and the chunk's two triangles round those differently: a faint triangle showed on even ground.
  vLocal = corner + SAMPLE_NUDGE;
  vWorld = uOrigin + vLocal;
  vec2 clip = ((uOrigin + corner) * uScale + uTranslate) / uViewport * 2.0 - 1.0;
  gl_Position = vec4(clip.x, clip.y * uFlipY, 0.0, 1.0);
}
`;

export const TILE_FS = `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2DArray;
precision highp usampler2D;
precision mediump sampler2DArray;

uniform usampler2DArray uChunk;
uniform usampler2D uRemap;
uniform sampler2DArray uAtlas;

uniform vec2 uTile;          // map tile size, px (atlas cells are this size)
uniform ivec2 uChunkTiles;   // chunk size, tiles
uniform int uRemapWidth;
uniform int uRemapSize;      // number of remap entries (max gid + 1)
uniform int uAtlasCols;
uniform int uAtlasRows;
uniform vec4 uClip;          // world rect: minX, minY, maxX, maxY
uniform float uAlpha;
uniform int uSilhouette;     // 1 = output alpha only (shadow silhouettes)
uniform int uLayerCount;
uniform int uLayers[${MAX_SLICES_PER_DRAW}];  // chunk texture slices, top layer first

// Y-sorting against characters (the PLAYER_Z_INDEX layer). A tile's object is
// the unbroken vertical stack of tiles it belongs to on its layer; its base is
// the stack's bottom edge. A character whose sprite box overlaps the pixel and
// whose feet are above that base is behind the object.
//   uYSort 0: off
//   uYSort 1: draw only pixels with no character behind them (under characters)
//   uYSort 2: draw only pixels with a character behind them (over characters)
uniform int uYSort;
uniform int uOccluderCount;
uniform vec4 uOccluders[${MAX_OCCLUDERS}];      // sprite box: minX, minY, maxX, maxY (world px)
uniform float uOccluderFeet[${MAX_OCCLUDERS}];  // feet line, world y
uniform usampler2DArray uChunkBelow;       // chunk below, for stacks crossing its edge
uniform int uHasBelow;
uniform int uBelowSlice;
${WAVE_GLSL}
${SNOW_GLSL}
in vec2 vLocal;
in vec2 vWorld;

out vec4 outColor;

float objectBase(ivec2 t, int slice) {
  int by = t.y;
  for (int i = 0; i < ${MAX_STACK_TILES}; i++) {
    int ny = by + 1;
    uint v;
    if (ny < uChunkTiles.y) {
      v = texelFetch(uChunk, ivec3(t.x, ny, slice), 0).r;
    } else if (uHasBelow == 1 && ny - uChunkTiles.y < uChunkTiles.y) {
      v = texelFetch(uChunkBelow, ivec3(t.x, ny - uChunkTiles.y, uBelowSlice), 0).r;
    } else {
      break;
    }
    if (v == 0u) break;
    by = ny;
  }
  vec2 origin = vWorld - vLocal;
  return origin.y + float(by + 1) * uTile.y;
}

bool characterBehind(float baseY) {
  for (int i = 0; i < ${MAX_OCCLUDERS}; i++) {
    if (i >= uOccluderCount) break;
    vec4 o = uOccluders[i];
    if (vWorld.x >= o.x && vWorld.x < o.z && vWorld.y >= o.y && vWorld.y < o.w && uOccluderFeet[i] < baseY) return true;
  }
  return false;
}

void main() {
  if (vWorld.x < uClip.x || vWorld.y < uClip.y || vWorld.x >= uClip.z || vWorld.y >= uClip.w) discard;

  // Clamp rather than discard at the chunk's edge: at non-integer scales the
  // interpolated position of an edge pixel can land a hair outside the quad,
  // and discarding it leaves a 1px seam between chunks.
  vec2 local = clamp(vLocal, vec2(0.0), vec2(uChunkTiles) * uTile - vec2(0.001));
  vec2 tf = local / uTile;
  ivec2 t = ivec2(floor(tf));
  vec2 inTileF = fract(tf);
  vec4 acc = vec4(0.0);
  for (int i = 0; i < ${MAX_SLICES_PER_DRAW}; i++) {
    if (i >= uLayerCount) break;
    int slice = uLayers[i];

    uint raw = texelFetch(uChunk, ivec3(t, slice), 0).r;
    if (raw == 0u) continue;

    if (uYSort != 0) {
      bool behind = characterBehind(objectBase(t, slice));
      if ((uYSort == 2) != behind) continue;
    }

    int gid = int(raw & 0x0FFFFFFFu);
    if (gid >= uRemapSize) continue;
    uint entry = texelFetch(uRemap, ivec2(gid % uRemapWidth, gid / uRemapWidth), 0).r;
    vec4 c = uWaves == 1 && (entry >> 24) != 0u
      ? waveColor(t, raw, entry, local, vWorld - vLocal + local, inTileF.y, slice)
      : tileTexel(raw, entry, tf);
    if (uSnow > 0.0 && uSilhouette == 0 && c.a > 0.99) {
      vec2 at = vWorld - vLocal + local;
      if ((entry & SNOW_OK) != 0u) {
        if (snowOnTile(gid, at)) c.rgb = snowOver(c.rgb, at, false);
      } else if (snowOnGroundArt(c.rgb, at)) c.rgb = snowOver(c.rgb, at, true);
    }

    // Premultiplied "under": the layers above are already in acc.
    acc += c * (1.0 - acc.a);
    if (acc.a >= 0.998) break;
  }
  if (acc.a <= 0.0) discard;

  if (uSilhouette == 1) {
    outColor = vec4(0.0, 0.0, 0.0, acc.a);
  } else {
    outColor = acc * uAlpha;
  }
}
`;

export const FULLSCREEN_VS = `#version 300 es
layout(location = 0) in vec2 aCorner;
void main() {
  gl_Position = vec4(aCorner * 2.0 - 1.0, 0.0, 1.0);
}
`;

export const TRIM_FS = `#version 300 es
precision highp float;
uniform sampler2D uSrc;
uniform int uTrim;
uniform ivec2 uSize;  // rendered region; texels beyond it are stale
out vec4 outColor;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec2 size = uSize;
  float a = texelFetch(uSrc, p, 0).a;
  ivec2 q = p + ivec2(0, uTrim);
  float b = q.y < size.y ? texelFetch(uSrc, q, 0).a : 0.0;
  outColor = vec4(0.0, 0.0, 0.0, a * b);
}
`;

export const BLUR_FS = `#version 300 es
precision highp float;
uniform sampler2D uSrc;
uniform ivec2 uDir;
uniform int uTaps;
uniform float uWeights[${MAX_BLUR_TAPS + 1}];
uniform ivec2 uSize;  // rendered region; texels beyond it are stale
out vec4 outColor;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec2 size = uSize;
  float sum = texelFetch(uSrc, p, 0).a * uWeights[0];
  for (int i = 1; i <= ${MAX_BLUR_TAPS}; i++) {
    if (i > uTaps) break;
    ivec2 a = p + uDir * i;
    ivec2 b = p - uDir * i;
    if (a.x < size.x && a.y < size.y) sum += texelFetch(uSrc, a, 0).a * uWeights[i];
    if (b.x >= 0 && b.y >= 0) sum += texelFetch(uSrc, b, 0).a * uWeights[i];
  }
  outColor = vec4(0.0, 0.0, 0.0, sum);
}
`;

export const SHADOW_COMPOSITE_VS = `#version 300 es
layout(location = 0) in vec2 aCorner;
uniform vec2 uOrigin;
uniform vec2 uSize;
uniform vec2 uScale;
uniform vec2 uTranslate;
uniform vec2 uViewport;
uniform vec2 uUvScale;  // rendered region / framebuffer texture size
out vec2 vUv;
out vec2 vWorld;
void main() {
  vUv = aCorner * uUvScale;
  vWorld = uOrigin + aCorner * uSize;
  vec2 clip = (vWorld * uScale + uTranslate) / uViewport * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}
`;

export const SHADOW_COMPOSITE_FS = `#version 300 es
precision highp float;
uniform sampler2D uShadow;
uniform float uAlpha;
uniform vec4 uClip;
in vec2 vUv;
in vec2 vWorld;
out vec4 outColor;
void main() {
  if (vWorld.x < uClip.x || vWorld.y < uClip.y || vWorld.x >= uClip.z || vWorld.y >= uClip.w) discard;
  float a = texture(uShadow, vUv).a * uAlpha;
  outColor = vec4(0.0, 0.0, 0.0, a);
}
`;

