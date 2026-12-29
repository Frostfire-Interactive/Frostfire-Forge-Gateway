import { sendRequest, cachedPlayerId, itemsByName } from "./socket.js";
import Cache from "./cache.js";
import { config } from "../web/global.js";
import { getCachedImage } from "./images.js";
import { setupItemTooltip } from "./tooltip.js";
import { applyItemFrame } from "./itemframe.js";
import { expectAuction } from "./auction.js";

export interface QuestObjectiveDef {
  id: number;
  quest_id: number;
  type: string;
  target: string;
  required_count: number;
  description: string | null;
}

/** Where a tracked quest sends the player (the server's QUEST_PLACES): a creature's spawn point or an explore point for an objective, or an NPC that ends it. */
export interface QuestPlace {
  map: string;
  /** No point (x and y null): a whole-map explore objective. */
  x: number | null;
  y: number | null;
  /** An explore objective's area, in pixels. */
  radius: number | null;
  /** Where an NPC stands. */
  npcId?: number;
  /** The part of its map's open ground it is in (questwarps.ts). */
  part?: number;
}

export interface QuestPlacesDef {
  questId: number;
  objectives: Array<{ objectiveId: number; places: QuestPlace[] }>;
  turnIn: QuestPlace[];
}

export interface QuestRewardDef {
  id: number;
  quest_id: number;
  item_name: string;
  quantity: number;
  is_choice: boolean;
  /** The item's details, sent with the quest: shown for an item the player does not hold, as the bags would. */
  item?: any;
}

export interface QuestDef {
  id: number;
  name: string;
  zone: string | null;
  offer_text: string;
  description: string;
  progress_text: string;
  completion_text: string;
  required_level: number;
  quest_level: number;
  xp_reward: number;
  copper_reward: number;
  repeatable: string;
  next_quest_id: number | null;
  objectives: QuestObjectiveDef[];
  rewards: QuestRewardDef[];
  prerequisites: number[];
}

export interface QuestEntry {
  quest_id: number;
  state: string;
  accepted_at: number;
  completed_at: number;
  times_completed: number;
  progress: Record<number, number>;
}

const MAX_TRACKED = 5;
/** How near a player must stand to an NPC to talk to it, in world pixels: the game setting, once the server has sent it. */
let npcReach = 60;

export const reachOfNpc = (): number => npcReach;

export function setNpcReach(given: unknown): void {
  const n = Number(given);
  if (given !== null && given !== undefined && Number.isFinite(n) && n > 0) npcReach = n;
}

const state = {
  active: [] as QuestEntry[],
  completed: [] as number[],
  defs: new Map<number, QuestDef>(),
  markers: new Map<number, string>(),
  markerMap: "",
  tracked: new Set<number>(),
  // Where each tracked quest sends the player, as the server last sent it (handleQuestPlaces).
  places: new Map<number, QuestPlacesDef>(),
  selectedQuestId: null as number | null,
  lastNpcId: null as number | null,
  nearestNpcId: null as number | null,
};

function escapeHtml(text: unknown): string {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function selfPlayer(): any | null {
  const cache = Cache.getInstance();
  const players = cache.players instanceof Map ? Array.from(cache.players.values()) : Array.from(cache.players || []);
  return players.find((p: any) => p.id === cachedPlayerId) || null;
}

export function selfLevel(): number {
  const level = Number(selfPlayer()?.stats?.level);
  return Number.isFinite(level) && level > 0 ? level : 1;
}

export function formatNpcText(text: unknown): string {
  const raw = String(text ?? "");
  if (!raw.includes("${")) return raw;
  const self: any = selfPlayer();
  return raw.replace(/\$\{player\.([A-Za-z0-9_.]+)\}/g, (match: string, path: string) => {
    if (!self) return match;
    let value: unknown;
    if (path === "name") {
      value = self.username;
    } else if (path === "level") {
      value = self.stats?.level;
    } else {
      let cur: any = self;
      for (const part of path.split(".")) {
        if (cur === null || cur === undefined) break;
        cur = cur[part];
      }
      value = cur;
    }
    if (value === undefined || value === null) return match;
    if (typeof value === "object") return match;
    return String(value);
  });
}

export function getQuest(id: number): QuestDef | undefined {
  return state.defs.get(Number(id));
}

export function getEntry(questId: number): QuestEntry | undefined {
  return state.active.find((e) => e.quest_id === Number(questId));
}

export function getActiveQuests(): QuestEntry[] {
  return state.active;
}

export function cacheQuestDef(quest: QuestDef): void {
  if (quest && quest.id !== undefined && quest.id !== null) {
    state.defs.set(Number(quest.id), quest);
  }
}

export function getSelectedQuestId(): number | null {
  return state.selectedQuestId;
}

export function setSelectedQuestId(id: number | null): void {
  state.selectedQuestId = id;
}

export function isTracked(questId: number): boolean {
  return state.tracked.has(Number(questId));
}

export function toggleTracked(questId: number): void {
  const id = Number(questId);
  if (state.tracked.has(id)) {
    state.tracked.delete(id);
  } else {
    state.tracked.add(id);
    while (state.tracked.size > MAX_TRACKED) {
      const oldest = state.tracked.values().next().value as number | undefined;
      if (oldest === undefined) break;
      state.tracked.delete(oldest);
    }
  }
  saveTracked();
  askForPlaces();
  renderTracker();
}

// ------------------------------------------------------------ which quests are tracked, kept per character

/**
 * The player's own choice: a quest is tracked once, when it is accepted (while there is room), and after that only
 * when the player tracks it. The choice is kept in this browser for each character, so an untracked quest stays so
 * across visits. A character seen here for the first time starts with its active quests tracked, up to the most.
 */
const TRACKED_KEY = "frostfire.trackedQuests";
/** The character whose choice `state.tracked` holds, once known. */
let trackedOwner: string | null = null;
let restoreTimer: ReturnType<typeof setTimeout> | null = null;

function storedChoices(): Record<string, number[]> {
  try {
    const stored = JSON.parse(localStorage.getItem(TRACKED_KEY) || "{}");
    return stored && typeof stored === "object" && !Array.isArray(stored) ? stored : {};
  } catch {
    return {};
  }
}

function characterKey(): string | null {
  const name = String(selfPlayer()?.username ?? "").trim().toLowerCase();
  return name || null;
}

function saveTracked(): void {
  if (!trackedOwner) return;
  const all = storedChoices();
  all[trackedOwner] = [...state.tracked];
  try {
    localStorage.setItem(TRACKED_KEY, JSON.stringify(all));
  } catch {
    // Kept for this visit only.
  }
}

/** Only quests still in the log stay tracked. */
function dropInactiveTracked(): void {
  for (const id of Array.from(state.tracked)) {
    if (!state.active.some((e) => e.quest_id === id)) state.tracked.delete(id);
  }
}

/**
 * Takes up the character's kept choice once the character is known (the log can arrive before the player does), trying
 * again shortly until then. A character with no kept choice starts with its active quests tracked.
 */
function restoreTracked(tries = 0): void {
  if (restoreTimer) { clearTimeout(restoreTimer); restoreTimer = null; }
  const key = characterKey();
  if (!key) {
    if (tries < 40) restoreTimer = setTimeout(() => restoreTracked(tries + 1), 250);
    return;
  }
  if (key === trackedOwner) return;
  trackedOwner = key;
  const kept = storedChoices()[key];
  if (Array.isArray(kept)) {
    state.tracked = new Set(kept.map(Number).filter((id) => state.active.some((e) => e.quest_id === id)).slice(0, MAX_TRACKED));
  } else {
    state.tracked.clear();
    for (const entry of state.active) {
      if (state.tracked.size >= MAX_TRACKED) break;
      state.tracked.add(entry.quest_id);
    }
  }
  saveTracked();
  askForPlaces(true);
  refreshViews();
}

// ------------------------------------------------------------ places (quest markers, questmarkers.ts)

let placesAskedFor = "";
let placesTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Asks the server where the tracked quests send the player, a moment after the last change so a burst of changes
 * (a login, a quest accepted and tracked) is one ask. `again` asks even when the tracked quests are the ones last asked
 * for: a quest that changed state or was replaced keeps its id.
 */
function askForPlaces(again = false): void {
  const ids = [...state.tracked].sort((a, b) => a - b);
  const key = ids.join(",");
  if (!again && key === placesAskedFor) return;
  placesAskedFor = key;
  for (const id of state.places.keys()) if (!state.tracked.has(id)) state.places.delete(id);
  if (placesTimer) clearTimeout(placesTimer);
  placesTimer = setTimeout(() => {
    placesTimer = null;
    if (ids.length === 0) return;
    sendRequest({ type: "QUEST_PLACES", data: { questIds: ids } });
  }, 300);
}

export function handleQuestPlaces(data: any): void {
  for (const quest of Array.isArray(data?.quests) ? data.quests : []) {
    const id = Number(quest?.questId);
    if (!state.tracked.has(id)) continue;
    state.places.set(id, {
      questId: id,
      objectives: Array.isArray(quest.objectives) ? quest.objectives : [],
      turnIn: Array.isArray(quest.turnIn) ? quest.turnIn : [],
    });
  }
  // The tracker names who a ready quest goes back to from these.
  renderTracker();
}

/**
 * Each tracked quest and where it sends the player now: the NPCs that end it once it is ready to turn in, otherwise
 * the places of its kill and explore objectives not done yet. A quest with nowhere to go is left out.
 */
export function trackedQuestPlaces(): Array<{ questId: number; name: string; turnIn: boolean; places: QuestPlace[] }> {
  const out: Array<{ questId: number; name: string; turnIn: boolean; places: QuestPlace[] }> = [];
  for (const id of state.tracked) {
    const entry = getEntry(id);
    const known = state.places.get(id);
    if (!entry || !known) continue;
    const name = getQuest(id)?.name ?? "";
    if (entry.state === "ready") {
      if (known.turnIn.length) out.push({ questId: id, name, turnIn: true, places: known.turnIn });
      continue;
    }
    const required = new Map((getQuest(id)?.objectives ?? []).map((o) => [Number(o.id), Number(o.required_count) || 1]));
    const places = known.objectives
      .filter((o) => (Number(entry.progress?.[o.objectiveId]) || 0) < (required.get(Number(o.objectiveId)) ?? 1))
      .flatMap((o) => (Array.isArray(o.places) ? o.places : []));
    if (places.length) out.push({ questId: id, name, turnIn: false, places });
  }
  return out;
}

export function objectiveLabel(objective: QuestObjectiveDef): string {
  if (objective.description) return objective.description;
  if (objective.type === "kill") return `Slay ${objective.target}`;
  if (objective.type === "collect") return `${objective.target}`;
  if (objective.type === "talk") return "Talk to quest giver";
  return `Explore ${objective.target}`;
}

export function objectiveText(quest: QuestDef, entry: QuestEntry | undefined): string[] {
  return (quest.objectives || []).map((o) => {
    const count = Math.min(Number(entry?.progress?.[o.id]) || 0, o.required_count);
    const done = count >= o.required_count;
    return `${objectiveLabel(o)} ${count}/${o.required_count}${done ? " ✓" : ""}`;
  });
}

function findItemDetails(itemName: string): any | undefined {
  const key = String(itemName).toLowerCase();
  const byName = itemsByName.get(itemName) || itemsByName.get(key);
  if (byName) return byName;
  const cache = Cache.getInstance();
  const inventory = Array.isArray(cache.inventory) ? cache.inventory : [];
  return inventory.find((i: any) => String(i?.name || i?.item || "").toLowerCase() === key);
}

export function iconUrlForItem(itemName: string): string {
  const url = findItemDetails(itemName)?.iconUrl;
  if (url) return url;
  return `${config.ASSET_SERVER_URL}/icon?name=${encodeURIComponent(itemName)}`;
}

export function rewardItemDetails(itemName: string, quantity: number, item?: any): any {
  const details = findItemDetails(itemName) ?? item;
  if (details) return { ...details, quantity };
  return { name: itemName, quantity };
}

// Reward icon slot reusing the .slot markup so item tooltips work for free.
export function makeRewardSlot(itemName: string, quantity: number, opts?: { choice?: boolean; selected?: boolean; onClick?: () => void; item?: any }): HTMLDivElement {
  // The item as the bags have it, else as the quest was sent with it (an item the player does not hold).
  const details = findItemDetails(itemName) ?? opts?.item;
  const slot = document.createElement("div");
  slot.className = "quest-reward-slot ui" + (opts?.choice ? " choice" : "") + (opts?.selected ? " selected" : "");
  // Same quality border as inventory and loot windows.
  applyItemFrame(slot, details?.quality);
  slot.dataset.itemName = itemName;
  const img = getCachedImage(details?.iconUrl || iconUrlForItem(itemName));
  slot.appendChild(img);
  if (quantity > 1) {
    const qty = document.createElement("span");
    qty.className = "quest-reward-qty";
    qty.textContent = String(quantity);
    slot.appendChild(qty);
  }
  setupItemTooltip(slot, () => rewardItemDetails(itemName, quantity, opts?.item));
  if (opts?.onClick) {
    slot.addEventListener("click", (e) => {
      e.stopPropagation();
      opts.onClick!();
    });
  }
  return slot;
}

// ------------------------------------------------------------ tracker HUD

const TRACKER_FOLDED_KEY = "questTrackerFolded";
let trackerFolded = (() => {
  try { return localStorage.getItem(TRACKER_FOLDED_KEY) === "1"; } catch { return false; }
})();

/** The name of an NPC that ends a quest, if the map holds one (the places the server sent name it by id). */
function turnInName(questId: number): string | null {
  const ids = (state.places.get(questId)?.turnIn ?? []).map((p) => p.npcId).filter((id): id is number => id !== undefined);
  if (!ids.length) return null;
  const npcs: any[] = Array.from((Cache.getInstance() as any).npcs ?? []);
  for (const id of ids) {
    const name = String(npcs.find((n) => Number(n?.id) === Number(id))?.name ?? "").trim();
    if (name) return name;
  }
  return null;
}

function trackerEl<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  el.className = `${className} ui`;
  if (text !== undefined) el.textContent = text;
  return el;
}

/** The tracked quests on the right of the screen: a header that folds the list, then each quest and what is left of it. */
export function renderTracker(): void {
  const el = document.getElementById("quest-tracker");
  if (!el) return;
  const tracked = state.active.filter((e) => state.tracked.has(e.quest_id) && getQuest(e.quest_id)).slice(0, MAX_TRACKED);
  if (tracked.length === 0) {
    el.style.display = "none";
    el.innerHTML = "";
    return;
  }
  el.style.display = "block";
  el.innerHTML = "";
  el.classList.toggle("folded", trackerFolded);

  const head = trackerEl("button", "qt-head");
  head.type = "button";
  head.title = trackerFolded ? "Show tracked quests" : "Hide tracked quests";
  head.setAttribute("aria-expanded", String(!trackerFolded));
  head.append(trackerEl("span", "qt-head-title", "Quests"), trackerEl("span", "qt-head-count", `${tracked.length}/${MAX_TRACKED}`), trackerEl("span", "qt-head-fold"));
  head.addEventListener("click", () => {
    trackerFolded = !trackerFolded;
    try { localStorage.setItem(TRACKER_FOLDED_KEY, trackerFolded ? "1" : "0"); } catch { /* private mode: folding lasts the session */ }
    renderTracker();
  });
  el.appendChild(head);
  if (trackerFolded) return;

  const list = trackerEl("div", "qt-list");
  for (const entry of tracked) {
    const quest = getQuest(entry.quest_id)!;
    const ready = entry.state === "ready";
    const item = trackerEl("div", "qt-quest" + (ready ? " ready" : ""));
    const title = trackerEl("button", "qt-title");
    title.type = "button";
    title.title = "Open in the quest log";
    const mark = trackerEl("span", "qt-mark");
    if (ready) {
      const icon = document.createElement("img");
      icon.src = "/img/ui/ui-quest-complete.png";
      icon.alt = "";
      icon.draggable = false;
      mark.appendChild(icon);
    }
    title.append(mark, trackerEl("span", "qt-name", quest.name));
    title.addEventListener("click", () => {
      setSelectedQuestId(quest.id);
      import("./questlog.js").then((m) => m.openQuestLog(quest.id));
    });
    item.appendChild(title);

    if (ready) {
      const who = turnInName(quest.id);
      item.appendChild(trackerEl("div", "qt-obj qt-return", who ? `Return to ${who}` : "Ready to turn in"));
    } else {
      for (const o of quest.objectives || []) {
        const need = Math.max(1, Number(o.required_count) || 1);
        const have = Math.min(Number(entry.progress?.[o.id]) || 0, need);
        const row = trackerEl("div", "qt-obj" + (have >= need ? " done" : ""));
        row.append(trackerEl("span", "qt-count", `${have}/${need}`), document.createTextNode(` ${objectiveLabel(o)}`));
        if (need > 1 && have < need) {
          const bar = trackerEl("span", "qt-bar");
          const fill = trackerEl("span", "qt-bar-fill");
          fill.style.width = `${Math.round((have / need) * 100)}%`;
          bar.appendChild(fill);
          row.appendChild(bar);
        }
        item.appendChild(row);
      }
    }
    list.appendChild(item);
  }
  el.appendChild(list);
}

// ------------------------------------------------------------ markers

export function setMarkers(map: string, markers: Record<number, string>): void {
  state.markerMap = String(map || "").replace(".json", "");
  state.markers = new Map(
    Object.entries(markers || {}).map(([id, marker]) => [Number(id), String(marker)])
  );
}

export function getMarker(npcId: number): string | null {
  return state.markers.get(Number(npcId)) || null;
}

// ------------------------------------------------------------ NPC interact

export function updateNpcInteraction(playerX: number, playerY: number, playerMap: string): void {
  const cache = Cache.getInstance();
  const npcs = cache.npcs || [];
  const nmap = (playerMap || "").replace(".json", "").toLowerCase();
  let nearestId: number | null = null;
  let nearestDist = Infinity;
  for (const npc of npcs) {
    if (!npc || npc.hidden) continue;
    const npcMap = String((npc as any).map ?? "").replace(".json", "").toLowerCase();
    // World NPCs carry no map field; only filter when both sides name one.
    if (npcMap && nmap && npcMap !== nmap) continue;
    const nx = Number(npc.position?.x);
    const ny = Number(npc.position?.y);
    if (!Number.isFinite(nx) || !Number.isFinite(ny)) continue;
    const d = Math.hypot(playerX - nx, playerY - ny);
    if (d < nearestDist && d <= npcReach) {
      nearestDist = d;
      nearestId = Number(npc.id);
    }
  }
  state.nearestNpcId = Number.isFinite(nearestId as number) ? nearestId : null;
}

export function hasQuestBusiness(npcId: number): boolean {
  if (state.markers.get(Number(npcId))) return true;
  const target = String(npcId);
  for (const entry of state.active) {
    const quest = state.defs.get(entry.quest_id);
    if (!quest?.objectives) continue;
    for (const o of quest.objectives) {
      if (o.type === "talk" && String(o.target) === target) {
        const count = Number(entry.progress?.[o.id]) || 0;
        if (count < o.required_count) return true;
      }
    }
  }
  return false;
}

function npcGossipLines(npcId: number): string[] {
  const npc = (Cache.getInstance().npcs || []).find((n: any) => Number(n.id) === Number(npcId));
  const raw = typeof (npc as any)?.gossip === "string" ? (npc as any).gossip : "";
  return raw.split("\n").map((s: string) => s.trim()).filter(Boolean);
}

export function hasGossip(npcId: number): boolean {
  return npcGossipLines(npcId).length > 0;
}

/** Whether the NPC sells things (the server says so when it sends the NPC). */
export function isVendor(npcId: number): boolean {
  const npc = (Cache.getInstance().npcs || []).find((n: any) => Number(n.id) === Number(npcId));
  return (npc as any)?.vendor === true;
}

/** Whether the NPC keeps an inn the player can make their home (the server says so when it sends the NPC). */
export function isInnkeeper(npcId: number): boolean {
  const npc = (Cache.getInstance().npcs || []).find((n: any) => Number(n.id) === Number(npcId));
  return (npc as any)?.innkeeper === true;
}

/** Whether the NPC runs an auction house (the server says so when it sends the NPC). */
export function isAuctioneer(npcId: number): boolean {
  const npc = (Cache.getInstance().npcs || []).find((n: any) => Number(n.id) === Number(npcId));
  return (npc as any)?.auctioneer === true;
}

/** Whether the NPC teaches a profession (the server says so when it sends the NPC). */
export function isTrainer(npcId: number): boolean {
  const npc = (Cache.getInstance().npcs || []).find((n: any) => Number(n.id) === Number(npcId));
  return (npc as any)?.trainer === true;
}

/** Interactable when the NPC has gossip to share, quest business, things to sell, an inn, an auction house, or a profession to teach. */
export function canInteractWith(npcId: number): boolean {
  return hasGossip(npcId) || hasQuestBusiness(npcId) || isVendor(npcId) || isInnkeeper(npcId) || isAuctioneer(npcId) || isTrainer(npcId);
}

/** Talks to the nearest NPC in reach. True when there was one to talk to. */
export function tryInteractNpc(): boolean {
  if (state.nearestNpcId === null || state.nearestNpcId === undefined) return false;
  if (!canInteractWith(state.nearestNpcId)) return false;
  state.lastNpcId = state.nearestNpcId;
  talkTo(state.nearestNpcId);
  return true;
}

/** Talks to this NPC, as the interact key does to the nearest: false when it has nothing for the player or is out of reach. */
export function interactWithNpc(npc: any): boolean {
  const id = Number(npc?.id);
  if (!npc || npc.hidden || npc.sound_npc || !canInteractWith(id)) return false;
  const self = selfPlayer();
  const px = Number(self?.position?.x);
  const py = Number(self?.position?.y);
  if (Number.isFinite(px) && Number.isFinite(py)) {
    if (Math.hypot(px - Number(npc.position.x), py - Number(npc.position.y)) > npcReach) return false;
  }
  state.lastNpcId = id;
  talkTo(id);
  return true;
}

/** Sends the talk to an NPC: the server answers with what opens, or with none, and then the NPC says its line (questframe.ts onGossip). An auctioneer answers with its auction house, which is waited for first so the window opens when it arrives. */
function talkTo(npcId: number) {
  if (isAuctioneer(npcId)) {
    const npc = (Cache.getInstance().npcs || []).find((n: any) => Number(n.id) === Number(npcId));
    expectAuction(npcId, (npc as any)?.name ?? null);
  }
  sendRequest({ type: "NPC_INTERACT", data: { npcId } });
}

const isTouchDevice = () =>
  typeof window !== "undefined" &&
  window.matchMedia("(hover: none) and (pointer: coarse)").matches;

export function tryTapInteractNpcAt(worldX: number, worldY: number): boolean {
  if (!isTouchDevice()) return false;
  const cache = Cache.getInstance();
  const slop = 24;
  const npc = (cache.npcs || []).find((n: any) => {
    if (!n || n.hidden) return false;
    const nx = Number(n.position?.x);
    const ny = Number(n.position?.y);
    if (!Number.isFinite(nx) || !Number.isFinite(ny)) return false;
    return (
      worldX >= nx - 16 - slop && worldX <= nx + 32 + slop &&
      worldY >= ny - 24 - slop && worldY <= ny + 48 + slop
    );
  });
  return interactWithNpc(npc);
}

(window as any).updateNpcInteraction = updateNpcInteraction;

export function getNearestNpcId(): number | null {
  return state.nearestNpcId;
}

export function getLastNpcId(): number | null {
  return state.lastNpcId;
}

export function setLastNpcId(id: number | null): void {
  state.lastNpcId = id;
}

// ------------------------------------------------------------ view refresh

export function refreshQuestViews(): void {
  refreshViews();
}

function refreshViews(): void {
  renderTracker();
  import("./questframe.js").then((m) => {
    try {
      m.refreshOpenFrame();
    } catch {
      // Frame module not ready.
    }
  });
  import("./questlog.js").then((m) => {
    try {
      m.refreshOpenLog();
    } catch {
      // Log module not ready.
    }
  });
}

// ------------------------------------------------------------ packet entry

export function handleQuestLog(data: any): void {
  const before = new Set(state.active.map((e) => e.quest_id));
  state.active = Array.isArray(data?.active) ? data.active : [];
  state.completed = Array.isArray(data?.completed) ? data.completed : [];
  for (const quest of data?.definitions || []) {
    if (quest && quest.id !== undefined) state.defs.set(Number(quest.id), quest);
  }
  const key = characterKey();
  if (trackedOwner && key === trackedOwner) {
    // The same character's log sent again: a quest new to it was just accepted.
    for (const entry of state.active) if (!before.has(entry.quest_id)) trackAccepted(entry.quest_id);
    dropInactiveTracked();
    saveTracked();
  } else {
    dropInactiveTracked();
    restoreTracked();
  }
  askForPlaces(true);
  refreshViews();
}

/** A quest just accepted is tracked while there is room. */
function trackAccepted(questId: number): void {
  if (state.tracked.size < MAX_TRACKED) state.tracked.add(Number(questId));
}

export function handleQuestLogEntry(data: any): void {
  const quest = data?.quest;
  if (quest && quest.id !== undefined) state.defs.set(Number(quest.id), quest);
  const entry = data?.entry as QuestEntry | null;
  if (entry) {
    const accepted = !state.active.some((e) => e.quest_id === entry.quest_id);
    state.active = state.active.filter((e) => e.quest_id !== entry.quest_id);
    state.active.push(entry);
    state.completed = state.completed.filter((id) => id !== entry.quest_id);
    if (accepted) trackAccepted(entry.quest_id);
  } else if (data?.removed && quest) {
    const id = Number(quest.id);
    state.active = state.active.filter((e) => e.quest_id !== id);
    if (!state.completed.includes(id)) state.completed.push(id);
    state.tracked.delete(id);
  }
  dropInactiveTracked();
  saveTracked();
  askForPlaces(true);
  refreshViews();
  if (entry && (entry.state === "active" || entry.state === "ready")) {
    import("./questframe.js").then((m) => {
      try {
        m.closeOfferIfAccepted(entry.quest_id);
      } catch {
        // Frame module not ready.
      }
    });
  }
}

export function handleQuestProgress(data: any): void {
  const questId = Number(data?.questId);
  const entry = getEntry(questId);
  if (!entry) return;
  for (const update of data?.updates || []) {
    entry.progress[Number(update.objectiveId)] = Number(update.count) || 0;
    if (update.questReady) entry.state = "ready";
    // (an item given away again: the quest is not ready any more)
    else if (entry.state === "ready" && Number(update.count) < Number(update.required)) entry.state = "active";
  }
  const quest = getQuest(questId);
  if (quest && !state.tracked.has(questId) && state.tracked.size < MAX_TRACKED) {
    state.tracked.add(questId);
  }
  askForPlaces();
  refreshViews();
}

export function handleQuestMarkers(data: any): void {
  setMarkers(String(data?.map || ""), (data?.markers || {}) as Record<number, string>);
}

export { escapeHtml };
