import { edgeSpot, isUnder, uiBoxes } from "./screenedge.js";
import { textShadowCss } from "./textshadow.js";
import { sendRequest, cachedPlayerId } from "./socket.js";
import Cache from "./cache.js";
import { SKELETON_TTL_MS, getScreenView, worldToScreenCss } from "./skeletons.js";
import { worldToScreen } from "./worldzoom.js";
import { cutsceneHoldsInput } from "./cutscenehold.js";
import { healerName } from "./gamelooks.js";
import { worldContext } from "./gamecanvas.js";
import type { Grey } from "./glworld/passes.js";
import { setSpiritHealer, spiritHealerHere } from "./spirithealer.js";

// Whether this device uses the zoomed-out mobile viewport (mirrors map.ts).
function isTouchViewport(): boolean {
  return window.matchMedia("(hover: none) and (pointer: coarse)").matches;
}

let selfDead = false;
let selfGhost = false;

const REVIVE_OFFER_HIDE_RADIUS = 120;
let reviveOfferPos: { map: string; x: number; y: number } | null = null;

// Corpse awaiting release: nothing allowed (no move/talk/interact/mount/cast).
export function isSelfDead(): boolean {
  return selfDead;
}

// Ghost: movement only.
export function isSelfGhost(): boolean {
  return selfGhost;
}

export function isSelfActionLocked(): boolean {
  return selfDead || selfGhost || cutsceneHoldsInput();
}

function syncSelfPlayerFlags(): void {
  const cache = Cache.getInstance();
  const self = Array.from(cache.players).find((p: any) => p.id === cachedPlayerId);
  if (self) {
    self.isDead = selfDead;
    self.isGhost = selfGhost;
  }
}

function syncGreyscale(): void {
  const filter = !(selfDead || selfGhost)
    ? ""
    : isTouchViewport()
      ? "grayscale(1)"
      : "grayscale(1) blur(0.5px) sepia(0.4) hue-rotate(185deg) saturate(2.2)";
  syncWisps();
  // (WebGL takes the colors away as it draws)
  if (worldContext()) return;
  const canvas = document.getElementById("game") as HTMLCanvasElement | null;
  if (canvas) canvas.style.filter = filter;
  const above = document.getElementById("game-above") as HTMLCanvasElement | null;
  if (above) above.style.filter = filter;
}

/** What WebGL does to the world's colors for one who is dead (see syncGreyscale), or null. */
export const worldGrey = (): Grey | null => (!(selfDead || selfGhost) ? null : isTouchViewport() ? "plain" : "ghostly");

export function setSelfDead(dead: boolean): void {
  selfDead = dead;
  if (dead) {
    selfGhost = false;
    reviveOfferPos = null;
    hideReviveOfferPopup();
    showReleasePopup();
  } else {
    hideReleasePopup();
  }
  syncSelfPlayerFlags();
  syncGreyscale();
}

export function setSelfGhost(ghost: boolean): void {
  selfGhost = ghost;
  if (ghost) {
    selfDead = false;
    hideReleasePopup();
  }
  syncSelfPlayerFlags();
  syncGreyscale();
}

// Revived (or admin-respawned): everything unlocked, popups gone.
export function clearSelfDeath(): void {
  selfDead = false;
  selfGhost = false;
  reviveOfferPos = null;
  clearCorpseMarker();
  setSpiritHealer(null);
  hideReleasePopup();
  hideReviveOfferPopup();
  hideGraveyardOfferPopup();
  syncSelfPlayerFlags();
  syncGreyscale();
}

let corpseMarker: { map: string; x: number; y: number } | null = null;

export function setCorpseMarker(map: string, x: number, y: number): void {
  if (!map || !Number.isFinite(x) || !Number.isFinite(y)) return;
  corpseMarker = { map, x: Math.round(x), y: Math.round(y) };
}

export function clearCorpseMarker(): void {
  corpseMarker = null;
}

function activeDeathTarget(): { map: string; x: number; y: number } | null {  if (!isSelfGhost()) return null;
  const cache = Cache.getInstance();
  const map = (window as any).mapData?.name || "";
  if (!map) return null;
  if (corpseMarker && corpseMarker.map === map) return corpseMarker;
  // Fallback: the live skeleton for your own death, if any.
  const self = Array.from(cache.players).find((p: any) => p.id === cachedPlayerId);
  const username = self?.username ? String(self.username).toLowerCase() : "";
  if (username) {
    const now = Date.now();
    const skel = (cache.skeletons || []).find((s: any) =>
      s.map === map &&
      s.expiresAt > now &&
      s.username && String(s.username).toLowerCase() === username
    );
    if (skel) return { map: skel.map, x: skel.x, y: skel.y };
  }
  return null;
}

export function getCorpseMarkerTarget(): { map: string; x: number; y: number } | null {
  return activeDeathTarget();
}

const mapNameOf = (name: unknown): string => String(name ?? "").replace(/\.json$/, "");

/**
 * With the body on another map (a ghost released out of a cave): the warp on this map that leads to the body's map,
 * the nearest to the player, its middle. Null when none leads there.
 */
function warpTowardCorpse(): { x: number; y: number } | null {
  if (!isSelfGhost() || !corpseMarker) return null;
  const md = (window as any).mapData;
  const here = mapNameOf(md?.name);
  const there = mapNameOf(corpseMarker.map);
  if (!here || !there || here === there || !md?.warps) return null;
  const self = Array.from(Cache.getInstance().players).find((p: any) => p.id === cachedPlayerId);
  const from = self?.position;
  let best: { x: number; y: number } | null = null;
  let bestDistance = Infinity;
  for (const warp of Object.values(md.warps) as any[]) {
    if (mapNameOf(warp?.map) !== there || !warp.position) continue;
    const x = warp.position.x + (warp.size?.width ?? 0) / 2;
    const y = warp.position.y + (warp.size?.height ?? 0) / 2;
    const distance = from ? Math.hypot(x - from.x, y - from.y) : 0;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = { x, y };
    }
  }
  return best;
}

const MARKER_EDGE_MARGIN = 44;
/** Half of the arrow with the distance under it. */
const MARKER_HALF = { x: 26, y: 22 };

function hideCorpseMarkerDom(): void {
  document.getElementById("corpse-edge")?.remove();
  document.getElementById("corpse-warp")?.remove();
}

/** The warp toward the body, for the minimap: with the body on another map, the warp on this one that leads there. */
export function getCorpseWarpTarget(): { x: number; y: number } | null {
  return activeDeathTarget() ? null : warpTowardCorpse();
}

/** A red arrow over the warp toward the body, bobbing, while that warp is on screen. */
function updateWarpPointer(pos: { x: number; y: number }): void {
  let el = document.getElementById("corpse-warp");
  if (!el) {
    el = document.createElement("div");
    el.id = "corpse-warp";
    el.innerHTML = `<div></div>`;
    el.style.cssText = "position:fixed;left:0;top:0;pointer-events:none;z-index:53;";
    const arrow = el.firstChild as HTMLElement;
    arrow.style.cssText =
      "width:0;height:0;" +
      "border-left:10px solid transparent;border-right:10px solid transparent;border-top:18px solid #ff4646;" +
      "filter:drop-shadow(0 0 6px rgba(255,40,40,0.9));";
    document.body.appendChild(el);
  }
  const bob = Math.round(4 * Math.sin(performance.now() / 250));
  el.style.transform = `translate(${Math.round(pos.x)}px, ${Math.round(pos.y - 34 + bob)}px) translate(-50%, -100%)`;
}

const CORPSE_SKELETON_ID = "corpse-skeleton";
const CORPSE_SKELETON_MATCH_PX = 12;

function ensureCorpseSkeleton(m: { map: string; x: number; y: number } | null): void {
  const cache = Cache.getInstance();
  const list = cache.skeletons || [];
  const localIdx = list.findIndex((s: any) => String(s.id) === CORPSE_SKELETON_ID);
  if (!m) {
    if (localIdx !== -1) {
      cache.skeletons = list.filter((s: any) => String(s.id) !== CORPSE_SKELETON_ID);
    }
    return;
  }
  const now = Date.now();
  const hasLive = list.some((s: any) =>
    String(s.id) !== CORPSE_SKELETON_ID &&
    s.map === m.map &&
    s.expiresAt > now &&
    Math.abs(s.x - m.x) <= CORPSE_SKELETON_MATCH_PX &&
    Math.abs(s.y - m.y) <= CORPSE_SKELETON_MATCH_PX
  );
  if (hasLive) {
    if (localIdx !== -1) {
      cache.skeletons = list.filter((s: any) => String(s.id) !== CORPSE_SKELETON_ID);
    }
    return;
  }
  const self = Array.from(cache.players).find((p: any) => p.id === cachedPlayerId);
  const entry = {
    id: CORPSE_SKELETON_ID,
    username: self?.username || "",
    map: m.map,
    x: m.x,
    y: m.y,
    createdAt: now,
    expiresAt: now + SKELETON_TTL_MS,
    local: true,
  };
  if (localIdx !== -1) {
    cache.skeletons[localIdx] = entry;
  } else {
    cache.skeletons = [...list, entry];
  }
}

function corpseScreenCss(m: { x: number; y: number }): { x: number; y: number } | null {
  const view = getScreenView();
  if (!view) return null;
  const pos = worldToScreenCss(m.x, m.y, view);
  return { x: pos.x, y: pos.y - 10 };
}

export function tickCorpseMarker(): void {
  const corpse = activeDeathTarget();
  ensureCorpseSkeleton(corpse);
  // The body on another map: the arrow points to the warp that leads there.
  const warp = corpse ? null : warpTowardCorpse();
  const m = corpse ?? warp;
  if (!m) {
    hideCorpseMarkerDom();
    return;
  }
  const pos = corpseScreenCss(m);
  if (!pos) {
    hideCorpseMarkerDom();
    return;
  }
  const offscreen =
    pos.x < MARKER_EDGE_MARGIN || pos.x > window.innerWidth - MARKER_EDGE_MARGIN ||
    pos.y < MARKER_EDGE_MARGIN || pos.y > window.innerHeight - MARKER_EDGE_MARGIN || isUnder(pos, uiBoxes());
  if (offscreen) {
    updateCorpseEdge(m, pos);
  } else {
    document.getElementById("corpse-edge")?.remove();
  }
  // On screen the warp is not marked by anything else (a body is: its skeleton): an arrow over it.
  if (warp && !offscreen) updateWarpPointer(pos);
  else document.getElementById("corpse-warp")?.remove();
}

function updateCorpseEdge(m: { x: number; y: number }, pos: { x: number; y: number }): void {
  const cache = Cache.getInstance();
  const self = Array.from(cache.players).find((p: any) => p.id === cachedPlayerId);
  const worldDist = self?.position ? Math.hypot(m.x - self.position.x, m.y - self.position.y) : 0;

  // At the screen's edge, clear of the UI (screenedge.ts).
  const at = edgeSpot(pos, { width: window.innerWidth, height: window.innerHeight }, MARKER_HALF, { x: MARKER_EDGE_MARGIN, y: MARKER_EDGE_MARGIN }, uiBoxes());
  const angleDeg = (Math.atan2(pos.y - window.innerHeight / 2, pos.x - window.innerWidth / 2) * 180) / Math.PI;

  let el = document.getElementById("corpse-edge");
  if (!el) {
    el = document.createElement("div");
    el.id = "corpse-edge";
    el.innerHTML = `<div class="corpse-edge-arrow"></div><div class="corpse-edge-dist"></div>`;
    document.body.appendChild(el);
  }
  const rx = Math.round(at.x);
  const ry = Math.round(at.y);
  const ra = Math.round(angleDeg);
  const label = `${Math.round(worldDist)}m`;
  const distEl = el.lastChild as HTMLElement | null;
  if (
    (el as any)._edgeKey === `${rx}:${ry}:${ra}` &&
    distEl?.textContent === label
  ) {
    return;
  }
  (el as any)._edgeKey = `${rx}:${ry}:${ra}`;
  el.style.cssText =
    "position:fixed;left:0;top:0;pointer-events:none;z-index:53;text-align:center;" +
    `transform:translate(${rx}px, ${ry}px) translate(-50%, -50%);`;
  const arrow = el.firstChild as HTMLElement | null;
  if (arrow) {
    arrow.style.cssText =
      "width:0;height:0;margin:0 auto;" +
      "border-top:10px solid transparent;border-bottom:10px solid transparent;border-left:18px solid #ff4646;" +
      `transform:rotate(${ra}deg);` +
      "filter:drop-shadow(0 0 6px rgba(255,40,40,0.9));";
  }
  if (distEl) {
    distEl.textContent = label;
    distEl.style.cssText =
      "margin-top:4px;font:bold 12px 'Comic Relief',sans-serif;color:#FFD9D9;" +
      textShadowCss("1px 1px 2px #000, -1px -1px 2px #000, 1px -1px 2px #000, -1px 1px 2px #000");
  }
}

export function showReleasePopup(): void {
  if (document.getElementById("death-popup")) return;
  // A copy of a dungeon is named after its map, "~" and the copy.
  const inDungeon = String(window.mapData?.name ?? "").includes("~");
  const popup = document.createElement("div");
  popup.id = "death-popup";
  popup.className = "popup";
  popup.innerHTML = `
    <h2>You have died</h2>
    <p>Release your spirit to return to the ${inDungeon ? "dungeon's entrance" : "graveyard"}.</p>
    <div class="button-container">
      <button id="release-spirit">Release Spirit</button>
    </div>
  `;
  document.body.appendChild(popup);
  document.getElementById("release-spirit")?.addEventListener("click", () => {
    beginReleaseCinematic();
  });
}

export function hideReleasePopup(): void {
  document.getElementById("death-popup")?.remove();
}

export function showReviveOfferPopup(data?: any): void {
  if (data && (data as any).revoked) {
    reviveOfferPos = null;
    hideReviveOfferPopup();
    return;
  }
  if (!isSelfGhost()) return;
  if (typeof data?.x === "number" && typeof data?.y === "number") {
    reviveOfferPos = {
      map: (window as any).mapData?.name || "",
      x: Math.round(data.x),
      y: Math.round(data.y),
    };
  }
  if (document.getElementById("revive-popup")) return;
  const popup = document.createElement("div");
  popup.id = "revive-popup";
  popup.className = "popup";
  popup.innerHTML = `
    <h2>Your body lies nearby</h2>
    <p>Return to your body to revive with half health.</p>
    <div class="button-container">
      <button id="confirm-revive">Revive</button>
    </div>
  `;
  document.body.appendChild(popup);
  document.getElementById("confirm-revive")?.addEventListener("click", () => {
    sendRequest({ type: "CONFIRM_REVIVE", data: null });
    // Stays up until the server confirms with REVIVE.
  });
}

export function hideReviveOfferPopup(): void {
  document.getElementById("revive-popup")?.remove();
}

const GRAVEYARD_OFFER_HIDE_RADIUS = 200;

// Resurrection at a graveyard is offered by talking to its Spirit Healer (spirithealer.ts), not asked unprompted: the
// offer only closes here, once the ghost walks away from it.
export function tickGraveyardOffer(): void {
  const popup = document.getElementById("graveyard-resurrect-popup");
  if (!popup) return;
  if (!isSelfGhost()) {
    hideGraveyardOfferPopup();
    return;
  }
  const healer = spiritHealerHere();
  const self = Array.from(Cache.getInstance().players).find((p: any) => p.id === cachedPlayerId);
  const far = !healer || !self?.position ||
    Math.hypot(self.position.x - healer.x, self.position.y - healer.y) > GRAVEYARD_OFFER_HIDE_RADIUS;
  if (far) hideGraveyardOfferPopup();
}

export function showGraveyardOfferPopup(): void {
  if (!isSelfGhost()) return;
  if (document.getElementById("graveyard-resurrect-popup")) return;
  const popup = document.createElement("div");
  popup.id = "graveyard-resurrect-popup";
  popup.className = "popup";
  popup.innerHTML = `
    <h2></h2>
    <p>Return to life at the graveyard now, but suffer Resurrection Sickness for 15 minutes: -20% health, -10% all other stats.</p>
    <div class="button-container">
      <button id="confirm-graveyard-revive">Resurrect</button>
      <button id="decline-graveyard-revive">Cancel</button>
    </div>
  `;
  popup.querySelector("h2")!.textContent = healerName();
  document.body.appendChild(popup);
  document.getElementById("confirm-graveyard-revive")?.addEventListener("click", () => {
    sendRequest({ type: "CONFIRM_GRAVEYARD_REVIVE", data: null });
    // Stays up until the server confirms with REVIVE.
  });
  document.getElementById("decline-graveyard-revive")?.addEventListener("click", () => {
    hideGraveyardOfferPopup();
  });
}

export function hideGraveyardOfferPopup(): void {
  document.getElementById("graveyard-resurrect-popup")?.remove();
}

interface ReleaseCinematic {
  start: number;
  fromX: number;
  fromY: number;
  map: string;
  destX: number | null;
  destY: number | null;
}

let cinematic: ReleaseCinematic | null = null;
const CINEMATIC_MS = 5000;
const ORB_MS = 2500;
const ORB_RISE_PX = 130;
const FADE_IN_START = 1500;
const FADE_FULL_AT = 2500;
const FADE_OUT_START = 3500;

function ensureFadeOverlay(): HTMLElement | null {
  let overlay = document.getElementById("release-fade");
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.id = "release-fade";
    document.body.appendChild(overlay);
  }
  return overlay;
}

export function beginReleaseCinematic(): void {
  if (cinematic) return;
  const cache = Cache.getInstance();
  const self = Array.from(cache.players).find((p: any) => p.id === cachedPlayerId);
  cinematic = {
    start: performance.now(),
    fromX: Math.round(self?.position?.x ?? 0),
    fromY: Math.round(self?.position?.y ?? 0),
    map: (window as any).mapData?.name || "",
    destX: null,
    destY: null,
  };
  hideReleasePopup();
  const overlay = ensureFadeOverlay();
  if (overlay) overlay.style.opacity = "0";
  sendRequest({ type: "RELEASE_SPIRIT", data: null });
}

// Destination arrives with PLAYER_GHOST: warm the graveyard chunks while dark.
export function noteGhostDestination(data: any): void {
  if (!cinematic || !data || typeof data.x !== "number" || typeof data.y !== "number") return;
  if (typeof data.map === "string" && data.map !== cinematic.map) return;
  cinematic.destX = Math.round(data.x);
  cinematic.destY = Math.round(data.y);
  preloadGraveyardChunks(cinematic);
}

function preloadGraveyardChunks(cine: ReleaseCinematic): void {
  if (cine.destX === null || cine.destY === null) return;
  const md = (window as any).mapData;
  if (!md || md.name !== cine.map) return;
  const requestChunk = md.requestChunk;
  if (typeof requestChunk !== "function") return;
  const px = (md.chunkSize || 32) * (md.tilewidth || 32);
  if (!px) return;
  const cx = Math.floor(cine.destX / px);
  const cy = Math.floor(cine.destY / px);
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      try {
        const result = requestChunk.call(md, cx + dx, cy + dy);
        if (result && typeof result.catch === "function") {
          result.catch(() => {});
        }
      } catch {
        // Preloading is best-effort; the normal chunk flow covers misses.
      }
    }
  }
}

interface WispParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
  speed: number;
  alpha: number;
  hue: number;
}

let wispParticles: WispParticle[] = [];
let lastWispTick = 0;

function syncWisps(): void {
  const active = selfDead || selfGhost;
  let layer = document.getElementById("death-wisps") as HTMLCanvasElement | null;
  if (active && !layer) {
    layer = document.createElement("canvas");
    layer.id = "death-wisps";
    layer.style.cssText =
      "position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:50;";
    document.body.appendChild(layer);
    wispParticles = [];
  } else if (!active && layer) {
    layer.remove();
    wispParticles = [];
  }
}

export function tickDeathWisps(): void {
  const layer = document.getElementById("death-wisps") as HTMLCanvasElement | null;
  if (!layer || (!selfDead && !selfGhost)) return;
  const now = performance.now();
  const dt = Math.min(Math.max((now - lastWispTick) / 1000, 0.001), 0.1);
  lastWispTick = now;
  const camX = (window as any).cameraX;
  const camY = (window as any).cameraY;
  if (!Number.isFinite(camX) || !Number.isFinite(camY)) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(window.innerWidth * dpr);
  const h = Math.round(window.innerHeight * dpr);
  if (layer.width !== w || layer.height !== h) {
    layer.width = w;
    layer.height = h;
  }
  const ctx = layer.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const vw = window.innerWidth;
  const vh = window.visualViewport?.height || window.innerHeight;
  const margin = 120;
  const x0 = camX - vw / 2 - margin;
  const x1 = camX + vw / 2 + margin;
  const y0 = camY - vh / 2 - margin;
  const y1 = camY + vh / 2 + margin;

  const nowSec = now / 1000;
  const targetDust = Math.round(Math.min(70, ((x1 - x0) * (y1 - y0)) / 22000));
  while (wispParticles.length < targetDust) {
    wispParticles.push({
      x: x0 + Math.random() * (x1 - x0),
      y: y0 + Math.random() * (y1 - y0),
      vx: (Math.random() - 0.5) * 6,
      vy: -(8 + Math.random() * 16),
      size: 1 + Math.random() * 2.2,
      phase: Math.random() * Math.PI * 2,
      speed: 0.4 + Math.random() * 0.9,
      alpha: 0.15 + Math.random() * 0.35,
      hue: 205 + Math.random() * 15,
    });
  }
  if (wispParticles.length > targetDust) {
    wispParticles.length = targetDust;
  }

  for (const p of wispParticles) {
    p.x += (p.vx + Math.sin(nowSec * p.speed + p.phase) * 8) * dt;
    p.y += p.vy * dt;
    if (p.y < y0) {
      p.y = y1;
      p.x = x0 + Math.random() * (x1 - x0);
    }
    if (p.x < x0) p.x = x1;
    else if (p.x > x1) p.x = x0;
    const twinkle = 0.6 + 0.4 * Math.sin(nowSec * p.speed * 2 + p.phase);
    const a = Math.max(0, Math.min(1, p.alpha * twinkle));
    if (a <= 0.01) continue;
    // where the world zoom puts the mote (worldzoom.ts)
    const at = worldToScreen(p.x, p.y);
    const sx = at.x * dpr;
    const sy = at.y * dpr;
    if (sx < -60 || sy < -60 || sx > w + 60 || sy > h + 60) continue;
    ctx.fillStyle = `hsla(${p.hue}, 90%, 78%, ${a.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, p.size * dpr, 0, Math.PI * 2);
    ctx.fill();
  }
}

const TELEPORT_VISIBLE_AT = 3200;
export function isReleaseHidden(): boolean {
  if (!cinematic) return false;
  return performance.now() - cinematic.start < TELEPORT_VISIBLE_AT;
}

export function tickReleaseCinematic(): void {
  if (!cinematic) return;
  updateReleaseOrb();
  const elapsed = performance.now() - cinematic.start;
  const overlay = document.getElementById("release-fade");
  if (overlay) {
    let opacity = 0;
    if (elapsed >= FADE_IN_START && elapsed < FADE_FULL_AT) {
      opacity = (elapsed - FADE_IN_START) / (FADE_FULL_AT - FADE_IN_START);
    } else if (elapsed >= FADE_FULL_AT && elapsed < FADE_OUT_START) {
      opacity = 1;
    } else if (elapsed >= FADE_OUT_START && elapsed < CINEMATIC_MS) {
      opacity = 1 - (elapsed - FADE_OUT_START) / (CINEMATIC_MS - FADE_OUT_START);
    }
    overlay.style.opacity = String(Math.max(0, Math.min(1, opacity)));
  }
  if (elapsed >= CINEMATIC_MS) {
    cinematic = null;
    document.getElementById("release-fade")?.remove();
    removeReleaseFx();
  }
}

function removeReleaseFx(): void {
  document.getElementById("release-orb")?.remove();
}

function updateReleaseOrb(): void {
  if (!cinematic) return;
  const existing = document.getElementById("release-orb");
  const elapsed = performance.now() - cinematic.start;
  const sameMap = cinematic.map === ((window as any).mapData?.name || "");
  const camX = (window as any).cameraX;
  const camY = (window as any).cameraY;
  if (elapsed < 0 || elapsed > ORB_MS || !sameMap || !Number.isFinite(camX) || !Number.isFinite(camY)) {
    existing?.remove();
    return;
  }
  // Slow ease-out ascent with a barely-there drift.
  const progress = elapsed / ORB_MS;
  const rise = ORB_RISE_PX * (1 - (1 - progress) * (1 - progress));
  const sway = Math.sin(progress * Math.PI) * 5;
  const radius = 24 * (1 - progress * 0.35);
  const alpha = Math.max(0, 1 - progress * progress);
  const worldX = cinematic.fromX + sway;
  const worldY = cinematic.fromY - 20 - rise;

  const view = getScreenView();
  if (!view) {
    existing?.remove();
    return;
  }
  const { x: screenX, y: screenY } = worldToScreenCss(worldX, worldY, view);

  let orb = existing;
  if (!orb) {
    orb = document.createElement("div");
    orb.id = "release-orb";
    orb.style.cssText =
      "position:fixed;left:0;top:0;border-radius:50%;pointer-events:none;z-index:600;" +
      "background:radial-gradient(circle, rgba(240,248,255,0.95) 0%, rgba(170,210,255,0.75) 30%, rgba(100,160,255,0.35) 55%, rgba(80,140,255,0) 72%);";
    document.body.appendChild(orb);
  }
  const diameter = Math.max(1, Math.round(radius * 3.6));
  orb.style.width = `${diameter}px`;
  orb.style.height = `${diameter}px`;
  orb.style.opacity = String(alpha);
  orb.style.transform = `translate(${Math.round(screenX)}px, ${Math.round(screenY)}px) translate(-50%, -50%)`;
}

let lastOfferTick = 0;
const OFFER_TICK_MS = 100;
export function tickDeathOffer(): void {
  const now = performance.now();
  if (now - lastOfferTick < OFFER_TICK_MS) return;
  lastOfferTick = now;
  if (!document.getElementById("revive-popup")) return;
  if (!isSelfGhost()) {
    reviveOfferPos = null;
    hideReviveOfferPopup();
    return;
  }
  if (!reviveOfferPos) return;
  const cache = Cache.getInstance();
  const self = Array.from(cache.players).find((p: any) => p.id === cachedPlayerId);
  const map = (window as any).mapData?.name || "";
  if (!self?.position || map !== reviveOfferPos.map) {
    reviveOfferPos = null;
    hideReviveOfferPopup();
    return;
  }
  const dx = self.position.x - reviveOfferPos.x;
  const dy = self.position.y - reviveOfferPos.y;
  if (dx * dx + dy * dy > REVIVE_OFFER_HIDE_RADIUS * REVIVE_OFFER_HIDE_RADIUS) {
    reviveOfferPos = null;
    hideReviveOfferPopup();
  }
}
