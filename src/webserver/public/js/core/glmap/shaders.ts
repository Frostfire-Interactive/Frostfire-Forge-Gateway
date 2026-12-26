// GLSL (WebGL2 / GLSL ES 3.00) sources for the tilemap renderer.

// Max layers drawn by one instanced call; longer runs are split into batches.
export const MAX_SLICES_PER_DRAW = 32;

// Max Gaussian taps on each side of the centre texel (blur radius 3 sigma).
export const MAX_BLUR_TAPS = 8;

// Max characters depth-sorted against the y-sorted layer per frame.
export const MAX_OCCLUDERS = 64;

// Max tiles scanned down a column to find the bottom of a y-sorted object.
export const MAX_STACK_TILES = 16;

// Waving tiles (tilewaves.ts). The remap entry holds the atlas cell + 1 in its
// low 24 bits; above them, bit 7 is the style (1 = bend) and bits 0-6 the
// strength (0 = still). Leaf clumps move by whole px, each on its own timing,
// over a still outline and shadow: crisp, smooth, and never a gap (waveColor).
export const WAVE_GLSL = `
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

// One quad per chunk layer. The quad covers the chunk's world rect; the layer
// (texture array slice) comes from uSlices[gl_InstanceID].
// Settled snow (snowcover.ts) on the ground: a scatter of clumps at first, closing over as it builds.
// Small clumps all over that grow and join, faster in the drifts of a noise texture made once
// (snowNoiseField), each with a soft edge. Only on tiles marked SNOW_OK (the map editor's Snow tab), and
// never in a snow zone (uSnowMask). What it needs to know of the cells round a px is worked out once per
// cell (snowcover.ts snowCellData) and read in one go (uSnowCell), not looked up cell by cell for every px.
export const SNOW_GLSL = `
uniform float uSnow;          // how much snow has settled, 0 to 1; 0 for the layers it never lies on
uniform int uSnowMasked;      // 1 when uSnowMask is set (the map has tiles snow settles on)
uniform sampler2D uSnowMask;  // per cell, read smoothed: 1 where snow may settle (a marked tile, out of snow zones), else 0
uniform vec4 uSnowRect;       // the mask's world rect: minX, minY, width, height (px)
uniform sampler2D uSnowNoise; // the patches: evenly spread values, so a level covers that share of the ground
uniform usampler2D uSnowTop;  // per cell: r the raw marked tile snow lies on, flips kept (0: none in it), g the raw tile not marked laid over it (0: none); same rect as uSnowMask
uniform usampler2D uSnowCell; // per cell (snowcover.ts snowCellData): r how each cell beside it stops the snow (SNOW_STOP_SHIFT, two bits each), g its flags (SNOW_CELL_*) and which cells at its corners stop the snow (SNOW_CELL_CORNER), b how much of its tile is bare ground (0 to 255), a which of the cells round it have a tile not marked laid over their snow (snowCellBit); same rect as uSnowMask
uniform sampler2D uSnowLook;  // per colour (6 bits a channel, snowcover.ts snowLookKey): how much it looks like the snowy ground rather than the bare ground beside it (snowcover.ts snowLookTable)
uniform int uSnowLooks;       // 1 when uSnowLook is worked out
uniform usampler2D uSnowGround; // per marked tile (gid, 4096 across): the colours its ground is drawn in, each snowLookKey + 1, 0 for none (snowcover.ts snowGroundColors); worked out with uSnowLook
const uint SNOW_OK = 0x800000u;
// snowcover.ts snowCellData's flags
const uint SNOW_CELL_SELF = 1u, SNOW_CELL_BARE_SIDE = 2u, SNOW_CELL_SNOW = 4u, SNOW_CELL_ART = 8u;
// (the cell itself, or a cell at one of its corners, stops the snow: snowcover.ts SNOW_CELL_CORNER)
const uint SNOW_CELL_STOPS_ANY = 0xF1u;
// World px across one repeat of the noise texture: the drifts, and the smaller clumps in them.
const float SNOW_DRIFT_PX = 1152.0;
const float SNOW_CLUMP_PX = 288.0;
// How soft a patch's edge is, in noise units: a smooth fade over several px, never a hard line or a speckle.
const float SNOW_SOFT = 0.12;
// The tile's own art moves the snow line a little by its brightness: the brightest bits stand out of thin snow last.
const float SNOW_DETAIL = 0.04;
// A finer, smooth noise (world px across one repeat) that breaks up the edges and grains the snow, and its share of
// where the snow line falls (the rest: the drifts and clumps).
const float SNOW_GRAIN_PX = 160.0;
const float SNOW_FLECKS = 0.2;
// The snow line's whole reach past 0 and 1, so no snow lies at level 0 and all of it does at 1.
const float SNOW_PAD = SNOW_SOFT * 0.5 + SNOW_DETAIL * 0.7;
// Snow in the light, and in the hollows between its drifts. It hides the tiles under it: only where it is still thin
// (building up, or at its edges) do they show through.
const vec3 SNOW_LIT = vec3(0.95, 0.97, 1.0);
const vec3 SNOW_SHADE = vec3(0.74, 0.81, 0.93);

// The share of the ground below x of A*u + B*v, u and v evenly spread (A > B): so a level covers that share of it,
// from the first clumps to the last gaps, and none of the snow comes at once.
const float SNOW_A = 0.55, SNOW_B = 0.45;
float snowEven(float x) {
  if (x < SNOW_B) return x * x / (2.0 * SNOW_A * SNOW_B);
  if (x < SNOW_A) return (x - SNOW_B * 0.5) / SNOW_A;
  float r = 1.0 - x;
  return 1.0 - r * r / (2.0 * SNOW_A * SNOW_B);
}

// Toward the cells it may not lie on the snow fades out over SNOW_FADE of a tile, from SNOW_WANDER of a tile or less
// short of their edge: how far short wanders along it with a smooth noise (SNOW_WANDER_PX world px across one repeat),
// so the snow never ends on a tile's straight edge. Together under one tile, so only the cells round the px count.
const float SNOW_FADE = 0.55;
const float SNOW_WANDER = 0.4;
const float SNOW_WANDER_PX = 256.0;
// The cell of world px p in the mask (as uSnowMask, uSnowTop and uSnowCell have it), and its data (snowcover.ts
// snowCellData; none past the mask's edge).
// The bit of its data's r and a for the cell d round it (each -1, 0 or 1, not both 0; snowcover.ts snowCellBit).
uint snowCellBit(ivec2 d) {
  int k = (d.y + 1) * 3 + d.x + 1;
  return 1u << uint(k < 4 ? k : k - 1);
}
ivec2 snowCellOf(vec2 p, ivec2 size) {
  return ivec2(floor((p - uSnowRect.xy) / uSnowRect.zw * vec2(size)));
}
uvec4 snowCellData(ivec2 cell, ivec2 size) {
  if (cell.x < 0 || cell.y < 0 || cell.x >= size.x || cell.y >= size.y) return uvec4(0u);
  return texelFetch(uSnowCell, cell, 0);
}

// How much snow may lie here, 0 to 1, from how far the px is from the nearest cell it may not lie on (or the bare side
// of a marked tile next to its own, snowcover.ts snowCellData), less a wander along them. Its cell's data (\`here\`) says
// which of the cells round it those are: where none is, that is all.
float snowRoomAt(vec2 world, uvec4 here) {
  vec2 uv = (world - uSnowRect.xy) / uSnowRect.zw;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 0.0;
  if (here.r == 0u && (here.g & SNOW_CELL_STOPS_ANY) == 0u) return 1.0;
  // (how far short of those cells its edge stops, wandering in and out along them)
  float wander = texture(uSnowNoise, world / SNOW_WANDER_PX + 0.11).r;
  ivec2 size = textureSize(uSnowCell, 0);
  vec2 tile = uSnowRect.zw / vec2(size);
  vec2 c = uv * vec2(size);
  ivec2 cell = ivec2(floor(c));
  float d = 1e9;
  for (int dy = -1; dy <= 1; dy++) {
    for (int dx = -1; dx <= 1; dx++) {
      ivec2 n = cell + ivec2(dx, dy);
      vec2 lo = vec2(n), hi = lo + 1.0;
      if (dx == 0 && dy == 0) {
        if ((here.g & SNOW_CELL_SELF) == 0u) continue;
      } else if (dx != 0 && dy != 0) {
        // (a corner: snowcover.ts SNOW_CELL_CORNER)
        if ((here.g & (16u << uint((dy > 0 ? 2 : 0) + (dx > 0 ? 1 : 0)))) == 0u) continue;
      } else {
        // (beside it: snowcover.ts SNOW_STOP_SHIFT, along the whole side or one half of it, the top half of a side to
        // the left or right, the left half of one above or below)
        uint how = (here.r >> uint(dx < 0 ? 0 : dx > 0 ? 2 : dy < 0 ? 4 : 6)) & 3u;
        if (how == 0u) continue;
        if (how != 1u) {
          if (dx != 0) { if (how == 2u) hi.y -= 0.5; else lo.y += 0.5; }
          else { if (how == 2u) hi.x -= 0.5; else lo.x += 0.5; }
        }
      }
      vec2 gap = max(max(lo - c, c - hi), 0.0) * tile;
      d = min(d, length(gap));
    }
  }
  float t = min(tile.x, tile.y);
  return smoothstep(0.0, SNOW_FADE * t, d - wander * SNOW_WANDER * t);
}

// Whether snow lies in this tile's cell at all (snowcover.ts snowCells: a marked tile shows in it).
bool snowOnTile(int gid, vec2 world) {
  // (no mask: none is known to be allowed anywhere)
  if (uSnowMasked == 0 || gid <= 0) return false;
  ivec2 size = textureSize(uSnowCell, 0);
  return (snowCellData(snowCellOf(world, size), size).g & SNOW_CELL_SNOW) != 0u;
}

// The colours the marked tile in a cell is drawn in (snowcover.ts snowGroundColors), each snowLookKey + 1; none (0) for
// a cell with no snow.
uvec4 snowGroundOf(ivec2 cell, ivec2 size) {
  if (uSnowLooks == 0 || (snowCellData(cell, size).g & SNOW_CELL_SNOW) == 0u) return uvec4(0u);
  int gid = int(texelFetch(uSnowTop, cell, 0).r & 0x0FFFFFFFu);
  ivec2 at = ivec2(gid % 4096, gid / 4096);
  ivec2 rows = textureSize(uSnowGround, 0);
  if (gid <= 0 || at.x >= rows.x || at.y >= rows.y) return uvec4(0u);
  return texelFetch(uSnowGround, at, 0);
}
// Whether a colour is one of those (\`ground\`, snowGroundOf).
bool snowGroundColour(vec3 rgb, uvec4 ground) {
  ivec3 q = ivec3(clamp(rgb, 0.0, 1.0) * 255.0 + 0.5) >> 2;
  uint key = uint((q.r << 12) | (q.g << 6) | q.b) + 1u;
  return any(equal(ground, uvec4(key)));
}
// A tile not marked laid over the snowy ground often draws that ground as part of its art (a cliff's top, the grass at
// a tree's foot). The snow lies on those of its px whose colour is one the marked tile under it in that cell is drawn
// in, so it does not stop on the tile's straight edges and leave a strip of grass. Leaves, rocks and bark are drawn in
// other colours and stay bare.
bool snowOnGroundArt(vec3 rgb, vec2 world) {
  if (uSnowMasked == 0) return false;
  ivec2 size = textureSize(uSnowCell, 0);
  return snowGroundColour(rgb, snowGroundOf(snowCellOf(world, size), size));
}

// Under the art of the tiles not marked laid over the snowy ground (a flower, a tuft, a stone) there is no snow, and
// none shows anyway: they are drawn over it. Round that art the snow runs right up to it, shaded a little for
// SNOW_SHADOW_PX, so a plant stands in the snow instead of on a bare patch or a ring of grass.
const float SNOW_SHADOW_PX = 3.0;
// The remap entry of a tile not marked laid over the snow (raw), to read its art by (tileAt); false for none.
bool snowArtEntry(uint raw, out uint entry) {
  int gid = int(raw & 0x0FFFFFFFu);
  if (gid >= uRemapSize) return false;
  entry = texelFetch(uRemap, ivec2(gid % uRemapWidth, gid / uRemapWidth), 0).r;
  return true;
}
// How opaque that art is at world px q, from the art over the cells lo to lo + (1, 1), worked out once for all the px
// read round p (raws: a raw of 0 for none; at0 to at3: where each lies in the atlas, tileAt): q is never further from p
// than SNOW_SHADOW_PX, under half a tile. Read whether there is art there or not and then weighed, with no branch round
// the read, so all the px round p are read at once instead of one after another (the wait for each is most of the cost).
// Its px drawn in the colours of the ground in its own cell (g0 to g3, snowGroundOf, as at0 to at3) count as none: the
// snow lies on them as on the ground (snowOnGroundArt), so they cast no shadow, which would trace the tile's straight
// edges in grey. Its own cell's, not the one shaded: that may have another marked tile over its ground.
float snowArtAt(vec2 q, vec2 tile, ivec2 lo, uvec4 raws, ivec3 at0, ivec3 at1, ivec3 at2, ivec3 at3, uvec4 g0, uvec4 g1, uvec4 g2, uvec4 g3) {
  vec2 c = (q - uSnowRect.xy) / tile;
  ivec2 o = ivec2(floor(c)) - lo;
  ivec2 k2 = clamp(o, ivec2(0), ivec2(1));
  int k = k2.x + 2 * k2.y;
  uint raw = k == 0 ? raws.x : k == 1 ? raws.y : k == 2 ? raws.z : raws.w;
  vec4 t = tileTexelAt(raw, k == 0 ? at0 : k == 1 ? at1 : k == 2 ? at2 : at3, c);
  uvec4 ground = k == 0 ? g0 : k == 1 ? g1 : k == 2 ? g2 : g3;
  return o == k2 && raw != 0u && !snowGroundColour(t.rgb, ground) ? t.a : 0.0;
}
// The art over the ground at world px p in cell \`cell\` (x: how opaque, 0 to 1), and how much of it lies round p (y, 0
// to 1), for the shadow it casts on the snow. Its cell's data (\`here\`) says which of the cells round it have such art:
// only those within SNOW_SHADOW_PX of p are read, and nothing at all where none is.
vec2 snowUnderArt(vec2 p, ivec2 cell, uvec4 here) {
  if (here.a == 0u && (here.g & SNOW_CELL_ART) == 0u) return vec2(0.0);
  ivec2 size = textureSize(uSnowTop, 0);
  vec2 tile = uSnowRect.zw / vec2(size);
  // (the cells within SNOW_SHADOW_PX of p: two by two at most, each the cell or one round it)
  ivec2 lo = ivec2(floor((p - SNOW_SHADOW_PX - uSnowRect.xy) / tile));
  ivec2 hi = ivec2(floor((p + SNOW_SHADOW_PX - uSnowRect.xy) / tile));
  uvec4 raws = uvec4(0u);
  // (a cell with no art is still read, at the atlas's first tile, and weighed 0)
  ivec3 at0 = ivec3(0), at1 = ivec3(0), at2 = ivec3(0), at3 = ivec3(0);
  uvec4 g0 = uvec4(0u), g1 = uvec4(0u), g2 = uvec4(0u), g3 = uvec4(0u);
  bool found = false;
  for (int k = 0; k < 4; k++) {
    ivec2 n = lo + ivec2(k & 1, k >> 1);
    if (n.x > hi.x || n.y > hi.y) continue;
    ivec2 d = n - cell;
    bool art = d == ivec2(0) ? (here.g & SNOW_CELL_ART) != 0u : (here.a & snowCellBit(d)) != 0u;
    if (!art) continue;
    found = true;
    uint raw = texelFetch(uSnowTop, n, 0).g;
    uint entry = 0u;
    if (!snowArtEntry(raw, entry)) continue;
    ivec3 at = tileAt(entry);
    if (at.z < 0) continue;
    uvec4 ground = snowGroundOf(n, size);
    if (k == 0) { raws.x = raw; at0 = at; g0 = ground; }
    else if (k == 1) { raws.y = raw; at1 = at; g1 = ground; }
    else if (k == 2) { raws.z = raw; at2 = at; g2 = ground; }
    else { raws.w = raw; at3 = at; g3 = ground; }
  }
  if (!found) return vec2(0.0);
  float own = snowArtAt(p, tile, lo, raws, at0, at1, at2, at3, g0, g1, g2, g3);
  if (own >= 0.99) return vec2(1.0);
  float nearby = 0.0;
  for (int k = 0; k < 8; k++) {
    float t = float(k) * 0.7853982;
    nearby += snowArtAt(p + vec2(cos(t), sin(t)) * SNOW_SHADOW_PX, tile, lo, raws, at0, at1, at2, at3, g0, g1, g2, g3);
  }
  return vec2(own, nearby / 8.0);
}

// How much a colour looks like the snowy ground rather than the bare ground beside it, 0 to 1 (snowcover.ts snowLookTable).
float snowLook(vec3 c) {
  ivec3 q = ivec3(clamp(c, 0.0, 1.0) * 255.0 + 0.5) >> 2;
  int k = (q.r << 12) | (q.g << 6) | q.b;
  return texelFetch(uSnowLook, ivec2(k % 4096, k / 4096), 0).r;
}

// How much of the marked tile in a cell is bare ground (snowcover.ts snowBareShares, in its cell's data), 0 for a cell
// with none.
float snowBareShare(ivec2 cell, ivec2 size) {
  return float(snowCellData(cell, size).b) / 255.0;
}
// Whether the colours decide here, 0 to 1: in a marked tile partly bare ground (a path's edge), not in one all snowy
// ground (plain grass), and only beside the snowy ground (the cells round about, as the mask's first mipmap averages
// them, part open), not in a lone marked tile among bare ones (a sprout on a path, its dark outline the colour of the
// stones). Both blended over the cells round about, so it never changes on a cell's straight edge.
float snowColoursDecide(vec2 world) {
  vec2 uv = (world - uSnowRect.xy) / uSnowRect.zw;
  float near = smoothstep(0.2, 0.4, textureLod(uSnowMask, uv, 1.0).r);
  if (near <= 0.0) return 0.0;
  ivec2 size = textureSize(uSnowCell, 0);
  vec2 c = uv * vec2(size) - 0.5;
  ivec2 b = ivec2(floor(c));
  vec2 f = c - vec2(b);
  float share = mix(mix(snowBareShare(b, size), snowBareShare(b + ivec2(1, 0), size), f.x),
                    mix(snowBareShare(b + ivec2(0, 1), size), snowBareShare(b + ivec2(1, 1), size), f.x), f.y);
  return near * smoothstep(0.05, 0.2, share);
}

// The snow here: small clumps all over that grow and join, faster in the drifts; thinning out toward the cells it may
// not lie on (a tile not marked, a snow zone) along its drifts, never on a tile's straight edge. Worked out per art px,
// so its edges are drawn as the art is, and broken up by the tile's own detail: the grass pokes through thin snow.
// The snow is shaded by the drifts and by the ground under it (its bumps show as soft relief), and greyer where it is
// thin. Its cell's data (snowcover.ts snowCellData) says what lies round it, worked out once on the CPU: away from the
// tiles it may not lie on and from the art laid over it, five texture reads in all, and a few more near them. On the
// ground drawn in the art of a tile not marked (\`onArt\`, snowOnGroundArt) that art is not cleared from under itself.
vec3 snowOver(vec3 rgb, vec2 world, bool onArt) {
  vec2 px = world;
  ivec2 size = textureSize(uSnowCell, 0);
  ivec2 cell = snowCellOf(px, size);
  uvec4 here = uSnowMasked == 1 ? snowCellData(cell, size) : uvec4(0u);
  float room = uSnowMasked == 1 ? snowRoomAt(px, here) : 1.0;
  // Next to them, a tile marked whole may be part bare ground (a path's edge: half grass, half stones): the snow lies
  // only on its colours of the snowy ground, so it stops at the art's own outline. Where the colour is plainly the
  // snowy ground's it carries the snow on further than the fade would, but only as far as the fade already lets some
  // lie: none right at the edge of a cell it may not lie on, so where the tile's grass runs up to that cell's straight
  // edge the snow still thins out short of it, wandering, instead of ending on it. Only in such a tile, though, beside
  // the snowy ground: in one all snowy ground (plain grass beside a shore not marked) or alone among bare ones (a
  // sprout on a path) the snow just fades, instead of the colours filling the cell or turning the sprout white. In a
  // tile with a side of bare ground the colours decide even far from any cell it may not lie on (a path's stones marked
  // with the grass round them stay bare, as next to the grass the snow thins out toward them).
  if (uSnowLooks == 1 && (room < 1.0 || (here.g & SNOW_CELL_BARE_SIDE) != 0u)) {
    float decide = snowColoursDecide(px);
    if (decide > 0.0) {
      float look = snowLook(rgb);
      room = mix(room, mix(room, 1.0, abs(2.0 * look - 1.0) * room) * smoothstep(0.35, 0.65, look), decide);
    }
  }
  if (room <= 0.0) return rgb;
  float drift = texture(uSnowNoise, px / SNOW_DRIFT_PX).r;
  float clump = texture(uSnowNoise, px / SNOW_CLUMP_PX + 0.37).r;
  float grain = texture(uSnowNoise, px / SNOW_GRAIN_PX + 0.71).r;
  float lum = dot(rgb, vec3(0.299, 0.587, 0.114));
  float n = mix(snowEven(SNOW_A * drift + SNOW_B * clump), grain, SNOW_FLECKS) + (lum - 0.3) * SNOW_DETAIL;
  float edge = uSnow * (1.0 + 2.0 * SNOW_PAD) - SNOW_PAD;
  // (and faded out toward the tiles it may not lie on, evenly over the room's ramp: moving the snow line there instead
  // would sweep it through the whole noise in a few px and cut the snow off sharply)
  float a = (1.0 - smoothstep(edge - SNOW_SOFT * 0.5, edge + SNOW_SOFT * 0.5, n)) * smoothstep(0.0, 1.0, room);
  if (a <= 0.0) return rgb;
  vec2 art = uSnowMasked == 1 && !onArt ? snowUnderArt(px, cell, here) : vec2(0.0);
  a *= 1.0 - art.x;
  if (a <= 0.0) return rgb;
  // how deep it is here: thin at its edges and while it builds
  float depth = max(smoothstep(0.0, 0.22, edge - n), smoothstep(0.85, 1.0, uSnow)) * room;
  vec3 snow = mix(SNOW_SHADE, SNOW_LIT, 0.45 + 0.55 * smoothstep(0.2, 0.8, clump));
  snow *= 1.0 + (lum - 0.3) * mix(0.3, 0.12, depth) + (grain - 0.5) * 0.06;
  snow = mix(SNOW_SHADE * 0.9, snow, 0.35 + 0.65 * depth);
  // (shaded next to the art laid over it)
  snow = mix(snow, SNOW_SHADE * 0.82, smoothstep(0.0, 0.5, art.y) * 0.45);
  return mix(rgb, clamp(snow, 0.0, 1.0), a * (0.8 + 0.2 * depth));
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
uniform int uSlices[${MAX_SLICES_PER_DRAW}];

out vec2 vLocal;
out vec2 vWorld;
flat out int vSlice;

void main() {
  vec2 corner = aCorner * uSize;
  // Read a hair to the right of and below each pixel's centre. At zooms such as 1.5 many centres lie exactly between two
  // pixels of the art, and the chunk's two triangles round those differently: a faint triangle showed on even ground.
  vLocal = corner + SAMPLE_NUDGE;
  vWorld = uOrigin + vLocal;
  vSlice = uSlices[gl_InstanceID];
  vec2 clip = ((uOrigin + corner) * uScale + uTranslate) / uViewport * 2.0 - 1.0;
  gl_Position = vec4(clip.x, clip.y * uFlipY, 0.0, 1.0);
}
`;

// Resolves the tile under each pixel: chunk tile id -> (animation-aware) atlas
// cell via the remap table -> Tiled flip flags -> atlas texel. Everything is
// texelFetch, so there is no filtering and no bleeding between atlas cells.
const TILE_GLSL = `#version 300 es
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

// Whether this pixel is on the part of the map that is drawn, and where: in the chunk, and in the world.
bool onMap(out vec2 local, out vec2 at) {
  // Clamp rather than leave out at the chunk's edge: a pixel whose centre lies on the border between two chunks (any
  // zoom that puts world pixel edges on pixel centres) is drawn by one of them with its position a hair past that
  // chunk's edge, and leaving it out left a 1px black line along every chunk border.
  local = clamp(vLocal, vec2(0.0), vec2(uChunkTiles) * uTile - vec2(0.001));
  at = vWorld - vLocal + local;
  return vWorld.x >= uClip.x && vWorld.y >= uClip.y && vWorld.x < uClip.z && vWorld.y < uClip.w;
}

// What one layer of the chunk shows here (premultiplied), with the snow on it; nothing where it has no tile.
vec4 layerColor(vec2 local, vec2 at, int slice) {
  vec2 tf = local / uTile;
  ivec2 t = ivec2(floor(tf));
  uint raw = texelFetch(uChunk, ivec3(t, slice), 0).r;
  if (raw == 0u) return vec4(0.0);

  if (uYSort != 0) {
    bool behind = characterBehind(objectBase(t, slice));
    if ((uYSort == 2) != behind) return vec4(0.0);
  }

  int gid = int(raw & 0x0FFFFFFFu);
  if (gid >= uRemapSize) return vec4(0.0);
  uint entry = texelFetch(uRemap, ivec2(gid % uRemapWidth, gid / uRemapWidth), 0).r;

  vec4 c = uWaves == 1 && (entry >> 24) != 0u
    ? waveColor(t, raw, entry, local, at, fract(tf.y), slice)
    : tileTexel(raw, entry, tf);
  if (uSnow > 0.0 && uSilhouette == 0 && c.a > 0.99) {
    if ((entry & SNOW_OK) != 0u) {
      if (snowOnTile(gid, at)) c.rgb = snowOver(c.rgb, at, false);
    } else if (snowOnGroundArt(c.rgb, at)) c.rgb = snowOver(c.rgb, at, true);
  }
  return c;
}
`;

// Each layer of a chunk is drawn on its own, over those before it.
export const TILE_FS = `${TILE_GLSL}
flat in int vSlice;

void main() {
  vec2 local, at;
  if (!onMap(local, at)) discard;
  vec4 c = layerColor(local, at, vSlice);
  if (c.a <= 0.0) discard;
  outColor = uSilhouette == 1 ? vec4(0.0, 0.0, 0.0, c.a) : c * uAlpha;
}
`;

// A chunk's layers are drawn in one go, from the top one down, and each pixel is done where one hides what is under it. A phone
// writes far fewer pixels so. On a computer it gains nothing, and Windows takes three times as long to prepare it.
export const TILE_STACK_FS = `${TILE_GLSL}
uniform int uSlices[${MAX_SLICES_PER_DRAW}];  // the top one first
uniform int uCount;

void main() {
  vec2 local, at;
  if (!onMap(local, at)) discard;
  vec4 all = vec4(0.0);
  for (int i = 0; i < ${MAX_SLICES_PER_DRAW}; i++) {
    if (i >= uCount) break;
    all += layerColor(local, at, uSlices[i]) * (1.0 - all.a);
    if (all.a >= 0.998) break;
  }
  if (all.a <= 0.0) discard;
  outColor = uSilhouette == 1 ? vec4(0.0, 0.0, 0.0, all.a) : all * uAlpha;
}
`;

// Full-framebuffer quad for the shadow post passes.
export const FULLSCREEN_VS = `#version 300 es
layout(location = 0) in vec2 aCorner;
void main() {
  gl_Position = vec4(aCorner * 2.0 - 1.0, 0.0, 1.0);
}
`;

// A picture as large as the canvas, moved by a part of a pixel (to the right and up): each pixel gets its share of the two or
// four that then lie on it.
export const SHIFT_FS = `#version 300 es
precision highp float;
uniform sampler2D uSrc;
uniform vec2 uShift;
out vec4 outColor;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), last = textureSize(uSrc, 0) - 1;
  ivec2 q = clamp(p - ivec2(sign(uShift)), ivec2(0), last);
  vec2 part = abs(uShift);
  vec4 near = mix(texelFetch(uSrc, p, 0), texelFetch(uSrc, ivec2(q.x, p.y), 0), part.x);
  vec4 far = mix(texelFetch(uSrc, ivec2(p.x, q.y), 0), texelFetch(uSrc, q, 0), part.x);
  outColor = mix(near, far, part.y);
}
`;

// Keep a silhouette pixel only if the silhouette also exists uTrim px below it
// (row index grows with world y in the shadow framebuffers).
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

// One direction of a separable Gaussian blur on the alpha channel.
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

// Draws the blurred shadow framebuffer back into the map pass as translucent
// black, over the world rect uOrigin..uOrigin+uSize (already sun-offset).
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
