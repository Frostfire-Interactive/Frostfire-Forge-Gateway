import Cache from "./cache.js";
import { cachedPlayerId } from "./socket.js";
import { serverTime } from "./ui.js";
import { getCorpseMarkerTarget, getCorpseWarpTarget } from "./death.js";
import { drawQuestSpot, groupSpotOn, questMarks, questSpotsHere } from "./questmarkers.js";
import { getCachedImage } from "./images.js";
import { getSkeletonSpriteUrl } from "./skeletons.js";
import { renderMinimapMap } from "./glmap/index.js";
import { bakedMap, mapDetailPiece, DETAIL_TILES } from "./bakedmap.js";
import { drawMapPin, pinLift, PIN_RADIUS } from "./mappin.js";
import { drawMapSwirl, SWIRL_RADIUS } from "./mapswirl.js";
import { markerAt, markerPinColor, markersOfKind } from "./mapmarkers.js";
import { zoneOrTitle, zonesList } from "./zonelogic.js";
import { fittedSize } from "./fittext.js";
import { inPartyOf } from "./partytarget.js";
import { againstUs, battleMates, battlePins, sideColor, sideOf } from "./battlestate.js";
import { hasName } from "./names.js";
import { heldToRim, minimapView } from "./minimapview.js";
import { afterFrame } from "./drawnframe.js";

const cache = Cache.getInstance();

const MINIMAP_SIZE = 250;
const ZOOM_LEVELS = [8, 6, 4, 3, 2, 1.5, 1, 0.75, 0.5];
const ZOOM_DEFAULT = 3;
const ZOOM_STORE = "minimapZoomLevel";
const LIVE_MAX_ZOOM = 4;
/** What shows where the map has no tiles (round the rooms of a house) or they are not in yet: the brown of the frame, not black. */
const NOTHING_THERE = "#7a5c42";
let zoomIndex = (() => {
  try {
    const i = ZOOM_LEVELS.indexOf(Number(localStorage.getItem(ZOOM_STORE)));
    if (i >= 0) return i;
  } catch { /* storage unavailable: the default */ }
  return ZOOM_LEVELS.indexOf(ZOOM_DEFAULT);
})();
/** World px per minimap px this frame (the overlays' scale), from the zoom level and the map's tile size. */
let minimapZoom = 16 / ZOOM_DEFAULT;

/** The kinds of marker the minimap draws a pin for (mapmarkers.ts), the last drawn on top. Houses are the world map's. */
const PINNED = ["cave", "merchant", "inn"];
/** How far (minimap px) a merchant's pin stands to the side of an inn's on the same door, so both show. */
const SHARED_DOOR_SHIFT = PIN_RADIUS * 2 + 2;

const BUFFER_SCALE = 4;
const BUFFER_SIZE = MINIMAP_SIZE * BUFFER_SCALE;

let minimapCanvas: HTMLCanvasElement;
let minimapCtx: CanvasRenderingContext2D;
let minimapContainer: HTMLDivElement;
let minimapTimeEl: HTMLDivElement;
let minimapLocationEl: HTMLDivElement;
let bufferCanvas: HTMLCanvasElement;
let bufferCtx: CanvasRenderingContext2D;

/** Makes the place's name small enough for its plaque: measured only when the name or the window changes. */
function fitLocation(): void {
  const el = minimapLocationEl;
  if (!el) return;
  el.style.fontSize = "";
  const size = fittedSize(parseFloat(getComputedStyle(el).fontSize), el.clientWidth, el.scrollWidth);
  if (size !== null) el.style.fontSize = `${size}px`;
}

function createMinimap() {
  minimapContainer = document.createElement("div");
  minimapContainer.id = "minimap-container";
  minimapContainer.className = "ui";

  minimapCanvas = document.createElement("canvas");
  minimapCanvas.id = "minimap-canvas";
  minimapCanvas.width = MINIMAP_SIZE;
  minimapCanvas.height = MINIMAP_SIZE;

  minimapContainer.appendChild(minimapCanvas);

  minimapTimeEl = document.createElement("div");
  minimapTimeEl.id = "minimap-time";
  minimapTimeEl.className = "ui";
  minimapContainer.appendChild(minimapTimeEl);

  minimapLocationEl = document.createElement("div");
  minimapLocationEl.id = "minimap-location";
  minimapLocationEl.className = "ui";
  minimapContainer.appendChild(minimapLocationEl);
  window.addEventListener("resize", fitLocation);
  // the font may come after the first name
  void document.fonts?.ready.then(fitLocation);

  bufferCanvas = document.createElement("canvas");
  bufferCanvas.width = BUFFER_SIZE;
  bufferCanvas.height = BUFFER_SIZE;
  bufferCtx = bufferCanvas.getContext("2d")!;

  const overlay = document.getElementById("overlay");
  if (overlay) {
    overlay.appendChild(minimapContainer);
  }

  minimapCtx = minimapCanvas.getContext("2d")!;

  minimapContainer.addEventListener("wheel", (e) => {
    e.preventDefault();
    e.stopPropagation();
    // indoors the minimap stays zoomed all the way in (renderMinimap); the zoom chosen outside is kept for outside
    if (window.mapData?.interior) return;
    // wheel up zooms in (more pixels per tile), down zooms out, one step per notch
    zoomIndex = Math.min(ZOOM_LEVELS.length - 1, Math.max(0, zoomIndex + (e.deltaY < 0 ? -1 : 1)));
    try { localStorage.setItem(ZOOM_STORE, String(ZOOM_LEVELS[zoomIndex])); } catch { /* not remembered */ }
  }, { passive: false });

  afterFrame(minimapFrame);
}
let unlit: CanvasRenderingContext2D | null = null;
/** Shows the black of the map itself (round a house's rooms, the solid rock of a cave) as NOTHING_THERE. By blending only: nothing is read back from the canvas. */
function browned(ctx: CanvasRenderingContext2D): void {
  if (!unlit) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = MINIMAP_SIZE;
    unlit = canvas.getContext("2d")!;
  }
  const over = (how: GlobalCompositeOperation, color: string) => {
    unlit!.globalCompositeOperation = how;
    unlit!.fillStyle = color;
    unlit!.fillRect(0, 0, MINIMAP_SIZE, MINIMAP_SIZE);
  };
  unlit.globalCompositeOperation = "copy";
  unlit.drawImage(minimapCanvas, 0, 0);
  // (black is up to 8 of 255 here: a cave's rock is drawn as 4)
  over("difference", "#fff");
  over("lighter", "#080808");
  over("difference", "#fff");
  over("color-dodge", "#fff"); // all that is not black turns white
  over("difference", "#fff"); // the other way round
  over("multiply", NOTHING_THERE);
  ctx.globalCompositeOperation = "lighter";
  ctx.drawImage(unlit.canvas, 0, 0);
  ctx.globalCompositeOperation = "source-over";
}

function renderMinimap() {
  if (!minimapCtx || !window.mapData) return;

  const playersArray = Array.from(
    cache.players instanceof Map ? cache.players.values() : cache.players,
  );
  const currentPlayer = playersArray.find((p: any) => p.id === cachedPlayerId);
  if (!currentPlayer) return;

  // Sync the frame plaque labels (top: server time, bottom: map name).
  if (minimapTimeEl) {
    const timeText = serverTime?.textContent || "";
    if (minimapTimeEl.textContent !== timeText) minimapTimeEl.textContent = timeText;
  }
  if (minimapLocationEl) {
    // the zone the player is in (the smallest there), else the map's name (USER REQUEST 2026-11-18)
    const at = currentPlayer.renderPosition ?? currentPlayer.position;
    const zone = at ? zoneOrTitle(zonesList(window.mapData.zones), (window.mapData as any).title, at.x / (window.mapData.tilewidth || 16), at.y / (window.mapData.tileheight || 16)) : null;
    const rawName = (window.mapData?.name || "").replace(/\.json$/i, "");
    const displayName = zone?.name || rawName.charAt(0).toUpperCase() + rawName.slice(1);
    if (minimapLocationEl.textContent !== displayName) {
      minimapLocationEl.textContent = displayName;
      fitLocation();
    }
  }

  const playerX = currentPlayer.renderPosition?.x ?? currentPlayer.position.x;
  const playerY = currentPlayer.renderPosition?.y ?? currentPlayer.position.y;

  const tw = window.mapData.tilewidth || 16, th = window.mapData.tileheight || 16;
  const asked = window.mapData.interior ? ZOOM_LEVELS[0]! : ZOOM_LEVELS[zoomIndex]!;
  const editing = !!(window as any).tileEditor?.isActive;
  const bakedNow = bakedMap(), bakedScale = bakedNow.scale;
  const baked = editing || (bakedScale !== 1 && tw / asked <= LIVE_MAX_ZOOM) ? null : bakedNow.image;
  // the overlays' scale; the live render can only cover the loaded chunks, so it stops at LIVE_MAX_ZOOM
  // (never past the map's edge: nothing black round it)
  const { x: viewX, y: viewY, pxPerTile } = minimapView(window.mapData, { x: playerX, y: playerY }, asked, MINIMAP_SIZE / 2 - 3, baked ? Infinity : LIVE_MAX_ZOOM);
  minimapZoom = tw / pxPerTile;

  const worldViewWidth = BUFFER_SIZE * minimapZoom / BUFFER_SCALE;
  const worldViewHeight = BUFFER_SIZE * minimapZoom / BUFFER_SCALE;
  const worldLeft = viewX - worldViewWidth / 2;
  const worldTop = viewY - worldViewHeight / 2;

  if (baked) {
    // the baked image is drawn straight onto the minimap below (no live render)
  } else {
    // Compose all chunks into the offscreen buffer
    bufferCtx.clearRect(0, 0, BUFFER_SIZE, BUFFER_SIZE);
    bufferCtx.fillStyle = NOTHING_THERE;
    bufferCtx.fillRect(0, 0, BUFFER_SIZE, BUFFER_SIZE);
    bufferCtx.imageSmoothingEnabled = true;
    bufferCtx.imageSmoothingQuality = "high";

    const mapPixelWidth = window.mapData.width * window.mapData.tilewidth;
    const mapPixelHeight = window.mapData.height * window.mapData.tileheight;
    const scale = BUFFER_SIZE / worldViewWidth;

    const mapBufX = (0 - worldLeft) * scale;
    const mapBufY = (0 - worldTop) * scale;
    const mapBufW = mapPixelWidth * scale;
    const mapBufH = mapPixelHeight * scale;

    bufferCtx.save();
    bufferCtx.beginPath();
    bufferCtx.rect(mapBufX, mapBufY, mapBufW, mapBufH);
    bufferCtx.clip();

    const tileEditor = (window as any).tileEditor;
    renderMinimapMap(bufferCtx, worldLeft, worldTop, worldViewWidth, worldViewHeight, 0, 0, BUFFER_SIZE, BUFFER_SIZE,
      tileEditor?.isActive ? (name: string) => tileEditor.isLayerVisible(name) : null);

    bufferCtx.restore();
  }

  // Draw the composited buffer onto the minimap
  const ctx = minimapCtx;
  const halfSize = MINIMAP_SIZE / 2;
  const radius = halfSize - 3;

  ctx.clearRect(0, 0, MINIMAP_SIZE, MINIMAP_SIZE);

  ctx.save();
  ctx.beginPath();
  ctx.arc(halfSize, halfSize, radius, 0, Math.PI * 2);
  ctx.clip();

  if (baked) {
    ctx.fillStyle = NOTHING_THERE;
    ctx.fillRect(0, 0, MINIMAP_SIZE, MINIMAP_SIZE);
    const span = MINIMAP_SIZE / pxPerTile;
    // a world's coarse image is smoothed (it is only what shows until its pieces load)
    ctx.imageSmoothingEnabled = bakedScale !== 1 || pxPerTile < 1;
    ctx.imageSmoothingQuality = "high";
    const sx = viewX / tw - span / 2, sy = viewY / th - span / 2;
    // the part of the view inside the image (in tiles), drawn where it falls on the minimap
    const x0 = Math.max(0, sx), y0 = Math.max(0, sy), x1 = Math.min(baked.naturalWidth * bakedScale, sx + span), y1 = Math.min(baked.naturalHeight * bakedScale, sy + span);
    if (x1 > x0 && y1 > y0) {
      ctx.drawImage(baked, x0 / bakedScale, y0 / bakedScale, (x1 - x0) / bakedScale, (y1 - y0) / bakedScale, (x0 - sx) * pxPerTile, (y0 - sy) * pxPerTile, (x1 - x0) * pxPerTile, (y1 - y0) * pxPerTile);
      if (bakedScale !== 1) {
        // the world's full-detail pieces under the view, one pixel per tile like any map's image
        ctx.imageSmoothingEnabled = pxPerTile < 1;
        for (let ry = Math.floor(y0 / DETAIL_TILES); ry * DETAIL_TILES < y1; ry++) for (let rx = Math.floor(x0 / DETAIL_TILES); rx * DETAIL_TILES < x1; rx++) {
          const piece = mapDetailPiece(rx, ry);
          if (!piece) continue;
          const px = rx * DETAIL_TILES, py = ry * DETAIL_TILES;
          const a0 = Math.max(x0, px), b0 = Math.max(y0, py), a1 = Math.min(x1, px + piece.naturalWidth), b1 = Math.min(y1, py + piece.naturalHeight);
          if (a1 > a0 && b1 > b0) ctx.drawImage(piece, a0 - px, b0 - py, a1 - a0, b1 - b0, (a0 - sx) * pxPerTile, (b0 - sy) * pxPerTile, (a1 - a0) * pxPerTile, (b1 - b0) * pxPerTile);
        }
      }
    }
  } else {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bufferCanvas, 0, 0, BUFFER_SIZE, BUFFER_SIZE, 0, 0, MINIMAP_SIZE, MINIMAP_SIZE);
  }

  browned(ctx);

  // Tinted overlay to desaturate and give a map-like feel
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = "#1a2a3a";
  ctx.fillRect(0, 0, MINIMAP_SIZE, MINIMAP_SIZE);
  ctx.globalAlpha = 1;

  // (no grid lines over the map: USER REQUEST 2026-10-03 "Remove the borders in the map image")

  // Radial vignette
  const vignetteGradient = ctx.createRadialGradient(
    halfSize, halfSize, radius * 0.6,
    halfSize, halfSize, radius,
  );
  vignetteGradient.addColorStop(0, "rgba(0, 0, 0, 0)");
  vignetteGradient.addColorStop(1, "rgba(0, 0, 0, 0.25)");
  ctx.fillStyle = vignetteGradient;
  ctx.fillRect(0, 0, MINIMAP_SIZE, MINIMAP_SIZE);

  // Draw player dots
  for (const player of playersArray) {
    if (!player || player.id === cachedPlayerId) continue;
    if (player.isStealth && !currentPlayer.isAdmin) continue;
    // Corpses despawn for everyone else; ghosts stay visible.
    if (player.isDead) continue;
    // Those of the other side of a battle are not given away.
    const side = sideOf(player.username);
    if (againstUs(player.username)) continue;
    // Ghosts pending teleport render only once their spawn confirm lands.
    if (player.isGhost && player.ghostTeleportPending) continue;
    const px = halfSize + (player.position.x - viewX) / minimapZoom;
    const py = halfSize + (player.position.y - viewY) / minimapZoom;
    if (Math.hypot(px - halfSize, py - halfSize) <= radius - 2) {
      let color = "#FFFFFF";
      let size = 2;
      if (player.isAdmin) {
        color = "#FF4444";
        size = 3;
      } else if (inPartyOf(currentPlayer, player.username)) {
        color = "#00ff88";
      } else if (hasName(currentPlayer.guild, player.username)) {
        color = "#00CC66";
      } else if (side !== null) {
        color = sideColor(side);
      }
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(px, py, size, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // The others of the player's side of a battle who are out of sight, and the battle's places, held to the rim.
  const seen = new Set(playersArray.map((player: any) => String(player?.username ?? "").toLowerCase()));
  for (const mate of battleMates()) {
    if (mate.dead || seen.has(mate.name.toLowerCase())) continue;
    const mx = (mate.x - viewX) / minimapZoom, my = (mate.y - viewY) / minimapZoom;
    if (Math.hypot(mx, my) > radius - 2) continue;
    ctx.fillStyle = sideColor(mate.side);
    ctx.beginPath();
    ctx.arc(halfSize + mx, halfSize + my, 2, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const pin of battlePins()) {
    const size = pin.big ? PIN_RADIUS * 1.3 : PIN_RADIUS, lift = pinLift(size), dx = (pin.place.x - viewX) / minimapZoom, dy = (pin.place.y - viewY) / minimapZoom - lift;
    // One that is fought over is always shown, the others where they are in view.
    if (pin.leftMs === null && Math.hypot(dx, dy) > radius - size - 3) continue;
    const at = heldToRim(dx, dy, radius - size - 3);
    drawMapPin(ctx, halfSize + at.dx, halfSize + at.dy + lift, pin.color, size);
  }

  const markedMap = (window as any).mapData?.name;
  for (const kind of PINNED) {
    for (const marker of markersOfKind(kind, markedMap)) {
      // A house that is an inn and a shop: its two pins stand side by side, the inn's on the door.
      const beside = kind === "merchant" && markerAt("inn", marker.x, marker.y, markedMap) ? SHARED_DOOR_SHIFT : 0;
      const ix = halfSize + (marker.x - viewX) / minimapZoom + beside;
      const iy = halfSize + (marker.y - viewY) / minimapZoom;
      // Drawn whole or not at all: a pin whose head would cross the rim is left out.
      if (!(Math.hypot(ix - halfSize, iy - pinLift(PIN_RADIUS) - halfSize) <= radius - PIN_RADIUS - 2)) continue;
      drawMapPin(ctx, ix, iy, markerPinColor(kind));
    }
  }

  // the dungeons, and in one its entrance and its exit
  for (const dungeon of [...markersOfKind("dungeon", markedMap), ...markersOfKind("entrance", markedMap), ...markersOfKind("exit", markedMap)]) {
    const ix = halfSize + (dungeon.x - viewX) / minimapZoom, iy = halfSize + (dungeon.y - viewY) / minimapZoom;
    if (Math.hypot(ix - halfSize, iy - halfSize) <= radius - SWIRL_RADIUS - 3) drawMapSwirl(ctx, ix, iy, SWIRL_RADIUS, dungeon.raid);
  }

  const corpse = getCorpseMarkerTarget();
  if (corpse) {
    const corpseImg = getCachedImage(getSkeletonSpriteUrl());
    if (corpseImg.complete && corpseImg.naturalWidth > 0) {
      const iconSize = 22;
      let ix = halfSize + (corpse.x - viewX) / minimapZoom;
      let iy = halfSize + (corpse.y - viewY) / minimapZoom;
      const dx = ix - halfSize;
      const dy = iy - halfSize;
      const dist = Math.hypot(dx, dy);
      const rim = radius - 6 - iconSize / 2;
      if (dist > rim && dist > 0) {
        ix = halfSize + (dx / dist) * rim;
        iy = halfSize + (dy / dist) * rim;
      }
      ctx.drawImage(corpseImg, ix - iconSize / 2, iy - iconSize / 2, iconSize, iconSize);
    }
  }

  // The body on another map: a red marker on the warp that leads there, held to the rim when it is farther.
  const warp = corpse ? null : getCorpseWarpTarget();
  if (warp) {
    let ix = halfSize + (warp.x - viewX) / minimapZoom;
    let iy = halfSize + (warp.y - viewY) / minimapZoom;
    const dx = ix - halfSize;
    const dy = iy - halfSize;
    const dist = Math.hypot(dx, dy);
    const rim = radius - 10;
    if (dist > rim && dist > 0) {
      ix = halfSize + (dx / dist) * rim;
      iy = halfSize + (dy / dist) * rim;
    }
    ctx.beginPath();
    ctx.arc(ix, iy, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = "#ff4646";
    ctx.fill();
    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // The tracked quests (questmarkers.ts): each spot in view, and each quest's nearest spot held to the rim when it is
  // farther, as the body is.
  const QUEST_ICON = 18;
  const questRim = radius - 6 - QUEST_ICON / 2;
  for (const spot of questSpotsHere()) {
    const ix = halfSize + (spot.x - viewX) / minimapZoom;
    const iy = halfSize + (spot.y - viewY) / minimapZoom;
    if (Math.hypot(ix - halfSize, iy - halfSize) > questRim) continue;
    drawQuestSpot(ctx, spot, ix, iy, QUEST_ICON, spot.radius ? spot.radius / minimapZoom : 0);
  }
  for (const mark of questMarks()) {
    const dx = (mark.x - viewX) / minimapZoom;
    const dy = (mark.y - viewY) / minimapZoom;
    const dist = Math.hypot(dx, dy);
    if (dist <= questRim || dist === 0) continue;
    drawQuestSpot(ctx, mark, halfSize + (dx / dist) * questRim, halfSize + (dy / dist) * questRim, QUEST_ICON);
  }

  // Where the group is going (finder.ts): a pin on the entrance, held to the rim when it is farther.
  const goal = groupSpotOn((window as any).mapData, { x: playerX, y: playerY });
  if (goal) {
    const lift = pinLift(PIN_RADIUS), at = heldToRim((goal.x - viewX) / minimapZoom, (goal.y - viewY) / minimapZoom - lift, radius - PIN_RADIUS - 3);
    drawMapPin(ctx, halfSize + at.dx, halfSize + at.dy + lift, markerPinColor("group"));
  }

  // Current player marker: in the middle, or off it where the map ends
  const own = heldToRim((playerX - viewX) / minimapZoom, (playerY - viewY) / minimapZoom, radius - 12);
  const ownX = halfSize + own.dx, ownY = halfSize + own.dy;
  ctx.fillStyle = "#4488FF";
  ctx.beginPath();
  ctx.arc(ownX, ownY, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#FFFFFF";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Direction arrow
  ctx.resetTransform();
  const dir = currentPlayer.lastDirection || "down";
  const arrowAngles: Record<string, number> = {
    up: -Math.PI / 2,
    down: Math.PI / 2,
    left: Math.PI,
    right: 0,
    upleft: -Math.PI * 3 / 4,
    upright: -Math.PI / 4,
    downleft: Math.PI * 3 / 4,
    downright: Math.PI / 4,
  };
  const arrowAngle = arrowAngles[dir] ?? Math.PI / 2;
  const arrowTipX = ownX + Math.cos(arrowAngle) * 8;
  const arrowTipY = ownY + Math.sin(arrowAngle) * 8;
  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.arc(arrowTipX, arrowTipY, 2, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  // Border rings
  ctx.beginPath();
  ctx.arc(halfSize, halfSize, radius + 1, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.15)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(halfSize, halfSize, radius + 2, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(0, 0, 0, 0.6)";
  ctx.lineWidth = 1;
  ctx.stroke();

  (window as any).__minimapRendered = true;
}

let minimapDrawnAt = 0;
/** The least time between two pictures of the minimap (ms): every other frame at 60 a second. */
const MINIMAP_EVERY = 27;

function minimapFrame(now: number): void {
  if (now - minimapDrawnAt < MINIMAP_EVERY) return;
  minimapDrawnAt = now;
  renderMinimap();
}

createMinimap();

export { createMinimap };
