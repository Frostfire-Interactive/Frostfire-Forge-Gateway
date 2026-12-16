import { sendRequest, cachedPlayerId } from "./socket.js";
import Cache from "./cache.js";
import { openInventory, stopMovement } from "./input.js";
import { canvasDpr, worldToScreen, worldZoom } from "./worldzoom.js";
import { drawKeyBadge, PLAIN_BADGE } from "./keybadge.js";
import { showNotification } from "./notifications.js";
import { clampCount, makeRequest, nearestStation, offeredRows, openRequest, progressOf, recipeGroups, stationAt, stationBox, type Box, type CraftProgress, type OfferedRecipe, type RecipeRow, type StationSpot } from "./craftingrules.js";
import { itemFrame } from "./itemframe.js";
import { madeWhere } from "./professionrules.js";

// Crafting stations (a forge, an anvil, ...) stand on the map as mailboxes do. Walking up to one and pressing interact,
// or clicking it, opens a window of the recipes the player knows there; the server checks the player stands at it.

const cache = Cache.getInstance();

interface Kind { id: string; label: string; spriteUrl: string; size: number }
interface Offer { station: string; label: string; recipes: OfferedRecipe[]; countMax: number }

/** How much further (px) than a station's reach the player may walk before the window closes. */
const CLOSE_SLACK = 40;
/** How long (ms) an unanswered "Make" keeps the buttons off: the server says nothing when they cannot begin now. */
const ANSWER_WAIT = 1500;

/** A phone or a tablet: no mouse, so no hover. */
const TOUCH = window.matchMedia?.("(hover: none) and (pointer: coarse)").matches ?? false;

/** The stations of the map the player is on, how near one has to be to use it (px), and how each kind is drawn. */
let placed: { map: string; list: StationSpot[]; range: number } = { map: "", list: [], range: 0 };
const kinds = new Map<string, { label: string; size: number; picture: HTMLImageElement | null }>();
let offer: Offer | null = null;
let popup: HTMLDivElement | null = null;
/** A "Make" was sent and is not answered yet. */
let asked: ReturnType<typeof setTimeout> | null = null;
/** What is being made, as the server last said. */
let progress: CraftProgress | null = null;
/** The other windows with recipes in them (professions.ts), drawn again when what is being made changes. */
const watchers: Array<() => void> = [];
/** How many to make, typed beside each recipe, kept while the window is drawn again. */
const counts = new Map<number, number>();

const mapName = (map: unknown) => String(map ?? "").replace(".json", "").toLowerCase();

function me(): any {
  return Array.from(cache.players).find((player: any) => player.id === cachedPlayerId);
}

/** Where the player stands, on the map loaded. */
function playerSpot(): { map: string; x: number; y: number } | null {
  const player = me();
  if (!player) return null;
  return {
    map: String((window as any).mapData?.name ?? ""),
    x: Number(player.position?.x ?? player.renderPosition?.x),
    y: Number(player.position?.y ?? player.renderPosition?.y),
  };
}

/** The stations of a map: none until the server has said where they are. */
function stationsOf(map: unknown): StationSpot[] {
  return placed.map === mapName(map) ? placed.list : [];
}

/** How big a kind of station is drawn. */
function boxOf(station: string): Box {
  const kind = kinds.get(station);
  return stationBox(kind?.size, kind?.picture?.naturalWidth ?? 0, kind?.picture?.naturalHeight ?? 0);
}

/** Whether the crafting window is open. */
export function isCraftingOpen(): boolean {
  return offer !== null;
}

// ------------------------------------------------------------------ stations

/** Where the stations of a map stand, and how each kind is drawn (CRAFT_STATIONS). */
export function setCraftStations(data: { map: string; stations: StationSpot[]; kinds?: Kind[]; range: number }) {
  if (!data || !Array.isArray(data.stations)) return;
  for (const kind of Array.isArray(data.kinds) ? data.kinds : []) {
    const held = kinds.get(kind.id);
    let picture = held?.picture ?? null;
    if ((picture?.dataset.url ?? "") !== kind.spriteUrl) {
      picture = null;
      if (kind.spriteUrl) {
        picture = new Image();
        picture.dataset.url = kind.spriteUrl;
        picture.crossOrigin = "anonymous";
        picture.src = kind.spriteUrl;
      }
    }
    kinds.set(kind.id, { label: kind.label, size: kind.size, picture });
  }
  placed = { map: mapName(data.map), list: data.stations, range: Number(data.range) || 0 };
}

/** The stations as they are placed now, for the profession editor, which loads after they were sent. Null before any were. */
export function sentStations(): { map: string; stations: StationSpot[]; kinds: Kind[]; range: number } | null {
  return placed.map ? { map: placed.map, stations: placed.list, kinds: [], range: placed.range } : null;
}

/** The station drawn under a point of the world (a click), if any. */
export function craftStationAt(worldX: number, worldY: number, slop = 0): StationSpot | null {
  const at = playerSpot();
  return at ? stationAt(stationsOf(at.map), boxOf, worldX, worldY, slop) : null;
}

/** Opens the station drawn under a point of the world. False when there is none. */
export function openStationAt(worldX: number, worldY: number, slop = 0): boolean {
  const spot = craftStationAt(worldX, worldY, slop);
  if (!spot) return false;
  sendRequest(openRequest(spot));
  return true;
}

/** Whether the player stands at a station. */
export function nearStation(): boolean {
  const at = playerSpot();
  return !!at && nearestStation(stationsOf(at.map), at.x, at.y, placed.range) !== null;
}

/** Opens the station the player stands at. False when there is none in reach. */
export function openNearestStation(): boolean {
  const at = playerSpot();
  const spot = at ? nearestStation(stationsOf(at.map), at.x, at.y, placed.range) : null;
  if (!spot) return false;
  sendRequest(openRequest(spot));
  return true;
}

/** The stations of a map, each to be drawn among the characters at its foot. */
(window as any).craftStationsHere = (map: unknown): StationSpot[] => stationsOf(map);

/** Draws one station, in world coordinates: a shadow, and its picture standing on its foot (or its name's first letter). */
(window as any).drawCraftStation = (ctx: CanvasRenderingContext2D, spot: StationSpot) => {
  const { width, height } = boxOf(spot.station);
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(spot.x, spot.y - 2, width * 0.45, Math.max(5, width * 0.15), 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(0, 0, 0, 0.3)";
  ctx.fill();
  const kind = kinds.get(spot.station);
  const picture = kind?.picture;
  if (picture?.complete && picture.naturalWidth > 0) {
    ctx.drawImage(picture, spot.x - width / 2, spot.y - height, width, height);
  } else {
    ctx.fillStyle = "rgba(60, 40, 20, 0.85)";
    ctx.fillRect(spot.x - width / 2, spot.y - height, width, height);
    ctx.fillStyle = "#FFF1DA";
    ctx.font = `bold ${height / 2}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText((kind?.label ?? spot.station).charAt(0).toUpperCase(), spot.x, spot.y - height / 2);
  }
  // While the profession editor is open (professioneditor.ts): a frame round each, gold round the picked one.
  const mark = (window as any).professionEditorMark?.(spot);
  if (mark) {
    ctx.setLineDash(mark === "picked" ? [] : [4, 3]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = mark === "picked" ? "#ffd700" : "rgba(255, 241, 218, 0.8)";
    ctx.strokeRect(spot.x - width / 2 - 3, spot.y - height - 3, width + 6, height + 6);
  }
  ctx.restore();
};

/** The interact key over the station the player stands at. */
(window as any).renderCraftStationHint = (ctx: CanvasRenderingContext2D, npcNear: boolean) => {
  if (offer || npcNear || TOUCH) return;
  const at = playerSpot();
  const spot = at ? nearestStation(stationsOf(at.map), at.x, at.y, placed.range) : null;
  if (!spot) return;
  const dpr = canvasDpr();
  const screen = worldToScreen(spot.x, spot.y - boxOf(spot.station).height - 14);
  drawKeyBadge(ctx, screen.x * dpr, screen.y * dpr, "interact", dpr * worldZoom(), PLAIN_BADGE);
};

// Walking away from every station of the open kind closes the window. Past the radius the server refuses anyway.
(window as any).updateCraftProximity = (playerX: number, playerY: number) => {
  if (!offer) return;
  const at = playerSpot();
  const same = at ? stationsOf(at.map).filter((spot) => spot.station === offer!.station) : [];
  if (!nearestStation(same, playerX, playerY, placed.range + CLOSE_SLACK)) closeCrafting();
};

// ---------------------------------------------------------------- the window

function onKey(event: KeyboardEvent) {
  if (!popup) return;
  const focused = document.activeElement as HTMLElement | null;
  const typing = !!focused && popup.contains(focused) && focused.tagName === "INPUT";
  if (event.code === "Escape") {
    event.stopPropagation();
    if (typing) focused!.blur();
    else closeCrafting();
    return;
  }
  if (typing) event.stopPropagation();
}

/** Draws a window again whenever what is being made changes. */
export function onCraftChange(draw: () => void): void {
  watchers.push(draw);
}

function drawAll() {
  render();
  for (const draw of watchers) draw();
}

function answered() {
  if (asked) clearTimeout(asked);
  asked = null;
}

const line = (text: string, className: string): HTMLSpanElement => {
  const made = document.createElement("span");
  made.className = className;
  made.innerText = text;
  return made;
};

function button(text: string, className: string, click: () => void): HTMLButtonElement {
  const made = document.createElement("button");
  made.type = "button";
  made.className = className;
  made.innerText = text;
  made.addEventListener("click", click);
  return made;
}

/** How many to make, and the button that makes them at `station` ("" for a recipe made anywhere). */
function makeControls(row: RecipeRow, countMax: number, station: string): HTMLElement[] {
  const most = Math.max(1, Math.min(countMax, row.most));
  const amount = document.createElement("input");
  amount.className = "craft-amount";
  amount.type = "number";
  amount.min = "1";
  amount.max = String(most);
  amount.value = String(clampCount(counts.get(row.id) ?? 1, most));
  amount.setAttribute("aria-label", `How many ${row.name} to make`);
  amount.addEventListener("change", () => {
    const count = clampCount(amount.value, most);
    amount.value = String(count);
    counts.set(row.id, count);
  });

  const make = button("Make", "craft-make craft-button", () => {
    if (asked || progress?.active || !row.canMake) return;
    asked = setTimeout(() => {
      asked = null;
      drawAll();
    }, ANSWER_WAIT);
    sendRequest(makeRequest(row.id, clampCount(amount.value, most), station));
    drawAll();
  });
  make.disabled = !row.canMake;
  // one thing at a time
  if (asked || progress?.active) make.disabled = true;
  return [amount, make];
}

/** A recipe: what it makes, what it needs and, at `station` or when it is made anywhere, making it. */
function recipeRow(row: RecipeRow, countMax: number, station: string | null): HTMLElement {
  const box = document.createElement("div");
  box.className = "craft-row craft-recipe" + (row.canMake ? "" : " craft-row-short");

  const head = document.createElement("div");
  head.className = "craft-head";
  head.appendChild(line(row.count > 1 ? `${row.name} (x${row.count})` : row.name, `craft-name${row.color ? ` craft-${row.color}` : ""}`));
  const now = progressOf(progress, row.id);
  const elsewhere = station === null ? madeWhere(row.station, (id) => kinds.get(id)?.label ?? null) : null;
  if (now) head.append(line(now.text, "craft-progress"), button("Stop", "craft-button danger", () => sendRequest({ type: "CRAFT_STOP", data: null })));
  else if (elsewhere) head.appendChild(line(elsewhere, "craft-where"));
  else head.append(...makeControls(row, countMax, station ?? ""));

  const needs = document.createElement("div");
  needs.className = "craft-materials";
  for (const material of row.materials) needs.appendChild(line(`${material.item} ${material.have}/${material.need}`, `craft-material${material.short ? " short" : ""}`));
  for (const tool of row.tools) needs.appendChild(line(`Needs ${tool.item}`, `craft-material craft-tool${tool.missing ? " short" : ""}`));
  if (row.level) needs.appendChild(line(row.level.text, `craft-material craft-tool${row.level.short ? " short" : ""}`));
  if (row.seconds > 0) needs.appendChild(line(`${row.seconds} s`, "craft-time"));
  const body = document.createElement("div");
  body.className = "craft-body";
  body.append(head, needs);
  box.append(itemFrame(row.iconUrl, row.quality, 34, row.makes), body);
  return box;
}

/** A list of recipes, by profession and skill. `station` is where they are made, or null to say it of each. */
export function craftList(recipes: OfferedRecipe[], countMax: number, station: string | null, none: string): HTMLDivElement {
  const list = document.createElement("div");
  list.className = "craft-list";
  const groups = recipeGroups(recipes);
  if (groups.length === 0) list.appendChild(Object.assign(document.createElement("p"), { className: "craft-none", innerText: none }));
  for (const group of groups) {
    if (groups.length > 1) list.appendChild(line(group.profession ?? "Other recipes", "craft-group"));
    list.append(...offeredRows(group.recipes).map((row) => recipeRow(row, countMax, station)));
  }
  return list;
}

function render() {
  if (!offer || !popup) return;
  (popup.querySelector("h2") as HTMLElement).innerText = offer.label || "Crafting";
  const before = popup.querySelector(".craft-list") as HTMLElement;
  const list = craftList(offer.recipes, offer.countMax, offer.station, "You know no recipe made here.");
  const scrolled = before.scrollTop;
  before.replaceWith(list);
  list.scrollTop = scrolled;
}

function build(): HTMLDivElement {
  const made = document.createElement("div");
  made.id = "craft-window";
  made.className = "ui";
  made.setAttribute("role", "dialog");
  made.setAttribute("aria-label", "Crafting");
  const title = document.createElement("h2");
  const list = document.createElement("div");
  list.className = "craft-list";
  const close = button("Close", "craft-button danger", closeCrafting);
  const buttons = document.createElement("div");
  buttons.className = "button-container";
  buttons.appendChild(close);
  made.append(title, list, buttons);
  made.addEventListener("contextmenu", (event) => event.preventDefault());
  return made;
}

/** The recipes a station offers (CRAFT_RECIPES): opens the window the first time, and the bags with it. */
export function showCraftRecipes(data: Offer) {
  if (!data || !Array.isArray(data.recipes)) return;
  const opening = offer === null || offer.station !== data.station;
  offer = { station: String(data.station), label: String(data.label ?? ""), recipes: data.recipes, countMax: Math.max(1, Number(data.countMax) || 1) };
  answered();
  if (!popup) {
    popup = build();
    document.body.appendChild(popup);
    document.addEventListener("keydown", onKey, true);
  }
  if (opening) {
    counts.clear();
    stopMovement();
    openInventory();
  }
  render();
}

/** How a craft went (CRAFT_RESULT): said either way; the recipes that follow are drawn again. */
export function craftResult(data: { ok: boolean; message: string }) {
  answered();
  if (data?.message) showNotification(data.message, true, false);
  drawAll();
}

/** How far what is being made is (CRAFT_PROGRESS), and that it has ended. */
export function craftProgress(data: CraftProgress) {
  if (!data) return;
  answered();
  progress = data.active ? data : null;
  drawAll();
}

export function closeCrafting() {
  offer = null;
  popup?.remove();
  popup = null;
  document.removeEventListener("keydown", onKey, true);
}
