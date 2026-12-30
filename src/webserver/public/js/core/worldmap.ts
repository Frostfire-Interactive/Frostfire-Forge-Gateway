import { clickWarp } from "./clickwarp.js";
import Cache from "./cache.js";
import { cachedPlayerId, sendRequest } from "./socket.js";
import { bakedMap, mapDetailPiece, sharpMap, DETAIL_TILES } from "./bakedmap.js";
import { getCachedImage } from "./images.js";
import { zoneColor } from "./gamelooks.js";
import { housePictureUrl, markerAt, markerPinColor, markersOfKind, markersVersion } from "./mapmarkers.js";
import { drawBossHead, HEAD_SIZE } from "./bossheads.js";
import { drawMapSwirl, SWIRL_FAR, SWIRL_NEAR, swirlInk } from "./mapswirl.js";
import { drawMapPicture, drawMapPin, pictureHeight } from "./mappin.js";
import { showsHouses, townPinRadius, townsOf, type Town } from "./maptowns.js";
import { tornadoSpots } from "./tornado.js";
import { drawQuestSpot, groupSpotOn, questSpotsOn, type QuestSpot } from "./questmarkers.js";
import { zoneAt, zoneLabelPoint, type ClientZone } from "./zonelogic.js";
import { besideMark, nameRound, heldAxis, landOf, levelWords, meetings, sharedBorders, realness, rounded, shoreFades, wholeZoom, zoneNameSpot, type Box, type Rect } from "./worldmapview.js";
import { cutRock, cutSharpRock, edgeColor, paintHalls, paintLand, paintStone, rockRound, seaRound, type LandPainting } from "./worldmapart.js";
import { worldToScreen } from "./worldzoom.js";
import { partyPlacesDue, partyPlacesOn, startPartyPlaces } from "./partyplaces.js";
import { inPartyOf } from "./partytarget.js";
import { battle, battleMates, battlePins, sideColor } from "./battlestate.js";
import { clockText } from "./clocktext.js";
import { bossesOf, namedPlaces, parentMapOf, uploadedPicture, worldMapVersion, zonesDrawn, type PlaceSize } from "./worldmapdata.js";

const cache = Cache.getInstance();

let root: HTMLDivElement | null = null;
let canvas: HTMLCanvasElement | null = null;
let ctx: CanvasRenderingContext2D | null = null;
/** The scroll in the corner: the zone the mouse is over and its levels. It is away while the mouse is over none. */
let scrollEl: HTMLDivElement | null = null;
let nameEl: HTMLDivElement | null = null;
let lineEl: HTMLDivElement | null = null;
let open = false;
let raf: number | null = null;

// the baked image (bakedmap.ts, shared with the minimap) and the one the view was last fitted to
let image: HTMLImageElement | null = null;
let fitted: HTMLImageElement | null = null;
let mapScale = 1;
/** The image is one uploaded for the map (the world map editor), not its own tiles: it is drawn as it is at every zoom. */
let uploaded = false;
const mapW = () => (!image ? 0 : uploaded ? Number(shownMap()?.width) || image.width : image.width * mapScale);
const mapH = () => (!image ? 0 : uploaded ? Number(shownMap()?.height) || image.height : image.height * mapScale);

/** The map the player is on. */
const shownMap = (): any => window.mapData;

/** A map this many tiles a side at most is small enough to be seen through. */
const SMALL_MAP = 1024;
/** A small map, such as a dungeon, lies half clear over the game, held on the player, and the game goes on under it: the mouse and the
 *  keys are the game's. A large one fills the screen. */
const seenThrough = (): boolean => isDungeon() || Math.max(Number(shownMap()?.width) || 0, Number(shownMap()?.height) || 0) <= SMALL_MAP;
let over = false;
/** How much of such a map is seen over the game. */
const OVER_SHARE = 0.6;
/** How close it is (px a tile), as the player last chose with the wheel. */
const OVER_LEAST = 1.5, OVER_MOST = 12, OVER_STORE = "worldMapOverZoom";
let overZoom = 3;
try { overZoom = Math.min(OVER_MOST, Math.max(OVER_LEAST, Number(localStorage.getItem(OVER_STORE)) || overZoom)); } catch { /* the usual one */ }

function zoomOver(by: number) {
  overZoom = Math.min(OVER_MOST, Math.max(OVER_LEAST, overZoom * by));
  try { localStorage.setItem(OVER_STORE, overZoom.toFixed(2)); } catch { /* only for this visit */ }
}

/** Lays the map over the game or fills the screen with it, by the map the player is on. */
function layMap() {
  over = seenThrough();
  root?.classList.toggle("is-over", over);
  if (over) { dragging = false; pointer = null; }
}

/** All of the map, in tiles. */
const bounds = (): Rect => ({ x: 0, y: 0, w: mapW(), h: mapH() });
/** What the view is held to: the land of a map with zones, so its sea is not scrolled through, else all there is to see. */
const framed = (): Rect => (uploaded ? null : landOf(mapZones().map((z) => z.zone)) ?? (inRock ? hallsPainting()?.land : null)) ?? bounds();
/** Room round it (px), so the coast has sea round it: less on a small screen. */
const margin = () => Math.min(90, Math.min(window.innerWidth, window.innerHeight) * 0.08);

/** `coverZoom`: the furthest out, where all of `framed` is on the screen. */
let viewX = 0, viewY = 0, zoom = 1, coverZoom = 1;
let dragging = false, dragX = 0, dragY = 0;
/** the distance between two fingers at their last move, while they pinch (0: no pinch) */
let pinch = 0;

type View = { x: number; y: number; zoom: number };
const FOLLOW_ZOOM = 4, MAX_ZOOM = 16;
// the same limits for a world baked smaller: zoomed in, its full-detail pieces are drawn over the image (below)
const followZoomFor = () => FOLLOW_ZOOM, maxZoom = () => MAX_ZOOM;

const DETAIL_FROM = 1;
let follow = false, followZoom = FOLLOW_ZOOM;
/** the view the toggle was turned on from, and the view being eased back to after it was turned off */
let before: View | null = null, back: View | null = null;
let followBtn: HTMLButtonElement | null = null;
let lastFrame = 0;

const selfPlayer = (): any => Array.from(cache.players).find((p: any) => p.id === cachedPlayerId);

/** The player's place on the map (tiles), or null before they are known. */
function playerTile(): { x: number; y: number } | null {
  const at = selfPlayer()?.position;
  return at && { x: at.x / (shownMap()?.tilewidth || 16), y: at.y / (shownMap()?.tileheight || 16) };
}

/** The tracked quests' spots on the map. */
const questSpots = (): QuestSpot[] => questSpotsOn(shownMap(), selfPlayer()?.position ?? null);

/** The spot of the map under a point of the screen (map px). */
function spotUnder(clientX: number, clientY: number): { x: number; y: number } | null {
  if (!image || !canvas) return null;
  const r = canvas.getBoundingClientRect(), b = bounds();
  const ix = Math.min(b.x + b.w - 0.5, Math.max(b.x, viewX + (clientX - r.left - r.width / 2) / zoom));
  const iy = Math.min(b.y + b.h - 0.5, Math.max(b.y, viewY + (clientY - r.top - r.height / 2) / zoom));
  return { x: Math.floor(ix * (shownMap()?.tilewidth || 16)), y: Math.floor(iy * (shownMap()?.tileheight || 16)) };
}

/** Takes an admin to the spot of the map under a point of the screen (the server refuses anyone else). */
function warpTo(clientX: number, clientY: number) {
  const spot = spotUnder(clientX, clientY);
  if (spot) void clickWarp(spot.x, spot.y);
}

/** An admin's right-click in the game while a map lies over it: goes to that spot of the map, where the map is drawn. False: the click is the game's. */
export function warpOnMap(clientX: number, clientY: number): boolean {
  if (!open || !over || !image || !canvas || !ctx || !selfPlayer()?.isAdmin) return false;
  const r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  try {
    if (!ctx.getImageData(Math.round((clientX - r.left) * dpr), Math.round((clientY - r.top) * dpr), 1, 1).data[3]) return false;
  } catch { return false; }
  warpTo(clientX, clientY);
  return true;
}

/** Turns centre-on-player on or off. `goBack`: off returns to the view it was turned on from (the button), or stays (a drag). */
function setFollow(on: boolean, goBack = true) {
  if (on === follow) return;
  follow = on;
  if (on) {
    before = { x: viewX, y: viewY, zoom };
    back = null;
    followZoom = Math.min(maxZoom(), Math.max(zoom, followZoomFor(), coverZoom));
  } else {
    back = goBack ? before : null;
    before = null;
  }
  paintFollow();
}

/** The toggle's look: lit while it holds the player. */
function paintFollow() {
  followBtn?.classList.toggle("is-on", follow);
  followBtn?.setAttribute("aria-pressed", String(follow));
}

/** Eases the zoom by a step, round the middle of the view (the + and - buttons). */
function stepZoom(by: number) {
  if (!image) return;
  if (over) { zoomOver(by); return; }
  if (follow) { followZoom = Math.min(maxZoom(), Math.max(coverZoom, followZoom * by)); return; }
  back = { x: viewX, y: viewY, zoom: Math.min(maxZoom(), Math.max(coverZoom, (back?.zoom ?? zoom) * by)) };
}

const FOLLOW_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">'
  + '<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg>';

function build() {
  if (root) return;
  root = document.createElement("div");
  root.id = "world-map";
  canvas = document.createElement("canvas");
  const shade = document.createElement("div");
  shade.className = "world-map-shade";

  const scroll = document.createElement("div");
  scroll.className = "world-map-scroll";
  nameEl = document.createElement("div");
  nameEl.className = "world-map-name";
  lineEl = document.createElement("div");
  lineEl.className = "world-map-line";
  scroll.append(nameEl, lineEl);
  scroll.hidden = true;
  scrollEl = scroll;

  const tools = document.createElement("div");
  tools.className = "world-map-tools";
  const tool = (label: string, look: string, onClick: () => void) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.title = label;
    btn.setAttribute("aria-label", label);
    btn.innerHTML = look;
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      btn.blur(); // the keys stay the game's
      onClick();
    });
    for (const type of ["mousedown", "touchstart"]) btn.addEventListener(type, (e) => e.stopPropagation(), { passive: true }); // not a drag
    tools.appendChild(btn);
    return btn;
  };
  tool("Close the map", "\u2715", closeWorldMap);
  tool("Zoom in", "+", () => stepZoom(1.7));
  tool("Zoom out", "\u2212", () => stepZoom(1 / 1.7));
  followBtn = tool("Center on player", FOLLOW_ICON, () => setFollow(!follow));
  paintFollow();
  root.append(canvas, shade, scroll, tools);
  document.body.appendChild(root);
  ctx = canvas.getContext("2d");

  root.addEventListener("wheel", (e) => {
    e.preventDefault();
    if (!image || !canvas) return;
    const step = e.deltaY < 0 ? 1.2 : 1 / 1.2;
    // centred on the player: the wheel changes how close, not where
    if (follow) { followZoom = Math.min(maxZoom(), Math.max(coverZoom, followZoom * step)); return; }
    back = null;
    const r = canvas.getBoundingClientRect(), mx = e.clientX - r.left - r.width / 2, my = e.clientY - r.top - r.height / 2;
    const under = { x: viewX + mx / zoom, y: viewY + my / zoom };
    zoom = Math.min(maxZoom(), Math.max(coverZoom, zoom * step));
    viewX = under.x - mx / zoom; viewY = under.y - my / zoom;
    keepInside();
  }, { passive: false });
  root.addEventListener("mousedown", (e) => { if (e.button !== 0) return; dragging = true; dragX = e.clientX; dragY = e.clientY; root!.style.cursor = "grabbing"; });
  root.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    e.stopPropagation();
    warpTo(e.clientX, e.clientY);
  });
  // a map that lies over the game has no mouse of its own: the wheel over the game brings it closer (with Ctrl it is the world's, worldzoom.ts)
  window.addEventListener("wheel", (e) => {
    if (open && over && !e.ctrlKey && (e.target as HTMLElement)?.id === "game") zoomOver(e.deltaY < 0 ? 1.2 : 1 / 1.2);
  }, { passive: true });
  window.addEventListener("mouseup", () => { dragging = false; if (root) root.style.cursor = "grab"; });
  let slack = 0;
  const pan = (dx: number, dy: number) => {
    if (dx === 0 && dy === 0) return;
    if (follow && (slack += Math.hypot(dx, dy)) < 8) return;
    setFollow(false, false);
    back = null;
    viewX -= dx / zoom; viewY -= dy / zoom;
  };
  for (const type of ["mousedown", "touchstart"]) root.addEventListener(type, () => { slack = 0; }, { passive: true });
  // the zone under the mouse is lit (drawZones); a touch screen has no hover
  root.addEventListener("mousemove", (e) => {
    if (TOUCH || !canvas) return;
    // (over the buttons it is not over the map)
    if (tools.contains(e.target as Node)) { pointer = null; return; }
    const r = canvas.getBoundingClientRect();
    pointer = { x: e.clientX - r.left, y: e.clientY - r.top };
  });
  root.addEventListener("mouseleave", () => { pointer = null; });
  window.addEventListener("mousemove", (e) => {
    if (!dragging || !open) return;
    pan(e.clientX - dragX, e.clientY - dragY); dragX = e.clientX; dragY = e.clientY;
  });
  // touch: one finger pans, two fingers pinch to zoom round the point between them
  const spread = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  const onePan = (t: TouchList) => { dragging = t.length === 1; if (dragging) { dragX = t[0].clientX; dragY = t[0].clientY; } };
  root.addEventListener("touchstart", (e) => { onePan(e.touches); pinch = e.touches.length === 2 ? spread(e.touches) : 0; }, { passive: true });
  root.addEventListener("touchmove", (e) => {
    if (e.touches.length === 2 && pinch > 0 && image && canvas) {
      const r = canvas.getBoundingClientRect(), now = spread(e.touches);
      // centred on the player: the pinch changes how close, not where
      if (follow) { followZoom = Math.min(maxZoom(), Math.max(coverZoom, followZoom * now / pinch)); pinch = now; return; }
      back = null;
      const mx = (e.touches[0].clientX + e.touches[1].clientX) / 2 - r.left - r.width / 2, my = (e.touches[0].clientY + e.touches[1].clientY) / 2 - r.top - r.height / 2;
      const under = { x: viewX + mx / zoom, y: viewY + my / zoom };
      zoom = Math.min(maxZoom(), Math.max(coverZoom, zoom * now / pinch));
      viewX = under.x - mx / zoom; viewY = under.y - my / zoom;
      pinch = now;
      keepInside();
      return;
    }
    if (!dragging || e.touches.length !== 1) return;
    pan(e.touches[0].clientX - dragX, e.touches[0].clientY - dragY);
    dragX = e.touches[0].clientX; dragY = e.touches[0].clientY;
  }, { passive: true });
  // a finger lifted from a pinch: the one left pans on from where it is
  for (const type of ["touchend", "touchcancel"]) root.addEventListener(type, (e) => { pinch = 0; onePan((e as TouchEvent).touches); });
}

/** A touch screen: it has no hover. */
const TOUCH = window.matchMedia?.("(hover: none) and (pointer: coarse)").matches ?? false;

function mapName(): string {
  return String(shownMap()?.name ?? "").replace(".json", "");
}

function displayName(name: string): string {
  return name.replace(/\.json$/i, "").replace(/[-_]+/g, " ").trim().replace(/(^|\s)(\S)/g, (_m, sp: string, c: string) => sp + c.toUpperCase());
}

/** A warp as the map draws it: what it is, where its middle and its top edge are (tiles), and what is written by it. */
interface MapPlace {
  kind: "house" | "cave" | "warp";
  px: number;
  py: number;
  top: number;
  /** A house with an inn in it: the inn's name. */
  label: string | null;
  /** Where any other warp leads, as shown. */
  leadsTo: string;
}

let places: MapPlace[] = [];
/** The same places by kind: the houses as the towns they are in. */
let towns: Town<MapPlace>[] = [], caves: MapPlace[] = [], otherWarps: MapPlace[] = [];
/** A cave's pin is smaller than any town's (px). */
const CAVE_PIN_RADIUS = 5.5;
/** The pin on the entrance the player's group goes to: bigger than any other. */
const GROUP_PIN_RADIUS = 9;
let placesOf: { warps: unknown; markers: number; map: string; tw: number; th: number } | null = null;

function readPlaces(tw: number, th: number): void {
  const warps = shownMap()?.warps, markers = markersVersion(), map = mapName();
  if (placesOf && placesOf.warps === warps && placesOf.markers === markers && placesOf.map === map && placesOf.tw === tw && placesOf.th === th) return;
  placesOf = { warps, markers, map, tw, th };
  places = [];
  // (the tile editor keeps a map's warps by name while it is open: there is no list to draw then)
  for (const warp of Array.isArray(warps) ? warps : []) {
    const middleX = Number(warp.position?.x ?? 0) + Number(warp.size?.width ?? 0) / 2, topY = Number(warp.position?.y ?? 0);
    const kind = markerAt("house", middleX, topY, map) ? "house" : markerAt("cave", middleX, topY, map) ? "cave" : "warp";
    places.push({
      kind,
      px: middleX / tw,
      py: (topY + Number(warp.size?.height ?? 0) / 2) / th,
      top: topY / th,
      label: kind === "house" ? markerAt("inn", middleX, topY, map)?.name ?? null : null,
      leadsTo: displayName(String(warp.map ?? "")),
    });
  }
  // From the top of the map down, so a pin lies over the ones behind it.
  const down = (a: { y: number }, b: { y: number }) => a.y - b.y;
  towns = townsOf(places.filter((place) => place.kind === "house")).sort(down);
  caves = places.filter((place) => place.kind === "cave").sort((a, b) => a.py - b.py);
  otherWarps = places.filter((place) => place.kind === "warp");
}

interface MapZone { name: string; zone: ClientZone; outline: unknown; path: Path2D; label: { x: number; y: number } }
let zoneList: MapZone[] = [];
/** How far before a corner a zone's border starts to bend, for each tile the land is long. */
const BEND = 0.008;

function mapZones(): MapZone[] {
  const zones = shownMap()?.zones as ClientZone[] | Record<string, ClientZone> | undefined;
  const entries: Array<[string, ClientZone]> = !zones ? [] : Array.isArray(zones) ? zones.map((zone) => [zone.name, zone]) : Object.entries(zones);
  const there = entries.filter(([, zone]) => zone && Array.isArray(zone.outline) && zone.bbox);
  if (there.length === zoneList.length && there.every(([name, zone], i) => zoneList[i].name === name && zoneList[i].zone === zone && zoneList[i].outline === zone.outline)) return zoneList;
  // all of them at once: where borders meet is up to every zone there
  const land = landOf(there.map(([, zone]) => zone)), reach = land ? Math.max(land.w, land.h) * BEND : 0;
  const borders = sharedBorders(there.map(([, zone]) => zone.outline), reach), sharp = meetings(borders);
  zoneList = there.map(([name, zone], n) => {
    const path = new Path2D();
    for (const ring of borders[n]!) {
      rounded(ring, reach, sharp).forEach(({ at, from, to }, i) => {
        if (i === 0) path.moveTo(from[0], from[1]); else path.lineTo(from[0], from[1]);
        path.quadraticCurveTo(at[0], at[1], to[0], to[1]);
      });
      path.closePath();
    }
    return { name, zone, outline: zone.outline, path, label: zoneLabelPoint({ ...zone, name }) };
  });
  return zoneList;
}

/** Where the mouse is over the map (screen px), or null while it is off the map, dragging or on a touch screen. */
let pointer: { x: number; y: number } | null = null;


/** The zone under the mouse, or null. */
function hoveredZone(w: number, h: number): ClientZone | null {
  if (!pointer || dragging) return null;
  return zoneAt(mapZones().map((z) => z.zone), viewX + (pointer.x - w / 2) / zoom, viewY + (pointer.y - h / 2) / zoom);
}

/** The zone under the mouse is lit with the whole land in view, and no more from this much closer. */
const LIT_TO = 1.5;

/** The zones' borders fade out between these two zooms, times the furthest out. */
const BORDERS_FROM = 1.5, BORDERS_TO = 5;

/** The borders of the zones, fading out as the map is zoomed in, the one under the mouse lit while it is not. */
function drawZones(ctx: CanvasRenderingContext2D, w: number, h: number, dpr: number, hovered: ClientZone | null) {
  const zones = mapZones(), shown = 1 - realness(zoom, coverZoom * BORDERS_FROM, coverZoom * BORDERS_TO);
  if (!zones.length || shown <= 0) return;
  // the paths are in tiles: drawn through the view's transform, with line widths in screen px divided by the zoom
  ctx.save();
  ctx.setTransform(dpr * zoom, 0, 0, dpr * zoom, dpr * (w / 2 - viewX * zoom), dpr * (h / 2 - viewY * zoom));
  const light = 1 - realness(zoom, coverZoom, coverZoom * LIT_TO);
  const lit = light > 0 ? zones.find((z) => z.zone === hovered) : undefined;
  if (lit) {
    ctx.globalCompositeOperation = "soft-light";
    ctx.fillStyle = `rgba(255, 244, 214, ${0.28 * light})`;
    ctx.fill(lit.path, "evenodd");
    ctx.globalCompositeOperation = "source-over";
  }
  ctx.lineJoin = "round";
  ctx.strokeStyle = `rgba(243, 223, 174, ${0.4 * shown})`;
  ctx.lineWidth = 1.2 / zoom;
  for (const z of zones) ctx.stroke(z.path);
  if (lit) {
    ctx.strokeStyle = `rgba(255, 246, 223, ${0.35 * light})`;
    ctx.lineWidth = 1.6 / zoom;
    ctx.stroke(lit.path);
  }
  ctx.restore();
}

const FONT = "'Comic Relief', sans-serif";
const HALO = "rgba(30, 24, 14, 0.78)";
/** A name on the map: light letters with a dark edge, read on any ground. */
function write(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color = "#fff6df", edge = 3) {
  ctx.lineJoin = "round";
  ctx.lineWidth = edge;
  ctx.strokeStyle = HALO;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

const widths = new Map<string, number>();
function widthOf(ctx: CanvasRenderingContext2D, text: string): number {
  const key = `${ctx.font}|${ctx.letterSpacing}|${text}`;
  let width = widths.get(key);
  if (width === undefined) {
    if (widths.size > 2000) widths.clear();
    widths.set(key, (width = ctx.measureText(text).width));
  }
  return width;
}

/** The painted land (worldmapart.ts), and what it was painted from. */
let painted: { image: HTMLImageElement; outlines: string; land: LandPainting | null } | null = null;
let paintedHalls: { image: HTMLImageElement; halls: ReturnType<typeof paintHalls> } | null = null;
/** The painting of a map of halls in the rock without zones, such as a dungeon. */
function hallsPainting(): ReturnType<typeof paintHalls> {
  if (!image || uploaded) return null;
  if (paintedHalls?.image !== image) paintedHalls = { image, halls: paintHalls(image, { w: mapW(), h: mapH() }) };
  return paintedHalls.halls;
}
/** What is drawn of such a map over its painting: its tiles' own art once that has loaded. */
function hallsPicture(image: HTMLImageElement): HTMLCanvasElement | HTMLImageElement {
  const sharp = sharpMap(shownMap());
  return (sharp && cutSharpRock(sharp, mapW())) || cutRock(image);
}
function painting(): LandPainting | null {
  if (!image || uploaded || !(inRock || atSea)) return null;
  const zones = mapZones(), land = landOf(zones.map((z) => z.zone));
  if (!land) return inRock ? hallsPainting() : null;
  const outlines = zones.map((z) => `${z.name}:${zoneColor(z.zone)}:${z.zone.bbox.x},${z.zone.bbox.y},${z.zone.bbox.w},${z.zone.bbox.h}:${z.zone.outline.map((ring) => ring.length).join(",")}`).join("|");
  if (painted?.image !== image || painted.outlines !== outlines) {
    const shapes = zones.map((z) => ({ path: z.path, color: zoneColor(z.zone) }));
    painted = { image, outlines, land: (inRock ? paintStone : paintLand)(land, shapes, image, { w: mapW(), h: mapH() }) };
  }
  return painted.land;
}

/** How a named place is marked and written, by its size: `from` is how much closer than the furthest out its name shows. */
const PLACE_LOOK: Record<PlaceSize, { dot: number; font: number; from: number; weight: number }> = {
  large: { dot: 5.5, font: 15, from: 1, weight: 40 },
  medium: { dot: 4, font: 13, from: 1, weight: 25 },
  small: { dot: 3, font: 12, from: 1.9, weight: 0 },
};
const SIZE_ORDER: PlaceSize[] = ["large", "medium", "small"];
/** Pins stand in for the dots from this much closer than the furthest out, and on any map this close. */
const PINS_FROM = 2.4, PINS_ZOOM = 0.25;
/** A place is the town whose houses are within this of it (tiles). */
const PLACE_REACH = 150;
/** Zone names are written until this close: from there the scroll says the zone under the mouse. */
const ZONE_NAMES_TO = 0.6;

interface NamedSpot { name: string; x: number; y: number; size: PlaceSize; town: Town<MapPlace> | null }
let named: NamedSpot[] = [];

/** The named places, each on the town it is the name of; largest first, as a name with no room is left out. */
function readNames(tw: number, th: number): void {
  named = namedPlaces(mapName()).map((place) => {
    const x = place.x / tw, y = place.y / th;
    let town: Town<MapPlace> | null = null, near = PLACE_REACH;
    for (const other of towns) {
      const far = Math.hypot(other.x - x, other.y - y) - Math.min(PLACE_REACH / 2, other.houses.length);
      if (far < near) { near = far; town = other; }
    }
    return { name: place.name, size: place.size, x: town?.x ?? x, y: town?.y ?? y, town };
  }).sort((a, b) => SIZE_ORDER.indexOf(a.size) - SIZE_ORDER.indexOf(b.size));
}

const ZONE_FONT = 22, LEVEL_FONT = 13;
let zoneSpots: { key: string; spots: Map<string, { x: number; y: number }> } | null = null;

/** How much a zone's name keeps off a quest's mark or a dungeon's, beside the weights of the named places (PLACE_LOOK). */
const MARK_WEIGHT = 60;

/** Where each zone's name goes: worked out once for the furthest out it is drawn, off the towns named from there, the quest marks and the dungeons. */
function zoneSpotsFor(ctx: CanvasRenderingContext2D, zones: MapZone[], scale: number): Map<string, { x: number; y: number }> {
  const tw = shownMap()?.tilewidth || 16, th = shownMap()?.tileheight || 16;
  const icons = questSpots().map((spot) => ({ x: Math.round(spot.x / tw), y: Math.round(spot.y / th), weight: MARK_WEIGHT }))
    .concat(markersOfKind("dungeon", mapName()).map((spot) => ({ x: Math.round(spot.x / tw), y: Math.round(spot.y / th), weight: MARK_WEIGHT })));
  const key = `${icons.map((spot) => `${spot.x},${spot.y}`).join(" ")}|${mapName()}|${coverZoom.toFixed(4)}|${scale.toFixed(2)}|${worldMapVersion()}|${named.length}|${zones.map((z) => z.name).join("|")}`;
  if (zoneSpots?.key === key) return zoneSpots.spots;
  const spots = new Map<string, { x: number; y: number }>();
  const marks = named.map((spot) => ({ x: spot.x, y: spot.y, weight: PLACE_LOOK[spot.size].weight })).filter((mark) => mark.weight > 0).concat(icons);
  const names: Array<{ x: number; y: number; width: number }> = [];
  for (const z of zones) {
    const width = widthOf(ctx, z.name);
    const at = zoneNameSpot(z.label, coverZoom, width, 40 * scale, (x, y) => zoneAt([z.zone], x, y) !== null, marks, names);
    names.push({ ...at, width });
    spots.set(z.name, at);
  }
  zoneSpots = { key, spots };
  return spots;
}

/** Names are smaller on a small screen, where all of the land is small too. */
const nameScale = (w: number, h: number) => Math.min(1, Math.max(0.62, Math.min(w, h * 1.6) / 1000));

/** The zones' names with their levels: the room each takes, and what writes it. */
function zoneNames(ctx: CanvasRenderingContext2D, w: number, h: number): Array<{ box: Box; write: () => void }> {
  const toX = (ix: number) => w / 2 + (ix - viewX) * zoom, toY = (iy: number) => h / 2 + (iy - viewY) * zoom;
  const zones = zonesDrawn(mapName()) ? mapZones().filter((z) => z.name) : [];
  const list: Array<{ box: Box; write: () => void }> = [], scale = nameScale(w, h);
  ctx.save();
  if (zoom < ZONE_NAMES_TO) {
    ctx.font = `${Math.round(ZONE_FONT * scale)}px ${FONT}`;
    ctx.letterSpacing = "1px";
    const spots = zoneSpotsFor(ctx, zones, scale);
    for (const z of zones) {
      const at = spots.get(z.name) ?? z.label, sx = toX(at.x), sy = toY(at.y), half = widthOf(ctx, z.name) / 2;
      if (sx < -half || sy < -30 || sx > w + half || sy > h + 30) continue;
      if (Math.max(z.zone.bbox.w, z.zone.bbox.h) * zoom < 60) continue;
      const levels = levelWords(z.zone.levels);
      const box = { left: sx - half - 3, right: sx + half + 3, top: sy - 13, bottom: sy + (levels ? 26 : 13) };
      list.push({ box, write: () => {
        ctx.textAlign = "center";
        ctx.font = `${Math.round(ZONE_FONT * scale)}px ${FONT}`;
        ctx.letterSpacing = "1px";
        write(ctx, z.name, sx, sy, "#ffe2a0", 4);
        ctx.letterSpacing = "0px";
        if (!levels) return;
        ctx.font = `${Math.round(LEVEL_FONT * scale)}px ${FONT}`;
        write(ctx, levels, sx, sy + 18 * scale);
      } });
    }
  }
  ctx.restore();
  return list;
}

/** Writes the places' names where they have room, then the zones' names over everything. */
function drawNames(ctx: CanvasRenderingContext2D, w: number, h: number, taken: Box[], pins: boolean, zones: Array<{ write: () => void }>) {
  const toX = (ix: number) => w / 2 + (ix - viewX) * zoom, toY = (iy: number) => h / 2 + (iy - viewY) * zoom;
  const scale = nameScale(w, h);
  ctx.save();
  ctx.textBaseline = "middle";
  for (const spot of named) {
    const look = PLACE_LOOK[spot.size];
    if (zoom < coverZoom * look.from && !pins) continue;
    const sx = toX(spot.x), sy = toY(spot.y);
    if (sx < -80 || sy < -20 || sx > w + 80 || sy > h + 20) continue;
    ctx.font = `${Math.round(look.font * scale) + (pins ? 1 : 0)}px ${FONT}`;
    const radius = pins && spot.town ? townPinRadius(spot.town.houses.length) : look.dot;
    // a pin's head is over the spot it marks: the name is beside the head
    const beside = besideMark(sx, pins && spot.town ? sy - radius * 1.75 : sy, radius, widthOf(ctx, spot.name), 15, taken);
    if (!beside) continue;
    taken.push(beside.box);
    ctx.textAlign = beside.align;
    write(ctx, spot.name, beside.x, beside.y);
  }
  for (const zone of zones) zone.write();
  ctx.restore();
}

/** What the scroll says: the zone under the mouse, or why there is no map yet. With neither it is away. */
function sayWhere(hovered: ClientZone | null, state: string) {
  if (!scrollEl || !nameEl || !lineEl) return;
  const name = hovered?.name ?? "";
  const line = !image ? (state === "missing" ? "No world map for this area" : "Loading map...") : levelWords(hovered?.levels);
  scrollEl.hidden = !name && !line;
  if (nameEl.textContent !== name) nameEl.textContent = name;
  if (lineEl.textContent !== line) lineEl.textContent = line;
}

/** The sea goes on round the map: the page behind the canvas shows it. */
let atSea = false;
/** The map is caves in solid rock: the rock is painted as stone, and the caves are drawn over it. */
let inRock = false;
/** Whether the map that is shown is a dungeon: one that lies in a world. */
const isDungeon = (): boolean => parentMapOf(mapName()) !== null;

/** Fades the map's water into the sea round it, so the map's sides are not to be seen on a screen wider than the map. */
function fadeSides(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const land = atSea ? landOf(mapZones().map((z) => z.zone)) : null;
  if (!land) return;
  const fades = shoreFades(land, mapW(), mapH());
  const left = w / 2 - viewX * zoom, top = h / 2 - viewY * zoom, right = left + mapW() * zoom, bottom = top + mapH() * zoom;
  ctx.save();
  ctx.globalCompositeOperation = "destination-out";
  /** All past the side goes, and less and less from there to `to`. */
  const fade = (x0: number, y0: number, x1: number, y1: number, box: [number, number, number, number]) => {
    if (box[2] <= 0 || box[3] <= 0) return;
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    for (const t of [0, 0.25, 0.5, 0.75, 1]) g.addColorStop(t, `rgba(0, 0, 0, ${1 - t * t * (3 - 2 * t)})`);
    ctx.fillStyle = g;
    ctx.fillRect(...box);
  };
  // (from 1 px inside, as the picture's last px is only partly covered)
  const reach = (tiles: number) => Math.max(1, tiles * zoom);
  const inLeft = left + 1 + reach(fades.left), inTop = top + 1 + reach(fades.top), inRight = right - 1 - reach(fades.right), inBottom = bottom - 1 - reach(fades.bottom);
  fade(left + 1, 0, inLeft, 0, [0, 0, inLeft, h]);
  fade(0, top + 1, 0, inTop, [0, 0, w, inTop]);
  fade(right - 1, 0, inRight, 0, [inRight, 0, w - inRight, h]);
  fade(0, bottom - 1, 0, inBottom, [0, inBottom, w, h - inBottom]);
  ctx.restore();
}

/** Picks up the picture uploaded for the map or the shared baked image; fits the view the first time a map's image is there. */
function syncImage(): string {
  const own = uploadedPicture(mapName());
  const b = own.state === "none" ? bakedMap(shownMap()) : null;
  uploaded = own.state === "ready";
  image = own.state === "ready" ? own.image : b?.image ?? null;
  mapScale = b?.scale ?? 1;
  if (image && image !== fitted) {
    fitted = image;
    // the sea round a land, and round anything else the color its own edge has
    atSea = !uploaded && mapZones().length > 0 && seaRound(image);
    inRock = !uploaded && rockRound(image);
    fitView();
    root?.classList.toggle("is-sea", atSea);
    root?.classList.toggle("is-rock", inRock);
    root?.style.setProperty("background", (!atSea && !inRock && edgeColor(image)) || "");
  }
  return b?.state ?? own.state;
}

/** Holds the zoom and the view to the map: never further out than all of it, never off it. */
function keepInside() {
  if (!image) return;
  const w = window.innerWidth, h = window.innerHeight, part = framed(), room = margin();
  coverZoom = Math.min(maxZoom(), wholeZoom(part, w, h, room));
  if (zoom < coverZoom) zoom = coverZoom;
  viewX = heldAxis(viewX, part.x, part.w, w, zoom, room);
  viewY = heldAxis(viewY, part.y, part.h, h, zoom, room);
}

/** Opens with all of the map on the screen. */
function fitView() {
  if (!image || !canvas) return;
  if (over) { zoom = overZoom; return; }
  zoom = 0;
  keepInside();
  // opened with center-on-player on: it zooms in from here, and turning it off comes back to here
  back = null;
  if (follow) { before = { x: viewX, y: viewY, zoom }; followZoom = Math.min(maxZoom(), Math.max(followZoom, coverZoom)); }
}

/** Holds a map that lies over the game with the player's spot on the player: where they stand on the screen. */
function holdOver(dt: number) {
  const at = playerTile(), self = selfPlayer()?.position, w = window.innerWidth, h = window.innerHeight;
  coverZoom = Math.min(maxZoom(), wholeZoom(bounds(), w, h, margin()));
  zoom *= (overZoom / zoom) ** (1 - Math.exp(-dt * 14));
  if (!at) return;
  const on = worldToScreen(self.x, self.y);
  viewX = at.x - (on.x - w / 2) / zoom;
  viewY = at.y - (on.y - h / 2) / zoom;
}

function ease(dt: number) {
  const at = follow ? playerTile() : null, to: View | null = follow ? (at ? { ...at, zoom: followZoom } : null) : back;
  if (!to) return;
  const k = 1 - Math.exp(-dt * 10), toZoom = Math.max(to.zoom, coverZoom);
  viewX += (to.x - viewX) * k; viewY += (to.y - viewY) * k;
  zoom *= (toZoom / zoom) ** k; // by ratio: a zoom looks even when it scales, not when it adds
  if (!follow && Math.abs(Math.log(toZoom / zoom)) < 0.002) {
    // back at the zoom it had (the place may differ a little where the map's edge holds the view): done
    viewX = to.x; viewY = to.y; zoom = toZoom;
    back = null;
  }
}

function draw() {
  if (!open || !canvas || !ctx) return;
  // walked into a building with the map open: it closes (there is no world map indoors, see openWorldMap)
  if (window.mapData?.interior) { closeWorldMap(); return; }
  if (over !== seenThrough()) { layMap(); fitted = null; }
  const state = syncImage();
  const now = performance.now();
  const dt = Math.min(0.1, Math.max(0, (now - lastFrame) / 1000));
  lastFrame = now;
  if (image && over) holdOver(dt);
  else {
    if (image) ease(dt);
    keepInside();
  }
  const dpr = window.devicePixelRatio || 1, w = window.innerWidth, h = window.innerHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const me = selfPlayer();
  if ((me?.party?.length ?? 0) > 1 && partyPlacesDue(now)) sendRequest({ type: "PARTY_PLACES", data: null });
  const hovered = image && !over ? hoveredZone(w, h) : null;
  sayWhere(hovered, state);
  if (image) {
    const toX = (ix: number) => w / 2 + (ix - viewX) * zoom, toY = (iy: number) => h / 2 + (iy - viewY) * zoom;
    const b = bounds();
    ctx.save();
    // from far the painted land, from close the map's own tiles, the one fading into the other; a cave's tiles at every zoom
    const land = over ? null : painting(), real = land && !inRock ? realness(zoom) : 1;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    if (land && (real < 1 || inRock)) ctx.drawImage(land.canvas, toX(land.at.x), toY(land.at.y), land.at.w * zoom, land.at.h * zoom);
    ctx.imageSmoothingEnabled = uploaded || zoom * mapScale < 1;
    // (over the game its tiles' own art, which for a dungeon is its way through alone: until that is in there is nothing to see)
    const picture = uploaded ? image : inRock ? (zoneList.length ? cutRock(image) : hallsPicture(image)) : over ? sharpMap(shownMap()) ?? (isDungeon() ? null : image) : image;
    if (picture) {
      if (!uploaded) ctx.imageSmoothingEnabled = zoom * mapW() < picture.width;
      ctx.globalAlpha = over ? OVER_SHARE : real;
      ctx.drawImage(picture, toX(0), toY(0), mapW() * zoom, mapH() * zoom);
      ctx.globalAlpha = 1;
    }
    if (mapScale > 1 && !uploaded && zoom >= DETAIL_FROM) {
      // the full-detail pieces in view (a piece still loading leaves the coarse image showing)
      ctx.imageSmoothingEnabled = false;
      const left = Math.max(b.x, viewX - w / 2 / zoom), right = Math.min(b.x + b.w - 1, viewX + w / 2 / zoom);
      const top = Math.max(b.y, viewY - h / 2 / zoom), bottom = Math.min(b.y + b.h - 1, viewY + h / 2 / zoom);
      const x0 = Math.max(0, Math.floor(left / DETAIL_TILES)), x1 = Math.min(Math.ceil(mapW() / DETAIL_TILES) - 1, Math.floor(right / DETAIL_TILES));
      const y0 = Math.max(0, Math.floor(top / DETAIL_TILES)), y1 = Math.min(Math.ceil(mapH() / DETAIL_TILES) - 1, Math.floor(bottom / DETAIL_TILES));
      for (let ry = y0; ry <= y1; ry++) for (let rx = x0; rx <= x1; rx++) {
        const piece = mapDetailPiece(rx, ry, shownMap());
        if (piece) ctx.drawImage(inRock ? cutRock(piece) : piece, toX(rx * DETAIL_TILES), toY(ry * DETAIL_TILES), piece.width * zoom, piece.height * zoom);
      }
    }
    fadeSides(ctx, w, h);
    if (!over && zonesDrawn(mapName())) drawZones(ctx, w, h, dpr, hovered);

    const tw = shownMap()?.tilewidth || 16, th = shownMap()?.tileheight || 16;
    // warps: a mark on each with where it leads, a pin on each cave, and a pin on each town, which zoomed in is a house on
    // each of its doors
    const housePicture = getCachedImage(housePictureUrl());
    const houseReady = housePicture.complete && housePicture.naturalWidth > 0;
    const labelled = zoom >= coverZoom * 2;
    const pins = zoom >= Math.min(coverZoom * PINS_FROM, PINS_ZOOM);
    /** What the names may not cover. */
    const taken: Box[] = [];
    const small = `12px ${FONT}`;
    ctx.font = small;
    ctx.textAlign = "center";
    /** Where a spot of the map (tiles) is on the screen, or null when it is not to be seen. */
    const onScreen = (px: number, py: number): { sx: number; sy: number } | null => {
      if (px < b.x || py < b.y || px >= b.x + b.w || py >= b.y + b.h) return null;
      const sx = toX(px), sy = toY(py);
      return sx < -40 || sy < -40 || sx > w + 40 || sy > h + 40 ? null : { sx, sy };
    };
    const drawWarp = (place: MapPlace) => {
      const at = onScreen(place.px, place.py);
      if (!at) return;
      const { sx, sy } = at;
      ctx!.fillStyle = "#7fd0ff";
      ctx!.strokeStyle = "#0b1a26";
      ctx!.lineWidth = 2;
      ctx!.beginPath();
      ctx!.moveTo(sx, sy - 6); ctx!.lineTo(sx + 5, sy); ctx!.lineTo(sx, sy + 6); ctx!.lineTo(sx - 5, sy); ctx!.closePath();
      ctx!.stroke(); ctx!.fill();
      if (labelled) {
        write(ctx!, place.leadsTo, sx, sy - 10, "#cfeeff");
      }
    };
    readPlaces(tw, th);
    readNames(tw, th);
    const zoneWords = zoneNames(ctx, w, h);
    taken.push(...zoneWords.map((name) => name.box));
    /** Seen from far a place is a dot with a light ring. One without a name is left out where a zone's name is written. */
    const dot = (at: { sx: number; sy: number }, radius: number, color: string, hasName = false) => {
      if (!hasName && zoneWords.some(({ box }) => at.sx > box.left - radius && at.sx < box.right + radius && at.sy > box.top - radius && at.sy < box.bottom + radius)) return;
      ctx!.beginPath();
      ctx!.arc(at.sx, at.sy, radius, 0, Math.PI * 2);
      ctx!.fillStyle = color;
      ctx!.fill();
      ctx!.lineWidth = 1.4;
      ctx!.strokeStyle = "#fffaf0";
      ctx!.stroke();
      taken.push({ left: at.sx - radius, right: at.sx + radius, top: at.sy - radius, bottom: at.sy + radius });
    };
    otherWarps.forEach(drawWarp);
    for (const cave of caves) {
      const at = onScreen(cave.px, cave.py);
      if (!at) continue;
      if (pins) drawMapPin(ctx, at.sx, at.sy, markerPinColor("cave"), CAVE_PIN_RADIUS);
      else dot(at, 2, "#2b2a2e");
    }
    const tall = pictureHeight(zoom);
    const sizeOf = new Map(named.map((spot) => [spot.town, PLACE_LOOK[spot.size].dot]));
    // (a named place without houses has a dot of its own, for its name to be beside)
    for (const spot of named) {
      const at = spot.town ? null : onScreen(spot.x, spot.y);
      if (at) dot(at, PLACE_LOOK[spot.size].dot, markerPinColor("house"), true);
    }
    for (const town of towns) {
      if (!pins) {
        const at = onScreen(town.x, town.y);
        // from far, a house on its own is no town
        if (at && (town.houses.length > 1 || sizeOf.has(town))) dot(at, sizeOf.get(town) ?? PLACE_LOOK.small.dot, markerPinColor("house"), sizeOf.has(town));
        continue;
      }
      if (!showsHouses(town.apart, zoom, tall)) {
        const at = onScreen(town.x, town.y);
        if (at) drawMapPin(ctx, at.sx, at.sy, markerPinColor("house"), townPinRadius(town.houses.length));
        continue;
      }
      // (a picture that is not there leaves the plain marks; one still loading leaves nothing yet)
      if (!houseReady) {
        if (housePicture.complete) town.houses.forEach(drawWarp);
        continue;
      }
      for (const place of town.houses) {
        const at = onScreen(place.px, place.py);
        if (!at) continue;
        const top = drawMapPicture(ctx, housePicture, at.sx, toY(place.top), zoom);
        // an inn's house is named, zoomed in; any other house needs no label
        if (labelled && place.label) {
          ctx.font = small;
          write(ctx, place.label, at.sx, top - 4, "#ffe9a8");
        }
      }
    }
    // the dungeons and the raids: their portal's swirl, over the places, each with its name at every zoom
    const swirl = pins ? SWIRL_NEAR : SWIRL_FAR;
    const portals: Array<{ sx: number; sy: number; name: string; raid?: boolean }> = [];
    for (const dungeon of markersOfKind("dungeon", mapName())) {
      const at = onScreen(dungeon.x / tw, dungeon.y / th);
      if (!at) continue;
      drawMapSwirl(ctx, at.sx, at.sy, swirl, dungeon.raid);
      taken.push({ left: at.sx - swirl, right: at.sx + swirl, top: at.sy - swirl, bottom: at.sy + swirl });
      if (dungeon.name) portals.push({ ...at, name: dungeon.name, raid: dungeon.raid });
    }
    ctx.font = `13px ${FONT}`;
    for (const portal of portals) {
      const { x, y, box } = nameRound(portal.sx, portal.sy, swirl, widthOf(ctx, portal.name), taken);
      write(ctx, portal.name, x, y, swirlInk(portal.raid));
      taken.push(box);
    }
    // the entrance of the dungeon that is shown, and once it is cleared its exit: the swirl of the portal, named at every zoom
    for (const way of [...markersOfKind("entrance", mapName()), ...markersOfKind("exit", mapName())]) {
      const at = onScreen(way.x / tw, way.y / th), name = way.kind === "exit" ? "Exit" : "Entrance";
      if (!at) continue;
      drawMapSwirl(ctx, at.sx, at.sy, SWIRL_NEAR, way.raid);
      ctx.font = `13px ${FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      const wide = Math.max(SWIRL_NEAR, widthOf(ctx, name) / 2);
      write(ctx, name, at.sx, at.sy + SWIRL_NEAR + 14, swirlInk(way.raid));
      taken.push({ left: at.sx - wide, right: at.sx + wide, top: at.sy - SWIRL_NEAR, bottom: at.sy + SWIRL_NEAR + 18 });
    }
    // a dungeon's bosses: their heads, each with its name under it
    for (const boss of bossesOf(mapName())) {
      const at = onScreen(boss.x / tw, boss.y / th);
      if (!at || !drawBossHead(ctx, boss, at.sx, at.sy)) continue;
      ctx.font = `13px ${FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      const half = HEAD_SIZE / 2, wide = widthOf(ctx, boss.name) / 2;
      write(ctx, boss.name, at.sx, at.sy + half + 12, boss.dead ? "#b9b2a4" : "#ffd9a0");
      taken.push({ left: at.sx - Math.max(half, wide), right: at.sx + Math.max(half, wide), top: at.sy - half, bottom: at.sy + half + 16 });
    }
    drawNames(ctx, w, h, taken, pins, zoneWords);
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    // tornadoes, where they are now (tornado.ts), over the places and under the player
    for (const spot of tornadoSpots()) {
      const tx = spot.x / tw, ty = spot.y / th;
      if (tx < b.x || ty < b.y || tx >= b.x + b.w || ty >= b.y + b.h) continue;
      const sx = toX(tx), sy = toY(ty);
      if (sx < -40 || sy < -40 || sx > w + 40 || sy > h + 40) continue;
      drawTornadoMark(ctx, sx, sy, labelled);
    }
    // the tracked quests' spots (questmarkers.ts), explore areas as rings: over the places, under the player
    for (const spot of questSpots()) {
      const qx = spot.x / tw, qy = spot.y / th;
      if (qx < b.x || qy < b.y || qx >= b.x + b.w || qy >= b.y + b.h) continue;
      const sx = toX(qx), sy = toY(qy);
      if (sx < -60 || sy < -60 || sx > w + 60 || sy > h + 60) continue;
      drawQuestSpot(ctx, spot, sx, sy, 22, spot.radius ? (spot.radius / tw) * zoom : 0);
    }
    // where the group is going (finder.ts): a pin on the entrance
    const goal = groupSpotOn(shownMap(), selfPlayer()?.position ?? null), goalAt = goal && onScreen(goal.x / tw, goal.y / th);
    if (goalAt) drawMapPin(ctx, goalAt.sx, goalAt.sy, markerPinColor("group"), GROUP_PIN_RADIUS);
    drawBattle(ctx, me, (x, y) => onScreen(x / tw, y / th), taken);
    drawParty(ctx, me, partyPlacesOn(mapName(), dt), (x, y) => onScreen(x / tw, y / th), taken);
    ctx.restore();
    // the player
    const spot = playerTile();
    if (spot) {
      const sx = toX(spot.x), sy = toY(spot.y), pulse = 2 + Math.sin(performance.now() / 250) * 1.5;
      ctx.fillStyle = "rgba(255,214,90,0.35)";
      ctx.beginPath(); ctx.arc(sx, sy, 7 + pulse, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#ffd65a"; ctx.strokeStyle = "#3a2a00"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(sx, sy, 5, 0, Math.PI * 2); ctx.stroke(); ctx.fill();
    }
  }
  raf = requestAnimationFrame(draw);
}

/** The battle the player is in, on its map: its places by who holds them, with the time left of one that is fought over, and the player's side. */
function drawBattle(ctx: CanvasRenderingContext2D, me: any, onScreen: (x: number, y: number) => { sx: number; sy: number } | null, taken: Box[]) {
  const now = battle();
  if (!now || String(mapName()).replace(/\.json$/i, "") !== now.map.replace(/\.json$/i, "")) return;
  for (const mate of battleMates()) {
    const at = mate.name.toLowerCase() === String(me?.username ?? "").toLowerCase() || inPartyOf(me, mate.name) ? null : onScreen(mate.x, mate.y);
    if (!at) continue;
    ctx.fillStyle = sideColor(mate.side); ctx.strokeStyle = "#14100a"; ctx.lineWidth = 2;
    ctx.globalAlpha = mate.dead ? 0.45 : 1;
    ctx.beginPath(); ctx.arc(at.sx, at.sy, 4, 0, Math.PI * 2); ctx.stroke(); ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.font = `13px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  for (const pin of battlePins()) {
    const at = onScreen(pin.place.x, pin.place.y);
    if (!at) continue;
    const size = pin.big ? GROUP_PIN_RADIUS * 1.25 : GROUP_PIN_RADIUS;
    drawMapPin(ctx, at.sx, at.sy, pin.color, size);
    const text = pin.leftMs === null ? pin.place.name : `${pin.place.name} ${clockText(pin.leftMs + 999)}`, half = widthOf(ctx, text) / 2;
    const box = { left: at.sx - half, right: at.sx + half, top: at.sy + 2, bottom: at.sy + 18 };
    // (names that would lie over each other when the whole map is small are left out, but for those fought over)
    if (pin.leftMs === null && taken.some((other) => other.left < box.right && other.right > box.left && other.top < box.bottom && other.bottom > box.top)) continue;
    write(ctx, text, at.sx, at.sy + 15, "#fff1da");
    taken.push(box);
  }
}

/** The color of the party, as on the minimap and over their heads. */
const PARTY_COLOR = "#00ff88";

/** The party members on the map that is shown, each a dot with their name beside it where there is room. */
function drawParty(ctx: CanvasRenderingContext2D, me: any, places: Array<{ name: string; x: number; y: number }>, onScreen: (x: number, y: number) => { sx: number; sy: number } | null, taken: Box[]) {
  ctx.font = `13px ${FONT}`;
  ctx.textBaseline = "middle";
  const names: Array<() => void> = [];
  for (const place of places) {
    if (!inPartyOf(me, place.name)) continue; // they left the party since the last answer
    // one the client sees walk is where it sees them
    const near: any = Array.from(cache.players).find((p: any) => p.username?.toLowerCase() === place.name.toLowerCase());
    const at = onScreen(near?.position?.x ?? place.x, near?.position?.y ?? place.y);
    if (!at) continue;
    ctx.fillStyle = PARTY_COLOR; ctx.strokeStyle = "#04331d"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(at.sx, at.sy, 5, 0, Math.PI * 2); ctx.stroke(); ctx.fill();
    const beside = besideMark(at.sx, at.sy, 5, widthOf(ctx, place.name), 15, taken);
    if (!beside) continue;
    taken.push(beside.box);
    names.push(() => { ctx.textAlign = beside.align; write(ctx, place.name, beside.x, beside.y, "#b9ffdc"); });
  }
  for (const name of names) name();
}

function drawTornadoMark(ctx: CanvasRenderingContext2D, x: number, y: number, labelled: boolean) {
  const now = performance.now() / 1000, pulse = (now * 0.8) % 1;
  ctx.strokeStyle = `rgba(255, 70, 50, ${(0.85 * (1 - pulse)).toFixed(3)})`;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y - 8, 9 + pulse * 10, 0, Math.PI * 2); ctx.stroke();
  // the funnel: wide at the top, narrow at the foot, each band swaying a little after the one above
  const bands = 5;
  ctx.lineCap = "round";
  for (let i = 0; i < bands; i++) {
    const f = i / (bands - 1), bandY = y - 17 + i * 4, half = 9 - f * 6.5;
    const sway = Math.sin(now * 3 - i * 0.9) * 1.6 * f;
    ctx.strokeStyle = "rgba(0, 0, 0, 0.85)"; ctx.lineWidth = 4.5;
    ctx.beginPath(); ctx.moveTo(x - half + sway, bandY); ctx.lineTo(x + half + sway, bandY); ctx.stroke();
    ctx.strokeStyle = i % 2 ? "#c9cbd1" : "#eef0f4"; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(x - half + sway, bandY); ctx.lineTo(x + half + sway, bandY); ctx.stroke();
  }
  if (labelled) {
    ctx.font = `12px ${FONT}`;
    ctx.textAlign = "center";
    write(ctx, "Tornado", x, y - 24, "#ffb4a8");
  }
}

export function isWorldMapOpen(): boolean {
  return open;
}

export function openWorldMap() {
  if (window.mapData?.interior) return;
  build();
  if (!root) return;
  open = true;
  root.style.display = "block";
  fitted = null; // refit on every open
  layMap();
  startPartyPlaces();
  lastFrame = performance.now();
  syncImage();
  if (raf === null) raf = requestAnimationFrame(draw);
}

export function closeWorldMap() {
  open = false;
  dragging = false;
  pointer = null;
  pinch = 0;
  back = null;
  if (root) root.style.display = "none";
  if (raf !== null) { cancelAnimationFrame(raf); raf = null; }
}

export function toggleWorldMap() {
  if (open) closeWorldMap(); else openWorldMap();
}
