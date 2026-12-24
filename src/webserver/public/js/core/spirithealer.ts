// The Spirit Healer: a ghost NPC at the centre of the graveyard a ghost's spirit was sent to, shown to that ghost only.
// Talking to it (a click) offers resurrection there; the server allows it only within reach of this one (spiritHealerFor).

import { NAME_OUTLINE, inScreenPixels, nameFont, nameLine, UNDER_FEET } from "./namesize.js";
import { worldZoom } from "./worldzoom.js";
import { healerName } from "./gamelooks.js";
import { npcImage } from "./images.js";
import { getVisibleLayersSorted, initializeLayeredAnimation, updateLayeredAnimation } from "./layeredAnimation.js";
import { drawCharacterShadow } from "./charactershadow.js";

// It floats as a player's ghost does (player.ts): lifted, bobbing, on its own slower beat.
const FLOAT_BASE = 6;
const FLOAT_BOB = 4;
const FLOAT_PERIOD_MS = 3000;

let spot: { map: string; x: number; y: number } | null = null;

// The body and head it wears (game settings), as an NPC's spriteLayers; null draws the default NPC image.
let spriteKey = "";
let anim: any = null;
let animLoad = 0;
let animAt = 0;

function wear(sprite: any): void {
  const layers = sprite && (sprite.body || sprite.head) ? sprite : null;
  const key = layers ? `${layers.body?.name ?? ""}|${layers.head?.name ?? ""}` : "";
  if (key === spriteKey) return;
  spriteKey = key;
  anim = null;
  const load = ++animLoad;
  if (!layers) return;
  initializeLayeredAnimation(null, layers.body || null, layers.head || null, null, null, null, null, null, null, null, null, "idle_down")
    .then((made) => { if (load === animLoad) { anim = made; animAt = performance.now(); } })
    .catch((e) => console.error("Error loading the Spirit Healer's sprite:", e));
}

const mapNameOf = (name: unknown): string => String(name ?? "").replace(/\.json$/, "");

/** Where this ghost's Spirit Healer stands, as the server says; null when there is none (alive, or not known). */
export function setSpiritHealer(at: { map?: unknown; x?: unknown; y?: unknown; sprite?: unknown } | null | undefined): void {
  const x = Number(at?.x);
  const y = Number(at?.y);
  spot = at && Number.isFinite(x) && Number.isFinite(y) && at.map ? { map: mapNameOf(at.map), x, y } : null;
  wear(spot ? at!.sprite : null);
}

/** The Spirit Healer on the map shown now, or null. */
export function spiritHealerHere(): { x: number; y: number } | null {
  if (!spot) return null;
  return mapNameOf((window as any).mapData?.name) === spot.map ? spot : null;
}

/** Whether (x, y) in the world is on the Spirit Healer (its sprite, as an NPC's is hit). */
export function spiritHealerAt(x: number, y: number, slop = 0): boolean {
  const at = spiritHealerHere();
  if (!at) return false;
  const lift = liftNow();
  return x >= at.x - 20 - slop && x <= at.x + 20 + slop && y >= at.y - 28 - lift - slop && y <= at.y + 24 + slop;
}

function liftNow(): number {
  const t = (performance.now() / FLOAT_PERIOD_MS) * Math.PI * 2;
  return FLOAT_BASE + FLOAT_BOB * (0.5 + 0.5 * Math.sin(t));
}

let tinted: HTMLCanvasElement | null = null;

/** The NPC sprite in the ghosts' pale blue, made once its image has loaded. */
function tintedSprite(): HTMLCanvasElement | null {
  if (tinted) return tinted;
  if (!npcImage.complete || !npcImage.naturalWidth) return null;
  const canvas = document.createElement("canvas");
  canvas.width = npcImage.naturalWidth;
  canvas.height = npcImage.naturalHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(npcImage, 0, 0);
  ctx.globalCompositeOperation = "source-atop";
  ctx.fillStyle = "rgba(150,195,255,0.55)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  tinted = canvas;
  return tinted;
}

let tintCanvas: HTMLCanvasElement | null = null;

/** Its layered sprite this frame, drawn about (0, 0) into a canvas in the ghosts' pale blue; null while it loads. */
function tintedLayers(): { canvas: HTMLCanvasElement; ox: number; oy: number } | null {
  if (!anim) return null;
  const now = performance.now();
  updateLayeredAnimation(anim, now - animAt);
  animAt = now;
  const frames = getVisibleLayersSorted(anim)
    .map((layer: any) => ({ frame: layer.frames[layer.currentFrame] }))
    .filter(({ frame }: any) => frame?.imageElement?.complete && frame.imageElement.naturalWidth);
  if (!frames.length) return null;
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const { frame } of frames) {
    const x = -frame.width / 2 + (frame.offset?.x || 0);
    const y = -frame.height / 2 + (frame.offset?.y || 0);
    left = Math.min(left, x); top = Math.min(top, y);
    right = Math.max(right, x + frame.width); bottom = Math.max(bottom, y + frame.height);
  }
  const w = Math.ceil(right - left);
  const h = Math.ceil(bottom - top);
  tintCanvas ??= document.createElement("canvas");
  if (tintCanvas.width !== w) tintCanvas.width = w;
  if (tintCanvas.height !== h) tintCanvas.height = h;
  const ctx = tintCanvas.getContext("2d");
  if (!ctx) return null;
  ctx.clearRect(0, 0, w, h);
  ctx.globalCompositeOperation = "source-over";
  ctx.imageSmoothingEnabled = false;
  for (const { frame } of frames) {
    ctx.drawImage(frame.imageElement, Math.round(-frame.width / 2 + (frame.offset?.x || 0) - left), Math.round(-frame.height / 2 + (frame.offset?.y || 0) - top), frame.width, frame.height);
  }
  ctx.globalCompositeOperation = "source-atop";
  ctx.fillStyle = "rgba(150,195,255,0.55)";
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = "source-over";
  return { canvas: tintCanvas, ox: left, oy: top };
}

/** Draws the Spirit Healer at its place: a floating, glowing ghost with its name under it. */
export function drawSpiritHealer(context: CanvasRenderingContext2D): void {
  const at = spiritHealerHere();
  if (!at) return;
  // With a body or head picked it wears them (nothing shows while they load); otherwise the default NPC image.
  const worn = spriteKey ? tintedLayers() : null;
  const plain = spriteKey ? null : tintedSprite();
  if (!worn && !plain) return;
  const lift = liftNow();
  const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.004);

  context.save();
  // Its shadow stays on the ground, smaller the higher it floats.
  const height = lift / (FLOAT_BASE + FLOAT_BOB);
  drawCharacterShadow(context, at.x, at.y + 16, 15 * (1 - 0.3 * height), 5 * (1 - 0.3 * height), 1 - 0.5 * height);

  context.imageSmoothingEnabled = false;
  context.globalAlpha = 0.6 + 0.2 * pulse;
  context.shadowColor = "rgba(140, 200, 255, 0.95)";
  context.shadowBlur = 8 + 4 * pulse;
  if (worn) context.drawImage(worn.canvas, Math.round(at.x + worn.ox), Math.round(at.y + worn.oy - lift));
  else if (plain) context.drawImage(plain, Math.round(at.x - plain.width / 2), Math.round(at.y - plain.height / 2 - lift));
  context.restore();

  context.save();
  context.font = nameFont();
  context.textAlign = "center";
  context.fillStyle = "#9fd0ff";
  context.strokeStyle = NAME_OUTLINE;
  context.shadowColor = "black";
  context.shadowBlur = 2;
  inScreenPixels(context, at.x, at.y + 16 + UNDER_FEET, worldZoom(), () => {
    context.strokeText(healerName(), 0, nameLine());
    context.fillText(healerName(), 0, nameLine());
  });
  context.restore();
}
