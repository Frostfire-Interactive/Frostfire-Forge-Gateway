import { getGL, getGeneration, beginCanvasPass, bindOnto, drawOnto, isShared, sendDrawn, type GLState } from "./context.js";
import { reachesTarget } from "./onscreen.js";
import { getMapResources, getChunkTexture, sendChunk, sweepChunks, updateAnimations, type MapResources } from "./resources.js";
import { MAX_SLICES_PER_DRAW, MAX_BLUR_TAPS, MAX_OCCLUDERS } from "./shaders.js";
import { useSnow } from "./snowmask.js";

export { setMap, invalidateChunk } from "./resources.js";

interface LayerCut { key: number; shadowZ: number | null; player: boolean }

export interface ShadowParams { offsetX: number; offsetY: number; alpha: number }

export interface MapPassOptions {
  phase: "below" | "above" | "standing";
  target: CanvasRenderingContext2D;
  // World px -> target CSS px translation (camera offset, already rounded).
  offsetX: number;
  offsetY: number;
  visibleChunks: Array<{ x: number; y: number }>;
  cuts: LayerCut[];
  // World rect the map is clipped to.
  clip: { minX: number; minY: number; maxX: number; maxY: number };
  // Sun shadow for this frame, or null when shadows are off (night, storms).
  shadow: ShadowParams | null;
  // Fade-in alpha of a chunk by key.
  chunkAlpha: (key: string) => number;
  // Editor layer visibility; null outside the editor.
  isLayerVisible: ((name: string) => boolean) | null;
  occluders: Array<[number, number, number, number, number]>;
  now: number;
  // How hard waving tiles move (tilewaves.ts waveWind); still air (nothing waves) when left out.
  wind?: number;
  // The snow settled on the ground (snowcover.ts), 0 to 1; none when left out.
  snow?: number;
  // How much of a screen pixel the map is moved to the right and down (isShared); none when left out.
  shift?: { x: number; y: number };
  // The layer of the world it is drawn on (isShared), as large as the canvas; the canvas itself when left out.
  onto?: WebGLFramebuffer | null;
}

// The waving tiles' phase and wind. The phase runs faster in a stronger wind; it is
// summed frame by frame (not time * speed) so a change of wind never makes it jump.
let waveTime = 0;
let waveWind = 0;
let waveLast = -1;
// 2 pi * 1000: the shader's waves (x1, x1.3, x2.3) are all whole turns here, so wrapping is seamless
const WAVE_WRAP = Math.PI * 2000;
function stepWavePhase(now: number, wind: number | undefined): void {
  if (wind !== undefined) waveWind = wind;
  if (now === waveLast) return;
  const dt = waveLast < 0 ? 0 : Math.min(0.25, Math.max(0, (now - waveLast) / 1000));
  waveLast = now;
  waveTime = (waveTime + dt * (0.8 + waveWind * 1.8)) % WAVE_WRAP;
}

// Pack up to MAX_OCCLUDERS character boxes and feet lines for the tile shader.
const occluderBuffer = new Float32Array(MAX_OCCLUDERS * 4);
const occluderFeetBuffer = new Float32Array(MAX_OCCLUDERS);
function packOccluders(occluders: MapPassOptions["occluders"]): number {
  const count = Math.min(MAX_OCCLUDERS, occluders.length);
  for (let i = 0; i < count; i++) {
    const o = occluders[i];
    occluderBuffer[i * 4] = o[0];
    occluderBuffer[i * 4 + 1] = o[1];
    occluderBuffer[i * 4 + 2] = o[2];
    occluderBuffer[i * 4 + 3] = o[3];
    occluderFeetBuffer[i] = o[4];
  }
  return count;
}

// Shadow silhouettes are eroded by this much at their base (see TRIM_FS).
const SHADOW_BLUR_SIGMA = 2;
const SHADOW_BLUR_TAPS = Math.min(MAX_BLUR_TAPS, Math.ceil(SHADOW_BLUR_SIGMA * 3));
const SHADOW_WEIGHTS = (() => {
  const w: number[] = [];
  for (let i = 0; i <= MAX_BLUR_TAPS; i++) w.push(i <= SHADOW_BLUR_TAPS ? Math.exp(-(i * i) / (2 * SHADOW_BLUR_SIGMA * SHADOW_BLUR_SIGMA)) : 0);
  const total = w[0] + 2 * w.slice(1).reduce((a, b) => a + b, 0);
  return new Float32Array(w.map((v) => v / total));
})();

let shadowMaxOffset = 14;
export function setShadowMaxOffset(value: number): void {
  shadowMaxOffset = value;
}

// Layers that never render as tiles.
function isHiddenLayerName(name: string): boolean {
  const n = name ? name.toLowerCase() : "";
  return n.includes("collision") || n.includes("nopvp") || n.includes("no-pvp") || n.includes("shadow");
}

// Index of the segment a layer's zIndex falls into (see computeLayerCuts).
function segmentIndexForZ(z: number, cuts: LayerCut[]): number {
  let i = 0;
  while (i < cuts.length && z > cuts[i].key) i++;
  return i;
}

// The layers of a chunk that are drawn, by z, cached on the layers array.
const sortedLayerCache = new WeakMap<any[], { order: number[]; of: number }>();
function sortedLayerIndices(layers: any[]): number[] {
  const kept = sortedLayerCache.get(layers);
  let order = kept?.order;
  if (!order || kept!.of !== layers.length) {
    order = layers.map((_, i) => i).filter((i) => layers[i] && !isHiddenLayerName(layers[i].name)).sort((a, b) => Number(layers[a].zIndex) - Number(layers[b].zIndex));
    sortedLayerCache.set(layers, { order, of: layers.length });
  }
  return order;
}

/** `row`: which part of the canvas is drawn on, each as large as the view and under the one before. */
interface Transform { scaleX: number; scaleY: number; translateX: number; translateY: number; width: number; height: number; flipY: number; row?: number }

function useTileProgram(s: GLState, res: MapResources, t: Transform, clip: MapPassOptions["clip"]): void {
  const gl = s.gl;
  const p = s.tile;
  gl.useProgram(p.program);
  gl.uniform2f(p.u("uScale"), t.scaleX, t.scaleY);
  gl.uniform2f(p.u("uTranslate"), t.translateX, t.translateY);
  gl.uniform2f(p.u("uViewport"), t.width, t.height);
  gl.uniform1f(p.u("uFlipY"), t.flipY);
  gl.uniform2f(p.u("uTile"), res.tileWidth, res.tileHeight);
  gl.uniform1i(p.u("uRemapWidth"), res.remapWidth);
  gl.uniform1i(p.u("uRemapSize"), res.remapSize);
  gl.uniform1i(p.u("uAtlasCols"), res.atlasCols);
  gl.uniform1i(p.u("uAtlasRows"), res.atlasRows);
  gl.uniform4f(p.u("uClip"), clip.minX, clip.minY, clip.maxX, clip.maxY);
  gl.uniform1i(p.u("uChunk"), 0);
  gl.uniform1i(p.u("uRemap"), 1);
  gl.uniform1i(p.u("uAtlas"), 2);
  gl.uniform1i(p.u("uChunkBelow"), 3);
  gl.uniform1i(p.u("uYSort"), 0);
  gl.uniform1i(p.u("uHasBelow"), 0);
  gl.uniform1i(p.u("uWaves"), res.anyWave ? 1 : 0);
  gl.uniform1f(p.u("uTime"), waveTime);
  gl.uniform1f(p.u("uWind"), waveWind);
  useSnow(gl, (name) => p.u(name));
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, res.remap);
  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, res.atlas);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindVertexArray(s.quad);
}

const sliceBuffer = new Int32Array(MAX_SLICES_PER_DRAW);

// Draw the given layer slices of one chunk (tile program already bound).
function drawChunkSlices(s: GLState, chunk: any, originX: number, originY: number, res: MapResources,
  slices: number[], alpha: number, silhouette: boolean): void {
  if (slices.length === 0) return;
  const gl = s.gl;
  const gpu = getChunkTexture(chunk);
  if (!gpu) return;
  const shown = slices.filter((slice) => gpu.filled[slice]);
  if (shown.length === 0) return;
  const p = s.tile;
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, gpu.texture);
  gl.uniform2f(p.u("uOrigin"), originX, originY);
  gl.uniform2f(p.u("uSize"), gpu.width * res.tileWidth, gpu.height * res.tileHeight);
  gl.uniform2i(p.u("uChunkTiles"), gpu.width, gpu.height);
  gl.uniform1f(p.u("uAlpha"), alpha);
  gl.uniform1i(p.u("uSilhouette"), silhouette ? 1 : 0);
  for (let start = 0; start < shown.length; start += MAX_SLICES_PER_DRAW) {
    const count = Math.min(MAX_SLICES_PER_DRAW, shown.length - start);
    for (let i = 0; i < count; i++) sliceBuffer[i] = shown[start + (s.stacks ? count - 1 - i : i)]!;
    gl.uniform1iv(p.u("uSlices"), sliceBuffer);
    if (s.stacks) {
      gl.uniform1i(p.u("uCount"), count);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    } else gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count);
  }
}

function drawYSortLayers(s: GLState, res: MapResources, c: { data: any; x: number; y: number },
  slices: number[], mode: 1 | 2, alpha: number): void {
  const mapData = window.mapData;
  const gl = s.gl;
  const p = s.tile;
  const chunkPixelSize = mapData.chunkSize * mapData.tilewidth;
  const below = mapData.loadedChunks.get(`${c.x}-${c.y + 1}`);
  const belowGPU = below ? getChunkTexture(below) : null;
  if (belowGPU) {
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, belowGPU.texture);
  }
  gl.uniform1i(p.u("uYSort"), mode);
  const own = getChunkTexture(c.data);
  for (const slice of slices) {
    if (!own?.filled[slice]) continue;
    const name = c.data.layers[slice]?.name;
    const belowSlice = belowGPU && below.width === c.data.width
      ? below.layers.findIndex((l: any) => l?.name === name)
      : -1;
    gl.uniform1i(p.u("uHasBelow"), belowSlice >= 0 ? 1 : 0);
    gl.uniform1i(p.u("uBelowSlice"), Math.max(0, belowSlice));
    drawChunkSlices(s, c.data, c.x * chunkPixelSize, c.y * chunkPixelSize, res, [slice], alpha, false);
  }
  gl.uniform1i(p.u("uYSort"), 0);
  gl.uniform1i(p.u("uHasBelow"), 0);
}

// ---- Shadow framebuffers ----

interface ShadowTargets { width: number; height: number; tex: [WebGLTexture, WebGLTexture]; fbo: [WebGLFramebuffer, WebGLFramebuffer] }

// The shadows of a layer, as drawn a moment ago. They are soft and move only as the trees wave, so they are not blurred
// again for every frame, and reach a little past the view for when it moves.
const SHADOW_MS = 27, SHADOW_REACH = 24;
interface KeptShadow { generation: number; map: unknown; at: number; x: number; y: number; width: number; height: number; any: boolean; targets: ShadowTargets | null }
const keptShadows = new Map<number, KeptShadow>();

function getShadowTargets(s: GLState, shadowTargets: ShadowTargets | null, width: number, height: number): ShadowTargets {
  const gl = s.gl;
  if (shadowTargets && shadowTargets.width >= width && shadowTargets.height >= height) {
    return shadowTargets;
  }
  if (shadowTargets) {
    for (const t of shadowTargets.tex) gl.deleteTexture(t);
    for (const f of shadowTargets.fbo) gl.deleteFramebuffer(f);
  }
  // Round up so small window resizes don't reallocate every time.
  const w = Math.ceil(width / 256) * 256;
  const h = Math.ceil(height / 256) * 256;
  const make = (): [WebGLTexture, WebGLFramebuffer] => {
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return [tex, fbo];
  };
  const a = make();
  const b = make();
  return { width: w, height: h, tex: [a[0], b[0]], fbo: [a[1], b[1]] };
}

function bindTarget(s: GLState, fbo: WebGLFramebuffer, width: number, height: number): void {
  const gl = s.gl;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.viewport(0, 0, width, height);
  gl.scissor(0, 0, width, height);
}

function renderShadowCut(s: GLState, res: MapResources, opts: MapPassOptions, canvasT: Transform,
  shadowZ: number, shadow: ShadowParams, chunks: Array<{ key: string; data: any; x: number; y: number }>): void {
  const mapData = window.mapData;
  const names: string[] | null = mapData?.shadowLayerNames;
  if (!names || names.length === 0) return;

  const bottomTrim = shadowMaxOffset + 2;
  const pad = bottomTrim + 4;
  const worldLeft = -canvasT.translateX / canvasT.scaleX;
  const worldTop = -canvasT.translateY / canvasT.scaleY;
  const left = Math.floor(worldLeft - pad);
  const top = Math.floor(worldTop - pad);
  const across = Math.ceil(canvasT.width / canvasT.scaleX + pad * 2) + 1;
  const down = Math.ceil(canvasT.height / canvasT.scaleY + pad * 2) + 1;
  let kept = keptShadows.get(shadowZ);
  if (!kept || kept.generation !== getGeneration() || kept.map !== mapData || Math.abs(opts.now - kept.at) >= SHADOW_MS
    || left < kept.x || top < kept.y || left + across > kept.x + kept.width || top + down > kept.y + kept.height) {
    const x = left - SHADOW_REACH, y = top - SHADOW_REACH, width = across + SHADOW_REACH * 2, height = down + SHADOW_REACH * 2;
    const targets = getShadowTargets(s, kept?.generation === getGeneration() ? kept.targets : null, width, height);
    const any = blurShadows(s, res, opts, names, shadowZ, chunks, targets, bottomTrim, x, y, width, height);
    keptShadows.set(shadowZ, (kept = { generation: getGeneration(), map: mapData, at: opts.now, x, y, width, height, any, targets }));
    beginCanvasRegion(s, canvasT);
  }
  if (kept.any) layShadows(s, opts, canvasT, shadow, kept);
  // Back to the tile program for the next segment.
  useTileProgram(s, res, canvasT, opts.clip);
}

/** Draws the shadows that fall in this part of the world, blurred, into the second of the targets. False when there are none. */
function blurShadows(s: GLState, res: MapResources, opts: MapPassOptions, names: string[], shadowZ: number, chunks: Array<{ key: string; data: any; x: number; y: number }>,
  targets: ShadowTargets, bottomTrim: number, originX: number, originY: number, width: number, height: number): boolean {
  const mapData = window.mapData;
  const shadowNames = new Set(names.map((n) => n.toLowerCase()));
  const gl = s.gl;

  // 1. Silhouettes into A.
  bindTarget(s, targets.fbo[0], width, height);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  const fboT: Transform = { scaleX: 1, scaleY: 1, translateX: -originX, translateY: -originY, width, height, flipY: 1 };
  useTileProgram(s, res, fboT, opts.clip);
  let any = false;
  const chunkPixelSize = mapData.chunkSize * mapData.tilewidth;
  for (const c of chunks) {
    const layers: any[] = c.data.layers;
    const slices: number[] = [];
    for (let i = 0; i < layers.length; i++) {
      const l = layers[i];
      if (l?.name && shadowNames.has(l.name.toLowerCase()) && Number(l.zIndex) === shadowZ) slices.push(i);
    }
    if (slices.length === 0) continue;
    any = true;
    drawChunkSlices(s, c.data, c.x * chunkPixelSize, c.y * chunkPixelSize, res, slices, 1, true);
  }
  if (!any) return false;

  gl.disable(gl.BLEND);
  gl.bindVertexArray(s.quad);

  // 2. Erode the base: A -> B.
  bindTarget(s, targets.fbo[1], width, height);
  gl.useProgram(s.trim.program);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, targets.tex[0]);
  gl.uniform1i(s.trim.u("uSrc"), 0);
  gl.uniform1i(s.trim.u("uTrim"), bottomTrim);
  gl.uniform2i(s.trim.u("uSize"), width, height);
  gl.drawArrays(gl.TRIANGLES, 0, 6);

  // 3/4. Separable Gaussian blur: B -> A (horizontal), A -> B (vertical).
  gl.useProgram(s.blur.program);
  gl.uniform1i(s.blur.u("uSrc"), 0);
  gl.uniform1i(s.blur.u("uTaps"), SHADOW_BLUR_TAPS);
  gl.uniform1fv(s.blur.u("uWeights"), SHADOW_WEIGHTS);
  gl.uniform2i(s.blur.u("uSize"), width, height);
  bindTarget(s, targets.fbo[0], width, height);
  gl.bindTexture(gl.TEXTURE_2D, targets.tex[1]);
  gl.uniform2i(s.blur.u("uDir"), 1, 0);
  gl.drawArrays(gl.TRIANGLES, 0, 6);
  bindTarget(s, targets.fbo[1], width, height);
  gl.bindTexture(gl.TEXTURE_2D, targets.tex[0]);
  gl.uniform2i(s.blur.u("uDir"), 0, 1);
  gl.drawArrays(gl.TRIANGLES, 0, 6);

  gl.enable(gl.BLEND);
  return true;
}

/** Composites kept shadows into the canvas pass at the sun offset. */
function layShadows(s: GLState, opts: MapPassOptions, canvasT: Transform, shadow: ShadowParams, kept: KeptShadow): void {
  const gl = s.gl, targets = kept.targets!;
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const p = s.shadowComposite;
  gl.useProgram(p.program);
  gl.bindVertexArray(s.quad);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, targets.tex[1]);
  gl.uniform1i(p.u("uShadow"), 0);
  gl.uniform1f(p.u("uAlpha"), shadow.alpha);
  gl.uniform4f(p.u("uClip"), opts.clip.minX, opts.clip.minY, opts.clip.maxX, opts.clip.maxY);
  // The framebuffer texture may be larger than the region rendered into.
  gl.uniform2f(p.u("uOrigin"), kept.x + shadow.offsetX, kept.y + shadow.offsetY);
  gl.uniform2f(p.u("uSize"), kept.width, kept.height);
  gl.uniform2f(p.u("uUvScale"), kept.width / targets.width, kept.height / targets.height);
  gl.uniform2f(p.u("uScale"), canvasT.scaleX, canvasT.scaleY);
  gl.uniform2f(p.u("uTranslate"), canvasT.translateX, canvasT.translateY);
  gl.uniform2f(p.u("uViewport"), canvasT.width, canvasT.height);
  gl.drawArrays(gl.TRIANGLES, 0, 6);
}

// Re-target the canvas region without clearing it (after an offscreen pass).
function beginCanvasRegion(s: GLState, { width, height, row = 0 }: Transform): void {
  const gl = s.gl;
  bindOnto(gl);
  const y = s.canvas.height - height * (row + 1);
  gl.viewport(0, y, width, height);
  gl.scissor(0, y, width, height);
}

function copyToTarget(s: GLState, target: CanvasRenderingContext2D, sw: number, sh: number,
  dx: number, dy: number, dw: number, dh: number, identity: boolean, row = 0): void {
  sendDrawn();
  target.save();
  if (identity) target.setTransform(1, 0, 0, 1, 0, 0);
  target.globalAlpha = 1;
  target.globalCompositeOperation = "source-over";
  target.drawImage(s.canvas, 0, row * sh, sw, sh, dx, dy, dw, dh);
  target.restore();
}

// What lies over the characters, drawn in one go with what lies under them and copied out after them. (The browser takes
// the whole canvas out of WebGL for the first copy after it was drawn on, which costs more than all the drawing.)
let aboveDrawn: { transform: Transform; drew: boolean } | null = null;

const sameView = (a: Transform, b: Transform): boolean => a.scaleX === b.scaleX && a.scaleY === b.scaleY
  && a.translateX === b.translateX && a.translateY === b.translateY && a.width === b.width && a.height === b.height;

/** Draws the map under the characters, or what is over them. Both go by what the first was told, when the view is the same.
 *  On the game's own canvas (isShared) each is drawn when it is asked for, on an emptied `onto`. */
export function renderMapPass(opts: MapPassOptions): void {
  const s = getGL();
  const mapData = window.mapData;
  if (!s || !mapData) return;
  const res = getMapResources(s);
  if (!res) return;

  stepWavePhase(opts.now, opts.wind);
  const target = opts.target;
  const width = target.canvas.width;
  const height = target.canvas.height;
  const m = target.getTransform();
  const canvasT: Transform = {
    scaleX: m.a,
    scaleY: m.d,
    translateX: m.a * opts.offsetX + m.e,
    translateY: m.d * opts.offsetY + m.f,
    width,
    height,
    flipY: -1,
  };
  if (opts.phase === "below") {
    // Once per frame: free chunks that left loadedChunks, send those that came, advance animations.
    sweepChunks(s, mapData.loadedChunks);
    sendChunks(s, res, opts.visibleChunks, canvasT);
    s.gl.activeTexture(s.gl.TEXTURE0);
    updateAnimations(s, res, opts.now);
  }
  if (isShared()) {
    const moved = opts.shift && (opts.shift.x || opts.shift.y) ? opts.shift : null, was = drawOnto(opts.onto ?? null);
    try { drawMoved(s, moved, width, height, opts.phase === "below", () => drawPass(s, res, opts, canvasT)); } finally { drawOnto(was); }
    s.gl.disable(s.gl.SCISSOR_TEST);
    return;
  }

  const ready = aboveDrawn;
  aboveDrawn = null;
  if (opts.phase === "above" && ready && sameView(ready.transform, canvasT)) {
    if (ready.drew) copyToTarget(s, target, width, height, 0, 0, width, height, true, 1);
    return;
  }

  // (a canvas twice as high as the view, where the graphics card allows it)
  const both = opts.phase === "below" && height * 2 <= s.maxTextureSize;
  beginCanvasPass(s, width, height, both ? 2 : 1);
  const drew = drawPass(s, res, opts, canvasT);
  if (both) {
    const transform = { ...canvasT, row: 1 };
    beginCanvasRegion(s, transform);
    aboveDrawn = { transform, drew: drawPass(s, res, { ...opts, phase: "above" }, transform) };
  }
  s.gl.disable(s.gl.SCISSOR_TEST);
  if (drew) copyToTarget(s, target, width, height, 0, 0, width, height, true);
}

/** Sends the chunks that are seen to the graphics card, and one a frame of those round them, before the player walks there. */
function sendChunks(s: GLState, res: MapResources, visible: MapPassOptions["visibleChunks"], view: Transform): void {
  const { loadedChunks, chunkSize, tilewidth } = window.mapData, across = chunkSize * tilewidth, later: any[] = [];
  for (const { x, y } of visible) {
    const chunk = loadedChunks.get(`${x}-${y}`);
    if (chunk && reachesTarget(view, x * across, y * across, chunk.width * res.tileWidth, chunk.height * res.tileHeight)) sendChunk(s, res, chunk);
    else if (chunk) later.push(chunk);
    // (what stands on the border to the one below is sorted by it)
    const below = loadedChunks.get(`${x}-${y + 1}`);
    if (below) later.push(below);
  }
  for (const chunk of later) if (sendChunk(s, res, chunk)) return;
}

/** The map before it is moved by a part of a pixel. */
let sheet: { generation: number; width: number; height: number; texture: WebGLTexture; target: WebGLFramebuffer } | null = null;

/** What stands on the ground, fences and stones and trunks, whole and on nothing else: the layer sorted with the characters and
 *  the last one under them. What lies on the ground is taken away where these are (renderer.ts). */
function drawStandingLayers(s: GLState, res: MapResources, opts: MapPassOptions, canvasT: Transform, chunks: Array<{ data: any; x: number; y: number }>, ySortZ: number | null): boolean {
  if (ySortZ === null) return false;
  const { gl } = s, across = window.mapData.chunkSize * window.mapData.tilewidth;
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  useTileProgram(s, res, canvasT, opts.clip);
  gl.uniform1i(s.tile.u("uOccluderCount"), 0);
  gl.uniform1f(s.tile.u("uSnow"), 0);
  for (const c of chunks) {
    const layers: any[] = c.data.layers || [], drawn = sortedLayerIndices(layers), zOf = (i: number) => Number(layers[i].zIndex);
    const under = Math.max(...drawn.map(zOf).filter((z) => z < ySortZ));
    drawChunkSlices(s, c.data, c.x * across, c.y * across, res, drawn.filter((i) => zOf(i) === ySortZ || zOf(i) === under), 1, false);
  }
  return true;
}

/** Draws a pass where it goes, cleared first (see-through, or to black). `by`: how much of a pixel it is moved, or null. */
function drawMoved(s: GLState, by: { x: number; y: number } | null, width: number, height: number, black: boolean, draw: () => boolean): boolean {
  const { gl } = s;
  if (!by) {
    beginCanvasPass(s, width, height, 1, black);
    return draw();
  }
  if (!sheet || sheet.generation !== getGeneration() || sheet.width !== width || sheet.height !== height) {
    if (sheet?.generation === getGeneration()) { gl.deleteTexture(sheet.texture); gl.deleteFramebuffer(sheet.target); }
    const texture = gl.createTexture()!, target = gl.createFramebuffer()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, width, height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    sheet = { generation: getGeneration(), width, height, texture, target };
  }
  let drew: boolean;
  const goal = drawOnto(sheet.target);
  try {
    beginCanvasPass(s, width, height, 1, black);
    drew = draw();
  } finally {
    drawOnto(goal);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, goal);
  gl.viewport(0, 0, width, height);
  gl.disable(gl.SCISSOR_TEST);
  gl.disable(gl.BLEND);
  gl.useProgram(s.shift.program);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, sheet.texture);
  gl.uniform1i(s.shift.u("uSrc"), 0);
  // (its rows go up)
  gl.uniform2f(s.shift.u("uShift"), by.x, -by.y);
  gl.bindVertexArray(s.quad);
  gl.drawArrays(gl.TRIANGLES, 0, 6);
  gl.bindVertexArray(null);
  gl.enable(gl.BLEND);
  return drew;
}

/** Draws one of the two passes on its part of the canvas. False when there was nothing to draw. */
function drawPass(s: GLState, res: MapResources, opts: MapPassOptions, canvasT: Transform): boolean {
  const gl = s.gl;
  const mapData = window.mapData;
  const cuts = opts.cuts;
  let playerCutIndex = cuts.findIndex((c) => c.player);
  if (playerCutIndex === -1) playerCutIndex = cuts.length;
  const startSegment = opts.phase === "below" ? 0 : playerCutIndex + 1;
  const endSegment = opts.phase === "below" ? playerCutIndex : cuts.length;
  if (startSegment > endSegment) return false;

  const chunkPixelSize = mapData.chunkSize * mapData.tilewidth;
  const chunks: Array<{ key: string; data: any; x: number; y: number }> = [];
  for (const v of opts.visibleChunks) {
    const key = `${v.x}-${v.y}`;
    const data = mapData.loadedChunks.get(key);
    if (data) chunks.push({ key, data, x: v.x, y: v.y });
  }
  if (chunks.length === 0) return false;

  // Those kept round the screen for when the player walks there are not drawn yet. (Their shadows are: they reach onto it.)
  const onTarget = chunks.map((c) => reachesTarget(canvasT, c.x * chunkPixelSize, c.y * chunkPixelSize, c.data.width * res.tileWidth, c.data.height * res.tileHeight));

  const ySortZ = playerCutIndex < cuts.length ? cuts[playerCutIndex].key + 0.5 : null;
  if (opts.phase === "standing") return drawStandingLayers(s, res, opts, canvasT, chunks.filter((_, i) => onTarget[i]), ySortZ);

  const perChunkSegments: Array<Map<number, number[]>> = [];
  const perChunkYSort: number[][] = [];
  for (const c of chunks) {
    const layers: any[] = c.data.layers || [];
    const bySegment = new Map<number, number[]>();
    const ySorted: number[] = [];
    for (const i of sortedLayerIndices(layers)) {
      const layer = layers[i];
      if (opts.isLayerVisible && !opts.isLayerVisible(layer.name)) continue;
      const z = Number(layer.zIndex);
      if (z === ySortZ) {
        ySorted.push(i);
        continue;
      }
      const seg = segmentIndexForZ(z, cuts);
      if (seg < startSegment || seg > endSegment) continue;
      let list = bySegment.get(seg);
      if (!list) bySegment.set(seg, list = []);
      list.push(i);
    }
    perChunkSegments.push(bySegment);
    perChunkYSort.push(ySorted);
  }

  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  useTileProgram(s, res, canvasT, opts.clip);
  gl.uniform1i(s.tile.u("uOccluderCount"), packOccluders(opts.occluders));
  gl.uniform4fv(s.tile.u("uOccluders"), occluderBuffer);
  gl.uniform1fv(s.tile.u("uOccluderFeet"), occluderFeetBuffer);

  // Y-sorted layers, per chunk, at the given pass position.
  // Snow lies on the layers under the characters and on the layer sorted with them (drawn behind whoever stands in front
  // of it), never on the layers over them.
  const snow = Math.min(1, Math.max(0, opts.snow ?? 0));
  const groundSnow = opts.phase === "below" ? snow : 0;
  const drawYSorted = (mode: 1 | 2): boolean => {
    gl.uniform1f(s.tile.u("uSnow"), snow);
    let any = false;
    for (let ci = 0; ci < chunks.length; ci++) {
      if (perChunkYSort[ci].length === 0 || !onTarget[ci]) continue;
      const alpha = opts.chunkAlpha(chunks[ci].key);
      if (alpha <= 0) continue;
      drawYSortLayers(s, res, chunks[ci], perChunkYSort[ci], mode, alpha);
      any = true;
    }
    return any;
  };

  let drew = false;
  for (let segment = startSegment; segment <= endSegment; segment++) {
    if (opts.phase === "above" && segment === startSegment && drawYSorted(2)) drew = true;
    for (let ci = 0; ci < chunks.length; ci++) {
      const slices = perChunkSegments[ci].get(segment);
      if (!slices || slices.length === 0) continue;
      const c = chunks[ci];
      if (!onTarget[ci]) continue;
      const alpha = opts.chunkAlpha(c.key);
      if (alpha <= 0) continue;
      // (set for each draw: a shadow cut between them binds its own programs and then this one afresh)
      gl.uniform1f(s.tile.u("uSnow"), groundSnow);
      drawChunkSlices(s, c.data, c.x * chunkPixelSize, c.y * chunkPixelSize, res, slices, alpha, false);
      drew = true;
    }
    if (segment < cuts.length && cuts[segment].shadowZ !== null && opts.shadow) {
      renderShadowCut(s, res, opts, canvasT, cuts[segment].shadowZ as number, opts.shadow, chunks);
      drew = true;
    }
  }
  // Under characters: on top of everything else in the 'below' pass.
  if (opts.phase === "below" && drawYSorted(1)) drew = true;
  return drew;
}

export function renderMinimapMap(target: CanvasRenderingContext2D, worldLeft: number, worldTop: number,
  worldWidth: number, worldHeight: number, dx: number, dy: number, dw: number, dh: number,
  isLayerVisible: ((name: string) => boolean) | null): void {
  const s = getGL();
  const mapData = window.mapData;
  if (!s || !mapData) return;
  const res = getMapResources(s);
  if (!res) return;

  const width = Math.max(1, Math.ceil(worldWidth));
  const height = Math.max(1, Math.ceil(worldHeight));
  const chunkPixelSize = mapData.chunkSize * mapData.tilewidth;
  const clip = {
    minX: (mapData.minTileX ?? 0) * mapData.tilewidth,
    minY: (mapData.minTileY ?? 0) * mapData.tileheight,
    maxX: mapData.width * mapData.tilewidth,
    maxY: mapData.height * mapData.tileheight,
  };
  // (no larger than the canvas, which has the size of the screen when it is the game's)
  const k = isShared() ? Math.min(1, s.canvas.width / width, s.canvas.height / height) : 1;
  const w = Math.floor(width * k), h = Math.floor(height * k);
  const t: Transform = { scaleX: k, scaleY: k, translateX: -worldLeft * k, translateY: -worldTop * k, width: w, height: h, flipY: -1 };

  const seen = [...mapData.loadedChunks.values()].filter((chunk: any) => reachesTarget(t, chunk.chunkX * chunkPixelSize, chunk.chunkY * chunkPixelSize, chunk.width * mapData.tilewidth, chunk.height * mapData.tileheight));
  for (const chunk of seen) sendChunk(s, res, chunk);

  const gl = s.gl;
  aboveDrawn = null;
  beginCanvasPass(s, w, h);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  useTileProgram(s, res, t, clip);

  let drew = false;
  for (const chunk of seen) {
    const cx = chunk.chunkX * chunkPixelSize;
    const cy = chunk.chunkY * chunkPixelSize;
    const layers: any[] = chunk.layers || [];
    const slices: number[] = [];
    for (const i of sortedLayerIndices(layers)) {
      const layer = layers[i];
      if (isLayerVisible && !isLayerVisible(layer.name)) continue;
      slices.push(i);
    }
    drawChunkSlices(s, chunk, cx, cy, res, slices, 1, false);
    drew = drew || slices.length > 0;
  }

  gl.disable(gl.SCISSOR_TEST);
  if (drew) copyToTarget(s, target, w, h, dx, dy, dw * (width / worldWidth), dh * (height / worldHeight), false);
}
