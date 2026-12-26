import { clearLayer } from "./layerclear.js";
import { flickerAt } from "./particlelife.js";
import { lightCanvas, lightCtx as pageLightCtx, lightDodgeCanvas, lightDodgeCtx as pageDodgeCtx, lightLiftCanvas, lightLiftCtx } from "./ui.js";
import { getNightFactor, getAmbientLevel } from "./ambience.js";
import Cache from "./cache.js";
import { npcFadeOf } from "./npc.js";
import { particleBrightness } from "./particlesprites.js";
import { setGlowing, takeGlows, takeLights, takePaints, type GlowDraw, type ScenePaint } from "./glowqueue.js";
import { groundLight } from "./groundlight.js";
import { CELL, LightField } from "./lightfield.js";
import { spillPixels, exactGain } from "./spilllight.js";
import { castBySun, type CastLight } from "./castshadow.js";
import { setShadowScene } from "./charactershadow.js";
import { getShadowParams, SUN_SHADOW_ALPHA } from "./shadows.js";
import { worldContext } from "./gamecanvas.js";
import type { WorldContext } from "./glworld/context.js";
import { layGrain, smoothContext } from "./smoothcanvas.js";

const cache = Cache.getInstance();

/** Pixels from a light down to the ground it stands on, for the shadows it throws. */
const LIGHT_HANGS = 22;

/** The color that laid over the darkened ground as a color dodge gives back what the ambience took from each channel, less of
 *  those the light has little of. For the ambience there is now, in steps, so a dawn bakes few. */
function liftInk(color: string): [number, number, number] {
  const { r, gr, b } = parseColor(color), level = getAmbientLevel();
  const ink = (own: number, of: number): number => Math.min(250, (1 - level[of]!) * 256 * (0.12 + 0.88 * own / 255));
  return [ink(r, 0), ink(gr, 1), ink(b, 2)];
}

/** The light on the ground (lightfield.ts): the color it lays there, and the dark it lifts. Both fall off steeply enough that
 *  the middle stands out; what lifts the dark is the fuller one, as firelight is. */
const wash = new LightField(), lift = new LightField();
const WASH_PEAK = 0.85, WASH_STEEP = 4.5, LIFT_STEEP = 2.2;
const fieldCanvases = new Map<LightField, HTMLCanvasElement>();

/** A light on the ground this frame: how strongly it colors it, and how far it lifts the dark (0: not). */
type Thrown = { x: number; y: number; radius: number; wash: number; color: [number, number, number]; lift: number; ink: string };

/** A field is worked out this often (ms), not every frame: a flame wavers slower than that, and the light is kept where it is
 *  in the world while the view moves. Past the view by FIELD_MARGIN pixels, so a walk does not run out of it before then. */
const FIELD_MS = 32, FIELD_MARGIN = 48;
const fieldAt = new Map<LightField, number>();

/** Works a field out again when it is due, or no longer reaches over the view. */
function renewField(field: LightField, now: number, view: readonly [number, number, number, number], fill: () => void): void {
  const last = fieldAt.get(field) ?? -Infinity;
  if (now - last < FIELD_MS && field.covers(...view)) return;
  // (the two take turns, so no frame has to work out both)
  if (field === lift && fieldAt.get(wash) === now && now - last < FIELD_MS * 1.5 && field.covers(...view)) return;
  fieldAt.set(field, now);
  field.start(view[0] - FIELD_MARGIN, view[1] - FIELD_MARGIN, view[2] + FIELD_MARGIN, view[3] + FIELD_MARGIN);
  fill();
  paintField(field);
}

function paintField(field: LightField): void {
  field.finish();
  let canvas = fieldCanvases.get(field);
  if (!canvas) fieldCanvases.set(field, canvas = document.createElement("canvas"));
  if (canvas.width !== field.width) canvas.width = field.width;
  if (canvas.height !== field.height) canvas.height = field.height;
  canvas.getContext("2d")!.putImageData(new ImageData(field.pixels, field.width, field.height), 0, 0);
}

/** Draws a field over the view, on a context in world coordinates. */
function drawField(ctx: CanvasRenderingContext2D, field: LightField): void {
  const canvas = fieldCanvases.get(field);
  if (!canvas) return;
  ctx.imageSmoothingEnabled = true;
  ctx.globalAlpha = 1;
  ctx.drawImage(canvas, field.x * CELL, field.y * CELL, field.width * CELL, field.height * CELL);
}

/** The glowing particles, put together here before they are laid on the light canvas at once: that one keeps 16 bits a channel
 *  for its faint light, and hundreds of small pictures drawn straight onto it cost several times as much. */
let glowCanvas: HTMLCanvasElement | null = null;
/** The same for the large ones that something may cover. */
let fineCanvas: HTMLCanvasElement | null = null;
/** What covers the characters in this frame (undercovers.ts), as large as the game's canvas. */
let covers: HTMLCanvasElement | null = null;
export function coverGlows(by: HTMLCanvasElement | null): void {
  covers = by;
}

/** The same where WebGL draws the world: they are on its layer "covers". */
let worldCovers = false;
export function coverWorldGlows(by: boolean): void {
  worldCovers = by;
}

/** Which of the layers with light there are, where WebGL draws the world (glworld/layers.ts). They are kept until they are drawn anew. */
const lit = { dodge: false, lift: false, light: false };
export const litLayers = (): Readonly<typeof lit> => lit;

/** Draws glows on the layer that is drawn on, those on the local player on whole pixels as they are. */
function drawGlowsIn(world: WorldContext, glows: GlowDraw[], night: number): void {
  const on = world as unknown as CanvasRenderingContext2D;
  drawGlowsOn(on, glows.filter((g) => !g.own), night);
  world.still(() => drawGlowsOn(on, glows.filter((g) => g.own), night));
}

function drawGlows(ctx: CanvasRenderingContext2D, glows: GlowDraw[], night: number): void {
  const cut = covers;
  covers = null;
  const of = (shared: boolean, under: boolean) => glows.filter((g) => !!g.from === shared && !!(cut && g.under) === under);
  // (the large and faint ones need the 16 bits, and are few)
  drawGlowsOn(ctx, of(false, false), night);
  drawGlowsBy(glowCanvas ??= document.createElement("canvas"), false, ctx, of(true, false), night, null);
  drawGlowsBy(glowCanvas, false, ctx, of(true, true), night, cut);
  drawGlowsBy(fineCanvas ??= document.createElement("canvas"), true, ctx, of(false, true), night, cut);
}

/** Draws them on `canvas` first, takes away what `cut` covers, and lays the rest on the light at once. */
function drawGlowsBy(canvas: HTMLCanvasElement, fine: boolean, ctx: CanvasRenderingContext2D, glows: GlowDraw[], night: number, cut: HTMLCanvasElement | null): void {
  if (!glows.length) return;
  const { width, height } = ctx.canvas, on = fine ? smoothContext(canvas) : canvas.getContext("2d");
  if (!on) return;
  if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
  on.setTransform(1, 0, 0, 1, 0, 0);
  on.clearRect(0, 0, width, height);
  on.globalCompositeOperation = "lighter";
  drawGlowsOn(on, glows, night);
  if (cut) {
    on.setTransform(1, 0, 0, 1, 0, 0);
    on.globalAlpha = 1;
    on.globalCompositeOperation = "destination-out";
    on.drawImage(cut, 0, 0);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.drawImage(canvas, 0, 0);
}

function drawGlowsOn(ctx: CanvasRenderingContext2D, glows: GlowDraw[], night: number): void {
  let last: DOMMatrix | null = null;
  for (const g of glows) {
    if (g.m !== last) ctx.setTransform(last = g.m);
    ctx.globalAlpha = Math.min(1, g.a * night);
    if (g.from) ctx.drawImage(g.img, g.from.x, g.from.y, g.from.size, g.from.high ?? g.from.size, g.x, g.y, g.w, g.h);
    else ctx.drawImage(g.img, g.x, g.y, g.w, g.h);
  }
}

/** The lifted ground is drawn at this share of the screen's size: it is smooth. */
const LIFT_SCALE = 0.5;

function matchGameCanvas(game: HTMLCanvasElement, target: HTMLCanvasElement) {
  if (target.width !== game.width || target.height !== game.height) {
    target.width = game.width;
    target.height = game.height;
  }
  if (target.style.width !== game.style.width) target.style.width = game.style.width;
  if (target.style.height !== game.style.height) target.style.height = game.style.height;
}

function parseColor(color: string): { r: number; gr: number; b: number } {
  if (!color) return { r: 255, gr: 255, b: 255 };
  if (color[0] === "#") {
    const hex = color.slice(1);
    const full = hex.length === 3 ? hex.split("").map((c) => c + c).join("") : hex;
    const n = parseInt(full, 16);
    return { r: (n >> 16) & 0xff, gr: (n >> 8) & 0xff, b: n & 0xff };
  }
  const m = color.match(/rgba?\(([^)]+)\)/);
  if (m) {
    const parts = m[1].split(",").map((s) => parseFloat(s.trim()));
    return { r: parts[0] || 255, gr: parts[1] || 255, b: parts[2] || 255 };
  }
  return { r: 255, gr: 255, b: 255 };
}

interface Emissive { color: string; intensity: number; radius: number }
const GID_MASK = 0x1fffffff;
let emissiveFor: { tilesets: any[] | null; table: Map<number, Emissive> } = { tilesets: null, table: new Map() };
/** A chunk's emissive tiles: index in the chunk (y * width + x) -> what the tile gives off. */
const chunkEmissive = new WeakMap<object, Map<number, Emissive>>();
type SpillField = { amount: Float32Array; tint: Float32Array; from: (Emissive | null)[]; w: number; h: number };
type ChunkSpill = { neighbours: unknown[]; field: SpillField | null; level: string; light: HTMLCanvasElement | null };
const chunkSpill = new WeakMap<object, ChunkSpill>();
/** light canvas pixels per world pixel (the light is smooth: half resolution is plenty) */
const SPILL_SCALE = 0.5;
/** the light's colour at full tint: this much white mixed in, so lit tiles keep their own colours readable */
const SPILL_WHITE = 0.25;
/** tiles past the edge over which the light turns from white (the emissive tile's own daylight) to its colour */
const SPILL_TINT_TILES = 2;
const EMISSIVE_PEAK = 0.85;
/** the light on an emissive tile itself, 0..1 */
const ownLight = (e: Emissive) => Math.min(1, EMISSIVE_PEAK * e.intensity / 3);

/** Tiled colours are #AARRGGBB (or #RRGGBB); the light wants #RRGGBB. */
function tiledColor(v: unknown): string {
  const s = String(v ?? "#ffffff");
  return /^#[0-9a-f]{8}$/i.test(s) ? "#" + s.slice(3) : /^#[0-9a-f]{6}$/i.test(s) ? s : "#ffffff";
}

function emissiveTable(): Map<number, Emissive> {
  const tilesets = window.mapData?.tilesets ?? null;
  if (emissiveFor.tilesets === tilesets) return emissiveFor.table;
  const table = new Map<number, Emissive>();
  for (const ts of tilesets ?? []) {
    for (const t of ts?.tiles ?? []) {
      const props = new Map<string, any>((t.properties ?? []).map((p: any) => [String(p.name).toLowerCase(), p.value]));
      const intensity = Number(props.get("emissive_intensity")) || 0;
      if (intensity <= 0) continue;
      table.set(Number(ts.firstgid) + Number(t.id), { color: tiledColor(props.get("emissive_color")), intensity, radius: Number(props.get("emissive_radius")) || 48 });
    }
  }
  emissiveFor = { tilesets, table };
  return table;
}

function chunkLayers(chunk: any): any[] {
  return (chunk.layers ?? []).filter((l: any) => l?.data && !/collision|nopvp/i.test(String(l.name ?? "")));
}

/** A chunk's first tile (x, y). Chunks from the asset server carry only chunkX / chunkY (no startX / startY). */
function chunkOrigin(chunk: any): { x: number; y: number } {
  const size = Number(window.mapData?.chunkSize) || Number(chunk.width) || 0;
  return {
    x: Number.isFinite(Number(chunk.startX)) ? Number(chunk.startX) : Number(chunk.chunkX) * size,
    y: Number.isFinite(Number(chunk.startY)) ? Number(chunk.startY) : Number(chunk.chunkY) * size,
  };
}

function emissiveOf(chunk: any, table: Map<number, Emissive>): Map<number, Emissive> {
  const hit = chunkEmissive.get(chunk);
  if (hit) return hit;
  const out = new Map<number, Emissive>();
  for (const l of chunkLayers(chunk)) for (let k = 0; k < l.data.length; k++) {
    const e = l.data[k] ? table.get(l.data[k] & GID_MASK) : undefined;
    if (e && (!out.has(k) || e.intensity > out.get(k)!.intensity)) out.set(k, e);
  }
  chunkEmissive.set(chunk, out);
  return out;
}

/** The chunk and its 8 neighbours (row by row, the chunk in the middle), undefined where none is loaded. */
function neighboursOf(chunk: any): unknown[] {
  const size = Number(window.mapData?.chunkSize) || Number(chunk.width) || 1, o = chunkOrigin(chunk);
  const cx = Number.isFinite(Number(chunk.chunkX)) ? Number(chunk.chunkX) : Math.floor(o.x / size);
  const cy = Number.isFinite(Number(chunk.chunkY)) ? Number(chunk.chunkY) : Math.floor(o.y / size);
  const out: unknown[] = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    out.push(dx || dy ? window.mapData?.loadedChunks?.get(`${cx + dx}-${cy + dy}`) : chunk);
  }
  return out;
}

function spillField(chunk: any, neighbours: unknown[], table: Map<number, Emissive>, tw: number): SpillField | null {
  const w = Number(chunk.width) || 0, h = Number(chunk.height) || 0, o = chunkOrigin(chunk);
  let reach = 0;
  for (const e of table.values()) if (e.radius > reach) reach = e.radius;
  const P = Math.ceil(reach / tw) + 1, gw = w + 2 * P, gh = h + 2 * P;
  const dist = new Float32Array(gw * gh).fill(Infinity), src: (Emissive | null)[] = new Array(gw * gh).fill(null);
  let any = false;
  for (const nb of neighbours as any[]) {
    if (!nb) continue;
    const no = chunkOrigin(nb), nw = Number(nb.width) || w, ox = no.x - o.x + P, oy = no.y - o.y + P;
    for (const [k, e] of emissiveOf(nb, table)) {
      const x = ox + (k % nw), y = oy + ((k / nw) | 0);
      if (x < 0 || y < 0 || x >= gw || y >= gh) continue;
      dist[y * gw + x] = 0; src[y * gw + x] = e; any = true;
    }
  }
  if (!any) return null;
  // distances in tiles (8 neighbours, diagonal 1.414: close to round), each tile lit by its nearest emissive tile
  const relax = (i: number, j: number, c: number) => { if (dist[j]! + c < dist[i]!) { dist[i] = dist[j]! + c; src[i] = src[j]!; } };
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    const i = y * gw + x;
    if (x > 0) relax(i, i - 1, 1);
    if (y > 0) { relax(i, i - gw, 1); if (x > 0) relax(i, i - gw - 1, 1.414); if (x < gw - 1) relax(i, i - gw + 1, 1.414); }
  }
  for (let y = gh - 1; y >= 0; y--) for (let x = gw - 1; x >= 0; x--) {
    const i = y * gw + x;
    if (x < gw - 1) relax(i, i + 1, 1);
    if (y < gh - 1) { relax(i, i + gw, 1); if (x < gw - 1) relax(i, i + gw + 1, 1.414); if (x > 0) relax(i, i + gw - 1, 1.414); }
  }
  const fw = w + 2, fh = h + 2, amount = new Float32Array(fw * fh), tint = new Float32Array(fw * fh), from: (Emissive | null)[] = new Array(fw * fh).fill(null);
  let lit = false;
  for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
    const gi = (y - 1 + P) * gw + (x - 1 + P), e = src[gi], fi = y * fw + x;
    if (!e) continue;
    // distance from the emissive tile's edge to this tile's middle (the field is sampled at tile middles)
    const d = Math.max(0, dist[gi]! - 0.5), f = dist[gi] === 0 ? 1 : Math.max(0, 1 - d / Math.max(1, e.radius / tw));
    if (f <= 0) continue;
    amount[fi] = f * f * ownLight(e);
    tint[fi] = dist[gi] === 0 ? 0 : Math.min(1, d / SPILL_TINT_TILES);
    from[fi] = e;
    lit = true;
  }
  return lit ? { amount, tint, from, w: fw, h: fh } : null;
}

function spillCanvas(field: SpillField, level: [number, number, number], tw: number, th: number): HTMLCanvasElement {
  const { w, h } = field, texels = new Float32Array(w * h * 4);
  const A = level.map((v) => Math.max(0.05, Math.min(0.95, v)));
  const exact = new Map<Emissive, number[]>();
  for (let i = 0; i < w * h; i++) {
    const e = field.from[i], amount = field.amount[i]!;
    if (!e || amount <= 0) continue;
    let fit = exact.get(e);
    if (!fit) {
      fit = A.map((a) => { const own = ownLight(e) * (1 - a) / a; return (exactGain(1 + own) - 1) / own; });
      exact.set(e, fit);
    }
    const n = parseInt(e.color.slice(1), 16), col = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    for (let k = 0; k < 3; k++) {
      const full = SPILL_WHITE + (1 - SPILL_WHITE) * (col[k]! / 255), tint = 1 + (full - 1) * field.tint[i]!;
      // colour-dodge: backdrop / (1 - c); blended at alpha a the gain is 1 + a * c / (1 - c), so c / (1 - c) = G
      const G = (1 - A[k]!) * tint / A[k]! * fit[k]!;
      texels[i * 4 + k] = amount * G / (1 + G);
    }
    texels[i * 4 + 3] = amount;
  }
  const s = SPILL_SCALE, out = document.createElement("canvas");
  out.width = Math.ceil(w * tw * s); out.height = Math.ceil(h * th * s);
  const px = new ImageData(out.width, out.height);
  px.data.set(spillPixels(texels, w, h, out.width, out.height));
  out.getContext("2d")!.putImageData(px, 0, 0);
  return out;
}

function spillOf(chunk: any, table: Map<number, Emissive>, tw: number, th: number, level: [number, number, number]): HTMLCanvasElement | null {
  const neighbours = neighboursOf(chunk), key = level.map((v) => Math.round(v * 64)).join(",");
  let hit = chunkSpill.get(chunk);
  if (!hit || hit.neighbours.some((n, i) => n !== neighbours[i])) {
    hit = { neighbours, field: spillField(chunk, neighbours, table, tw), level: "", light: null };
    chunkSpill.set(chunk, hit);
  }
  if (hit.field && hit.level !== key) { hit.light = spillCanvas(hit.field, level, tw, th); hit.level = key; }
  return hit.field ? hit.light : null;
}

let lastFrame = { spillDrawn: 0, glowsQueued: 0, particlesDrawn: 0 };
const lightLayers = { spill: true, npcWash: true, particles: true };
(window as any).__lightLayers = lightLayers;
// Console diagnostic: window.__lightDebug() -> what the light layer sees right now.
(window as any).__lightDebug = () => {
  const table = emissiveTable(), tw = window.mapData?.tilewidth || 16, th = window.mapData?.tileheight || 16;
  let chunks = 0, spillChunks = 0;
  for (const chunk of window.mapData?.loadedChunks?.values?.() ?? []) {
    chunks++;
    if (spillOf(chunk, table, tw, th, getAmbientLevel())) spillChunks++;
  }
  const tilesets = (window.mapData?.tilesets ?? []).map((t: any) => ({ image: t.image, firstgid: t.firstgid, tilesWithProperties: (t.tiles ?? []).length }));
  return { version: 5, lastFrame, spillChunks, map: window.mapData?.name, night: getNightFactor(), ambientLevel: getAmbientLevel(), emissiveTiles: table.size, loadedChunks: chunks, tilesets, lightCanvas: { w: lightCanvas.width, h: lightCanvas.height, css: lightCanvas.style.width } };
};

/** Readies the canvas of lifted ground for a frame: black, which leaves the scene as it is, in world coordinates. */
function startLift(game: HTMLCanvasElement, base: DOMMatrix, offsetX: number, offsetY: number): void {
  const width = Math.ceil(game.width * LIFT_SCALE), height = Math.ceil(game.height * LIFT_SCALE), ctx = lightLiftCtx!;
  if (lightLiftCanvas.width !== width || lightLiftCanvas.height !== height) { lightLiftCanvas.width = width; lightLiftCanvas.height = height; }
  if (lightLiftCanvas.style.width !== game.style.width) lightLiftCanvas.style.width = game.style.width;
  if (lightLiftCanvas.style.height !== game.style.height) lightLiftCanvas.style.height = game.style.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, width, height);
  ctx.setTransform(new DOMMatrix([width / game.width, 0, 0, height / game.height, 0, 0]).multiply(base));
  ctx.translate(offsetX, offsetY);
}

function drawPaints(ctx: CanvasRenderingContext2D, paints: ScenePaint[], night: number): void {
  ctx.globalCompositeOperation = "source-over";
  for (const p of paints) {
    ctx.setTransform(p.m);
    ctx.globalAlpha = Math.min(1, night * 1.5); // (a storm counts as half a night, and is nearly as dark)
    p.paint(ctx);
  }
  ctx.globalAlpha = 1;
}

export function renderLightMap(game: HTMLCanvasElement, base: DOMMatrix, offsetX: number, offsetY: number) {
  // this frame's glowing particle draws, taken (emptied) even when the night is off so the queue never grows
  const glows = takeGlows(), lights = takeLights(), paints = takePaints();
  // (WebGL has layers of its own for them, all drawn on with the one context)
  const world = worldContext(), drawn = world as unknown as CanvasRenderingContext2D | null;
  const lightCtx = drawn ?? pageLightCtx, lightDodgeCtx = drawn ?? pageDodgeCtx;
  if (!lightCtx) return;

  const night = getNightFactor();
  setGlowing(night >= 0.01);
  if (world) lit.dodge = lit.lift = lit.light = false;
  else {
    matchGameCanvas(game, lightCanvas);
    // (by day nothing is drawn on them, and they leave the page)
    clearLayer(lightCtx);
    if (lightDodgeCtx) {
      matchGameCanvas(game, lightDodgeCanvas);
      clearLayer(lightDodgeCtx);
    }
  }

  const casting: CastLight[] = [];
  setShadowScene({ lights: casting, night, sun: castBySun(getShadowParams(), SUN_SHADOW_ALPHA) });
  if (!world && lightLiftCanvas && night < 0.01) lightLiftCanvas.style.display = "none";
  if (night < 0.01) { if (world) worldCovers = false; return; }

  // world coordinates, as the game canvas draws them: its base transform, then the camera offset
  const place = (ctx: CanvasRenderingContext2D) => {
    ctx.setTransform(base);
    ctx.translate(offsetX, offsetY);
  };
  if (world) world.save();
  else {
    place(lightCtx);
    lightCtx.globalCompositeOperation = "lighter";
  }

  // the visible world rectangle (the base transform may zoom), for culling
  const inv = base.inverse();
  const tl = inv.transformPoint(new DOMPoint(0, 0)), br = inv.transformPoint(new DOMPoint(game.width, game.height));
  const viewL = tl.x - offsetX, viewT = tl.y - offsetY, viewR = br.x - offsetX, viewB = br.y - offsetY;

  let spillDrawn = 0;
  const table = emissiveTable();
  const spills = !!lightDodgeCtx && lightLayers.spill && table.size > 0 && !!window.mapData?.loadedChunks;
  if (world && (spills || lights.length)) {
    world.onto("dodge", true);
    world.globalCompositeOperation = "source-over";
  }
  if (lightDodgeCtx && spills) {
    place(lightDodgeCtx);
    lightDodgeCtx.imageSmoothingEnabled = true;
    lightDodgeCtx.globalAlpha = 1; // the field is computed for the ambience level: no night scaling on top
    const tw = window.mapData.tilewidth || 16, th = window.mapData.tileheight || 16, level = getAmbientLevel(), s = SPILL_SCALE;
    for (const chunk of window.mapData.loadedChunks.values()) {
      const o = chunkOrigin(chunk), cx0 = o.x * tw, cy0 = o.y * th, cx1 = cx0 + chunk.width * tw, cy1 = cy0 + chunk.height * th;
      if (cx1 < viewL || cx0 > viewR || cy1 < viewT || cy0 > viewB) continue;
      const light = spillOf(chunk, table, tw, th, level);
      if (!light) continue;
      lightDodgeCtx.drawImage(light, tw * s, th * s, chunk.width * tw * s, chunk.height * th * s, cx0, cy0, chunk.width * tw, chunk.height * th);
      spillDrawn++;
    }
  }

  // queued light (dungeon portals): its colours are worked out for the ambience level, so no night scaling
  if (lightDodgeCtx && lights.length) {
    lightDodgeCtx.globalCompositeOperation = "lighten";
    for (const l of lights) {
      lightDodgeCtx.setTransform(l.m);
      lightDodgeCtx.globalAlpha = Math.min(1, l.a);
      lightDodgeCtx.drawImage(l.img, l.x, l.y, l.w, l.h);
    }
    lightDodgeCtx.globalCompositeOperation = "source-over";
    lightDodgeCtx.globalAlpha = 1;
  }

  lit.dodge = spillDrawn > 0 || lights.length > 0;
  lastFrame = { spillDrawn, glowsQueued: glows.length, particlesDrawn: 0 };

  const sources: Array<{ src: any; offX: number; offY: number }> = [];
  for (const npc of cache.npcs) if (!npc.away) sources.push({ src: npc, offX: 16, offY: 24 });

  const now = performance.now();
  const thrown: Thrown[] = [];
  if (lightLayers.npcWash) for (const { src, offX, offY } of sources) {
    if (!src.particles || !src.position) continue;

    let best: any = null, light: ReturnType<typeof groundLight> = null;
    for (const particle of src.particles) {
      const glow = particle.glow_intensity || 0;
      if (glow <= 0 || now - (src.particlesLitAt?.[particle.name || ""] ?? -1e9) > 250) continue;
      // (a torch's flame glows the most but is too small to light the ground: its light does)
      const thrown = groundLight(particle, particleBrightness(particle));
      if (thrown && (!best || glow > (best.glow_intensity || 0))) { best = particle; light = thrown; }
    }
    if (!light) continue;

    const waver = best.flicker > 0 ? flickerAt(Number(src.id) || 0, now / 1000, best.flicker) : null;

    const sx = src.position.x + offX + (waver?.x ?? 0) * 3;
    const sy = src.position.y + offY + (waver?.y ?? 0) * 2;

    const radius = light.radius * (waver ? 0.92 + 0.08 * waver.level : 1);
    // (an NPC's light fades in with it, npc.ts)
    const shown = npcFadeOf(src, now) * (waver?.level ?? 1);
    // (light that lifts the dark is strong enough to color the ground too)
    const intensity = Math.min(1, Math.max(light.strength, 0.4 * (best.ground_light || 0))) * night * shown;
    if (intensity <= 0.001) continue;

    if (sx + radius < viewL || sx - radius > viewR ||
        sy + radius < viewT || sy - radius > viewB) continue;

    // (it stands on the ground some way under where it burns)
    casting.push({ x: src.position.x + offX, y: src.position.y + offY + LIGHT_HANGS, reach: radius, power: Math.min(1, Math.max(best.ground_light || 0, light.strength) * night * shown) });

    const { r, gr, b } = parseColor(best.color || "#ffffff");
    // Its light on the ground: the dark is lifted, so the ground's own colors come back, warmed by the light's.
    thrown.push({ x: sx, y: sy, radius, wash: WASH_PEAK * intensity, color: [r, gr, b], lift: best.ground_light > 0 ? best.ground_light * shown : 0, ink: best.color || "#ffffff" });
  }
  const view = [viewL, viewT, viewR, viewB] as const, lifted = !!lightLiftCtx && thrown.some((t) => t.lift > 0);
  const fillWash = () => { for (const t of thrown) wash.add(t.x, t.y, t.radius, t.wash, t.color, WASH_STEEP); };
  const fillLift = () => { for (const t of thrown) if (t.lift > 0) lift.add(t.x, t.y, t.radius, t.lift, liftInk(t.ink), LIFT_STEEP); };
  if (world) {
    const cut = worldCovers;
    worldCovers = false;
    if (lifted) {
      world.onto("lift", true);
      world.globalCompositeOperation = "source-over";
      renewField(lift, now, view, fillLift);
      place(lightCtx);
      drawField(lightCtx, lift);
    }
    world.onto("light", true);
    world.imageSmoothingEnabled = true;
    world.globalCompositeOperation = "lighter";
    if (cut && lightLayers.particles) {
      // (first those that something may cover, less what covers them)
      drawGlowsIn(world, glows.filter((g) => g.under), night);
      world.lay("covers", "destination-out");
    }
    if (thrown.length) {
      renewField(wash, now, view, fillWash);
      place(lightCtx);
      drawField(lightCtx, wash);
    }
    if (lightLayers.particles) {
      drawGlowsIn(world, cut ? glows.filter((g) => !g.under) : glows, night);
      lastFrame.particlesDrawn = glows.length;
    }
    drawPaints(lightCtx, paints, night);
    lit.lift = lifted;
    lit.light = thrown.length + glows.length + paints.length > 0;
    world.restore();
    world.onto("scene");
    return;
  }
  if (thrown.length) {
    renewField(wash, now, view, fillWash);
    drawField(lightCtx, wash);
  }
  if (lifted) {
    renewField(lift, now, view, fillLift);
    startLift(game, base, offsetX, offsetY);
    drawField(lightLiftCtx!, lift);
  }
  lightCtx.globalCompositeOperation = "lighter";
  if (lightLiftCanvas) lightLiftCanvas.style.display = lifted ? "" : "none";

  if (lightLayers.particles) {
    drawGlows(lightCtx, glows, night);
    lastFrame.particlesDrawn = glows.length;
  }

  drawPaints(lightCtx, paints, night);

  layGrain(lightCtx, 1 / 255, "all");
  if (lifted) layGrain(lightLiftCtx!, 0.06, "lit");
}
