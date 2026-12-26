import { isTouchScreen } from "./touchscreen.js";
import { frameSize } from "./cutsceneframe.js";

/** How far out and how close the player can zoom, as times the world's normal size (the game settings; touch screens, which are
 *  small, have a farthest of their own). Until the server sends them: everything from normal size to three times closer. */
let limits = { farthest: 1, farthestTouch: 1, closest: 3 }, limitsKnown = false;
/** Wheel movement (pixels) that makes one step: a mouse notch is 50 to 120, a touchpad pinch sends many small ones. */
const WHEEL_STEP = 50;
/** Seconds the view takes to settle most of the way on a new level. */
const EASE = 0.09;
const STORE_KEY = "worldZoom";


/** The tile editor has its own camera and hit tests, worked out for no zoom of the player's: it shows the world unzoomed. */
const editing = () => !!(window as any).tileEditor?.isActive;

/** Device pixels to a CSS pixel on the game canvas: capped at 2 on touch screens (events.ts resizeGameCanvas). */
export function canvasDpr(): number {
  const raw = window.devicePixelRatio || 1;
  return isTouchScreen() ? Math.min(raw, 2) : raw;
}

/** Every zoom from the farthest to the closest that puts a whole number of screen pixels to a pixel of the art, and no other:
 *  between them some pixels of the art come out wider than their neighbors. A limit that is none itself lets the next one in
 *  be the farthest. */
function levels(): number[] {
  const perArtPixel = canvasDpr() * (isTouchScreen() ? 0.85 : 1), farthest = isTouchScreen() ? limits.farthestTouch : limits.farthest;
  const first = Math.max(1, Math.ceil(farthest * perArtPixel - 1e-6));
  const out = [first / perArtPixel];
  for (let n = first + 1; n / perArtPixel <= limits.closest + 1e-6; n++) out.push(n / perArtPixel);
  return out;
}

/** The level nearest a zoom. */
function nearestLevel(z: number): number {
  const all = levels();
  return all.reduce((best, l) => (Math.abs(l - z) < Math.abs(best - z) ? l : best), all[0]!);
}

/** The zoom limits the server sends. The view goes to the nearest level they leave: at once as the game loads, else easing. */
export function setZoomLimits(given: { farthest?: unknown; farthestTouch?: unknown; closest?: unknown } | null | undefined): void {
  if (!given) return;
  const of = (value: unknown, otherwise: number) => { const n = Number(value); return Number.isFinite(n) && n >= 1 ? n : otherwise; };
  limits = { farthest: of(given.farthest, limits.farthest), farthestTouch: of(given.farthestTouch, limits.farthestTouch), closest: of(given.closest, limits.closest) };
  target = nearestLevel(target);
  if (!limitsKnown) shown = target;
  limitsKnown = true;
}

function readStored(): number {
  try {
    const z = Number(localStorage.getItem(STORE_KEY));
    return Number.isFinite(z) && z > 0 ? nearestLevel(z) : 1;
  } catch {
    return 1;
  }
}

/** The level asked for, and the one shown now, which eases towards it. */
let target = readStored();
let shown = target;
let lastStep = 0;
let wheelRest = 0;
/** The screen density the levels were last worked out for: another screen (a window moved) has levels of its own. */
let levelsFor = canvasDpr();

/** The zoom a cutscene's camera holds the view at (cutscene.ts), null when it has none. */
let cinematic: number | null = null;
export function setCinematicZoom(zoom: number | null): void {
  cinematic = zoom;
}

/** The player's zoom as shown now (1 in the tile editor), or a cutscene's. */
export function userZoom(): number {
  if (cinematic !== null) return cinematic;
  return editing() ? 1 : shown;
}

/** The whole zoom of the world on the screen: the touch screens' 0.85, times the player's. */
export function worldZoom(): number {
  return (isTouchScreen() ? 0.85 : 1) * userZoom();
}

/** The width and height of the screen in CSS pixels, as the game canvas is laid out. */
function screenSize(): { w: number; h: number } {
  const canvas = document.getElementById("game") as HTMLCanvasElement | null;
  const dpr = canvasDpr();
  return {
    w: (canvas?.width ? canvas.width / dpr : 0) || window.innerWidth,
    h: (canvas?.height ? canvas.height / dpr : 0) || window.innerHeight,
  };
}

/** The most of the world the screen can show, in world pixels: at normal size (times the touch screens' 0.85), which the tile
 *  editor and cutscenes show whatever the player's farthest zoom is.
 *  The server sends creatures out past it (VIEW_SIZE). */
export function widestView(): { w: number; h: number } {
  const z = isTouchScreen() ? 0.85 : 1;
  return { w: Math.ceil(window.innerWidth / z), h: Math.ceil(window.innerHeight / z) };
}

export function viewWidth(): number {
  return window.innerWidth / userZoom();
}
export function viewHeight(): number {
  return window.innerHeight / userZoom();
}

/** A map narrower than the view is drawn centred sideways: how far it is moved, in world pixels. */
export function mapCenterOffsetX(): number {
  const md = (window as any).mapData;
  const mapWidth = md ? Number(md.width) * Number(md.tilewidth) : 0;
  const view = viewWidth();
  return mapWidth > 0 && mapWidth < view ? (view - mapWidth) / 2 : 0;
}

/** A world position put on a whole screen pixel, so the world does not shimmer as the camera moves. Not while the
 *  player's zoom eases: a map's edge the camera keeps in place (above the hotbar) would flick between two rows of
 *  pixels each frame. */
export function snapWorld(v: number): number {
  const z = snappedPixels();
  return z > 0 ? Math.round(v * z) / z : v;
}

/** Screen pixels to a world px where the world is put on whole ones (snapWorld), 0 while it is not. */
export function snappedPixels(): number {
  return cinematic === null && !editing() && shown !== target ? 0 : canvasDpr() * worldZoom();
}

/** Where the world is moved to for a camera there. The camera is put on a pixel by itself, as whoever it follows is (player.ts
 *  show): they stay on one pixel of the screen, where the two rounded as one flicked between two as they walked. */
export function worldOffset(camX: number, camY: number): { x: number; y: number } {
  return {
    x: snapWorld(window.innerWidth / 2 + mapCenterOffsetX()) - snapWorld(camX),
    y: snapWorld(window.innerHeight / 2) - snapWorld(camY),
  };
}

/** How much of a screen pixel the world is from where worldOffset puts it, to the right and down: between pixels it is this much
 *  further on. Put on whole ones alone, a walk goes 2, 2, 2 and then 3 pixels, a dozen jerks a second. To a side the camera has
 *  not gone for a moment it is none: a world that stands still is as sharp as its art. */
export function betweenPixels(camX: number, camY: number, now: number): { x: number; y: number } {
  const z = snappedPixels();
  return { x: partOf(gone.x, camX, z, now), y: partOf(gone.y, camY, z, now) };
}

/** After this long in one place the camera stands still. */
const STILL_MS = 100;
/** Where the camera last was to each side, and since when. */
const gone = { x: { at: NaN, since: -Infinity }, y: { at: NaN, since: -Infinity } };

function partOf(last: { at: number; since: number }, at: number, z: number, now: number): number {
  if (at !== last.at) {
    // (the first place it is seen at is not a step)
    last.since = Number.isNaN(last.at) ? -Infinity : now;
    last.at = at;
  }
  if (!(z > 0) || now - last.since >= STILL_MS) return 0;
  const by = (snapWorld(at) - at) * z;
  return Math.abs(by) < 0.004 ? 0 : by;
}

/** Eases the shown zoom towards the one asked for, once a frame: done before the camera is placed (renderer.ts), so the
 *  camera is placed for the zoom the frame is drawn at. Again at the same time it changes nothing. */
export function stepWorldZoom(now = performance.now()): void {
  // (a recording's frame has a density of its own, which is no new screen: the player's zoom is theirs to come back to)
  if (!frameSize() && canvasDpr() !== levelsFor) {
    levelsFor = canvasDpr();
    target = nearestLevel(target);
  }
  // (two fingers on the world hold it where they are)
  if (shown !== target && !pinch) {
    const dt = lastStep ? Math.min(0.1, Math.max(0, now - lastStep) / 1000) : 0;
    shown += (target - shown) * (1 - Math.exp(-dt / EASE));
    if (Math.abs(target - shown) < 0.002) shown = target;
  }
  lastStep = now;
}

export function applyWorldTransform(ctx: CanvasRenderingContext2D, now = performance.now()): void {
  stepWorldZoom(now);
  const dpr = canvasDpr();
  const z = worldZoom();
  const { w, h } = screenSize();
  // (on whole device pixels: half a pixel, as an odd height gives at 2x, puts every world pixel's edge on a pixel's centre)
  ctx.setTransform(dpr * z, 0, 0, dpr * z, Math.round((dpr * w * (1 - z)) / 2), Math.round((dpr * h * (1 - z)) / 2));
}

/** A world position on the screen, in CSS pixels from the game canvas's top left (the window's: it fills it). */
export function worldToScreen(worldX: number, worldY: number): { x: number; y: number } {
  const camX = Number((window as any).cameraX) || 0, camY = Number((window as any).cameraY) || 0;
  const { w, h } = screenSize();
  const z = worldZoom();
  const o = worldOffset(camX, camY);
  return { x: w / 2 + z * (worldX + o.x - w / 2), y: h / 2 + z * (worldY + o.y - h / 2) };
}

export function unzoomAbout(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  const k = 1 / userZoom();
  ctx.translate(x, y);
  ctx.scale(k, k);
  ctx.translate(-x, -y);
}

/** The world position under a point of the screen, in CSS pixels from the game canvas's top left. */
export function screenToWorld(screenX: number, screenY: number): { x: number; y: number } {
  const camX = Number((window as any).cameraX) || 0, camY = Number((window as any).cameraY) || 0;
  const { w, h } = screenSize();
  const z = worldZoom();
  const o = worldOffset(camX, camY);
  return { x: (screenX - w / 2) / z + w / 2 - o.x, y: (screenY - h / 2) / z + h / 2 - o.y };
}

/** The world position under a mouse or touch event's point. */
export function eventToWorld(event: { clientX: number; clientY: number }): { x: number; y: number } {
  const canvas = document.getElementById("game") as HTMLCanvasElement | null;
  const rect = canvas?.getBoundingClientRect();
  return screenToWorld(event.clientX - (rect?.left ?? 0), event.clientY - (rect?.top ?? 0));
}

function setZoom(z: number): void {
  const next = nearestLevel(z);
  if (next === target) return;
  target = next;
  try { localStorage.setItem(STORE_KEY, String(next)); } catch { /* only for this visit */ }
}

/** One level in (+1) or out (-1) from the one asked for. */
function step(direction: 1 | -1): void {
  const all = levels();
  const at = all.findIndex((l) => Math.abs(l - target) < 0.001);
  const i = at >= 0 ? at : all.findIndex((l) => l > target) - (direction > 0 ? 1 : 0);
  setZoom(all[Math.min(all.length - 1, Math.max(0, i + direction))]!);
}

/** Two fingers on the world: how far apart they were as they came down, and the zoom shown then. */
let pinch: { apart: number; from: number } | null = null, pinchedAt = -Infinity;
/** Past this much closer or further apart, letting go takes the zoom at least one level on. */
const PINCH_STEP = 1.12;

/** Two fingers zoom, or did a moment ago: what they do as they are lifted is no tap. */
export const pinching = (now = performance.now()): boolean => pinch !== null || now - pinchedAt < 350;

function onPinch(event: TouchEvent): void {
  // (only fingers on the world itself: the other may be on the joystick)
  const on = Array.from(event.touches).filter((touch) => (touch.target as HTMLElement)?.id === "game");
  if (on.length !== 2 || editing() || cinematic !== null) {
    if (!pinch) return;
    const { from } = pinch, by = shown / from, was = nearestLevel(from);
    pinch = null;
    pinchedAt = performance.now();
    // the nearest level there is, at which the art is sharp: it eases to it
    if (nearestLevel(shown) !== was || (by < PINCH_STEP && by > 1 / PINCH_STEP)) return setZoom(shown);
    target = was;
    return step(by > 1 ? 1 : -1);
  }
  const apart = Math.max(24, Math.hypot(on[0]!.clientX - on[1]!.clientX, on[0]!.clientY - on[1]!.clientY));
  if (!pinch || event.type === "touchstart") {
    pinch = { apart, from: shown };
    return;
  }
  const all = levels();
  shown = Math.min(all[all.length - 1]!, Math.max(all[0]!, pinch.from * (apart / pinch.apart)));
}

/** Two fingers on a touch screen, Ctrl + wheel and Ctrl + plus, minus and 0 on the game page. The browser's own page zoom stays off for them. */
export function installWorldZoom(): void {
  for (const type of ["touchstart", "touchmove", "touchend", "touchcancel"] as const) window.addEventListener(type, onPinch, { passive: true });
  window.addEventListener("wheel", (event) => {
    if (!event.ctrlKey) return;
    // the page itself never zooms
    event.preventDefault();
    if (editing()) return;
    const delta = event.deltaMode === 1 ? event.deltaY * 40 : event.deltaY;
    if (Math.abs(delta) >= WHEEL_STEP) {
      wheelRest = 0;
      step(delta < 0 ? 1 : -1);
      return;
    }
    wheelRest += delta;
    if (Math.abs(wheelRest) >= WHEEL_STEP) {
      step(wheelRest < 0 ? 1 : -1);
      wheelRest = 0;
    }
  }, { passive: false });
  window.addEventListener("keydown", (event) => {
    if (!event.ctrlKey || event.altKey || event.metaKey) return;
    const k = event.key;
    if (k !== "+" && k !== "=" && k !== "-" && k !== "_" && k !== "0") return;
    event.preventDefault();
    if (editing()) return;
    if (k === "0") setZoom(levels()[0]!);
    else step(k === "-" || k === "_" ? -1 : 1);
  });
}
