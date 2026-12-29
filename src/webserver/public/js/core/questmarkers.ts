import { textShadowCss } from "./textshadow.js";
import Cache from "./cache.js";
import { cachedPlayerId } from "./socket.js";
import { getScreenView, worldToScreenCss } from "./skeletons.js";
import { isSelfDead, isSelfGhost } from "./death.js";
import { getCachedImage } from "./images.js";
import { trackedQuestPlaces, type QuestPlace } from "./quest.js";
import { warpsToMark, type QuestWarp } from "./questwarps.js";
import { groupEntrance } from "./finder.js";
import { edgeSpot, isUnder, uiBoxes } from "./screenedge.js";

/**
 * Quest markers, the way death markers show the body: where the tracked quests send the player, all drawn with the quest
 * "?". An unfinished kill objective marks where its creature spawns, an unfinished explore objective its point (and area
 * as a ring on the maps), and a quest ready to turn in the NPCs that end it. They show on the minimap and the world map,
 * and on the game screen: the "?" at its edge, or in front of the UI there, with the distance while the spot is off screen or under the UI, bobbing over it while it is
 * on, unless it is an NPC, which shows its own "?" over its head. A quest with no spot on this map is marked at the warp
 * here that comes out nearest to one. The places come from the server (quests/places.ts on the engine, quest.ts here).
 */

/** A spot of a tracked quest on this map, or the warp here toward a map it has one on. */
export interface QuestSpot {
  questId: number;
  x: number;
  y: number;
  /** An explore objective's area, in pixels. */
  radius: number | null;
  /** The NPC standing there (turning the quest in). */
  npcId?: number;
}

/** A tracked quest's nearest spot to the player on this map, with its name. */
export interface QuestMark extends QuestSpot {
  name: string;
}

const QUEST_COLOR = "#ffd100";
const EDGE_MARGIN = 44;
/** The quest "?", the one over an NPC that ends a quest. */
const QUESTION_MARK = "/img/ui/ui-quest-complete.png";

const mapKey = (name: unknown): string => String(name ?? "").replaceAll(".json", "").trim().toLowerCase();
const hasPoint = (p: QuestPlace): boolean => p.x !== null && p.y !== null && Number.isFinite(p.x) && Number.isFinite(p.y);

function selfPlayer(): any | null {
  return Array.from(Cache.getInstance().players).find((p: any) => p.id === cachedPlayerId) ?? null;
}

/** Nothing is marked while the player is dead or a ghost: the way back to the body is marked then. */
function hidden(): boolean {
  return isSelfDead() || isSelfGhost();
}

/** The warps on a map. */
function warpsOf(map: any): QuestWarp[] {
  const warps = map?.warps;
  if (!warps) return [];
  return (Object.values(warps) as any[]).filter((warp) => warp?.position).map((warp) => ({
    map: mapKey(warp.map),
    at: { x: warp.position.x + (warp.size?.width ?? 0) / 2, y: warp.position.y + (warp.size?.height ?? 0) / 2 },
    out: { x: Number(warp.x) || 0, y: Number(warp.y) || 0 },
    part: warp.part,
  }));
}

/** Each tracked quest's spots on the map the player is on. */
export const questSpotsHere = (): QuestSpot[] => questSpotsOn((window as any).mapData, selfPlayer()?.position ?? null);

/** Each tracked quest's spots on a map: its own places there, or, with none there, the way toward each map it has places on (questwarps.ts). `from` is where the player is on it. */
export function questSpotsOn(map: any, from: { x: number; y: number } | null): QuestSpot[] {
  if (hidden()) return [];
  const here = mapKey(map?.name);
  if (!here) return [];
  const out: QuestSpot[] = [];
  let warps: QuestWarp[] | null = null;
  for (const quest of trackedQuestPlaces()) {
    const local = quest.places.filter((p) => mapKey(p.map) === here && hasPoint(p));
    if (local.length) {
      for (const p of local) out.push({ questId: quest.questId, x: Number(p.x), y: Number(p.y), radius: p.radius, npcId: p.npcId });
      continue;
    }
    // On this map with nowhere to stand (a whole-map explore objective, done on arrival): nothing to point to.
    if (quest.places.some((p) => mapKey(p.map) === here)) continue;
    warps ??= warpsOf(map);
    const elsewhere = quest.places.map((p) => ({ map: mapKey(p.map), x: hasPoint(p) ? Number(p.x) : null, y: hasPoint(p) ? Number(p.y) : null, part: p.part })).filter((p) => p.map);
    for (const w of warpsToMark(warps, elsewhere, from)) out.push({ questId: quest.questId, x: w.x, y: w.y, radius: null });
  }
  return out;
}

/** Where on a map the entrance is of the dungeon the player's group goes to (finder.ts): its own spot, or the warp there toward the map it is on. */
export function groupSpotOn(map: any, from: { x: number; y: number } | null): { x: number; y: number } | null {
  const way = hidden() ? null : groupEntrance(), here = mapKey(map?.name);
  if (!way || !here) return null;
  if (mapKey(way.map) === here) return { x: way.x, y: way.y };
  return warpsToMark(warpsOf(map), [{ map: mapKey(way.map), x: way.x, y: way.y }], from)[0] ?? null;
}

/** Each tracked quest's nearest spot to the player on this map: the one the game screen points to. */
export function questMarks(): QuestMark[] {
  const from = selfPlayer()?.position;
  if (!from) return [];
  const names = new Map(trackedQuestPlaces().map((q) => [q.questId, q.name]));
  const best = new Map<number, { spot: QuestSpot; distance: number }>();
  for (const spot of questSpotsHere()) {
    const distance = Math.hypot(spot.x - from.x, spot.y - from.y);
    const held = best.get(spot.questId);
    if (!held || distance < held.distance) best.set(spot.questId, { spot, distance });
  }
  return [...best.values()].map(({ spot }) => ({ ...spot, name: names.get(spot.questId) ?? "" }));
}

/**
 * Draws a quest spot on a map canvas at (x, y): an explore area as a ring when it has a radius (`radiusPx` on this
 * canvas), then the "?", or a yellow dot until it has loaded.
 */
export function drawQuestSpot(ctx: CanvasRenderingContext2D, spot: QuestSpot, x: number, y: number, size: number, radiusPx = 0): void {
  if (radiusPx > 2) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, radiusPx, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255, 209, 0, 0.15)";
    ctx.fill();
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = "rgba(255, 209, 0, 0.85)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }
  const picture = getCachedImage(QUESTION_MARK);
  if (picture.complete && picture.naturalWidth > 0) {
    const h = size, w = (picture.naturalWidth / picture.naturalHeight) * h;
    ctx.drawImage(picture, x - w / 2, y - h / 2, w, h);
    return;
  }
  ctx.beginPath();
  ctx.arc(x, y, size / 4, 0, Math.PI * 2);
  ctx.fillStyle = QUEST_COLOR;
  ctx.fill();
  ctx.strokeStyle = "#3a2a00";
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

// ------------------------------------------------------------ the game screen

const edges = new Map<number, HTMLElement>();
const pointers = new Map<number, HTMLElement>();

function dropAll(list: Map<number, HTMLElement>, keep: ReadonlySet<number>): void {
  for (const [id, el] of list) {
    if (keep.has(id)) continue;
    el.remove();
    list.delete(id);
  }
}

const MARK_HEIGHT = 28;

function questionMark(): HTMLImageElement {
  const img = document.createElement("img");
  img.src = QUESTION_MARK;
  img.alt = "";
  img.draggable = false;
  img.style.cssText = `display:block;margin:0 auto;height:${MARK_HEIGHT}px;width:auto;image-rendering:pixelated;filter:drop-shadow(0 0 4px rgba(0,0,0,0.8));`;
  return img;
}

/** The question mark at the screen's edge, clear of the UI, on the way to the spot, with the quest's name and how far it is. */
function showEdge(mark: QuestMark, pos: { x: number; y: number }, distance: number): void {
  let el = edges.get(mark.questId);
  if (!el) {
    el = document.createElement("div");
    el.className = "quest-edge";
    el.style.cssText = "position:fixed;left:0;top:0;pointer-events:none;z-index:53;text-align:center;";
    const name = document.createElement("div");
    const dist = document.createElement("div");
    const text = "font:bold 11px 'Comic Relief',sans-serif;color:#FFF3C4;white-space:nowrap;" +
      textShadowCss("1px 1px 2px #000, -1px -1px 2px #000, 1px -1px 2px #000, -1px 1px 2px #000");
    name.style.cssText = `margin-top:2px;max-width:150px;overflow:hidden;text-overflow:ellipsis;${text}`;
    dist.style.cssText = text;
    el.append(questionMark(), name, dist);
    document.body.appendChild(el);
    edges.set(mark.questId, el);
  }
  const words = `${Math.round(distance)}m:${mark.name}`;
  if ((el as any)._words !== words) {
    (el as any)._words = words;
    const [, name, dist] = Array.from(el.children) as HTMLElement[];
    name.textContent = mark.name;
    dist.textContent = `${Math.round(distance)}m`;
    (el as any)._half = { x: Math.ceil(el.offsetWidth / 2), y: Math.ceil(el.offsetHeight / 2) };
  }
  // All of it on the screen, however long the name is.
  const half = (el as any)._half as { x: number; y: number };
  const margin = { x: Math.max(EDGE_MARGIN, half.x + 6), y: Math.max(EDGE_MARGIN, half.y + 6) };
  const at = edgeSpot(pos, { width: window.innerWidth, height: window.innerHeight }, half, margin, uiBoxes());
  const place = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px) translate(-50%, -50%)`;
  if ((el as any)._place === place) return;
  (el as any)._place = place;
  el.style.transform = place;
}

/** The question mark bobbing over a spot on screen that is not an NPC (an NPC shows its own over its head). */
function showPointer(mark: QuestMark, pos: { x: number; y: number }): void {
  let el = pointers.get(mark.questId);
  if (!el) {
    el = document.createElement("div");
    el.className = "quest-pointer";
    el.style.cssText = "position:fixed;left:0;top:0;pointer-events:none;z-index:53;";
    el.appendChild(questionMark());
    document.body.appendChild(el);
    pointers.set(mark.questId, el);
  }
  const bob = Math.round(4 * Math.sin(performance.now() / 250));
  el.style.transform = `translate(${Math.round(pos.x)}px, ${Math.round(pos.y - 30 + bob)}px) translate(-50%, -100%)`;
}

/** Called each frame by the renderer: places, moves or removes the arrows on the game screen. */
export function tickQuestMarkers(): void {
  const view = getScreenView();
  const from = selfPlayer()?.position;
  const marks = view && from ? questMarks() : [];
  const edged = new Set<number>(), pointed = new Set<number>();
  for (const mark of marks) {
    const pos = worldToScreenCss(mark.x, mark.y, view!);
    const offscreen =
      pos.x < EDGE_MARGIN || pos.x > window.innerWidth - EDGE_MARGIN ||
      pos.y < EDGE_MARGIN || pos.y > window.innerHeight - EDGE_MARGIN || isUnder(pos, uiBoxes());
    if (offscreen) {
      showEdge(mark, pos, Math.hypot(mark.x - from.x, mark.y - from.y));
      edged.add(mark.questId);
    } else if (mark.npcId === undefined) {
      showPointer(mark, pos);
      pointed.add(mark.questId);
    }
    // An NPC on screen is not marked: it shows its own quest mark over its head.
  }
  dropAll(edges, edged);
  dropAll(pointers, pointed);
}
