import type { CastState } from "./castbar.js";
import { barPicture } from "./platebars.js";
import { smoothContext } from "./smoothcanvas.js";
import { sendRequest, cachedPlayerId } from "./socket.js";
import { BIND_CONFIRM, equipData, needsBindConfirm, rowOf, slotEntries } from "./inventoryrows.js";
import { confirmDialog } from "./toolkit.js";
import Cache from "./cache.js";
import { stopStatPreview } from "./preview.js";
const cache = Cache.getInstance();
import { cast } from "./input.js";
import { castName } from "./castname.js";
import { hideItemTooltip, setupItemTooltip, removeItemTooltip, setupSpellTooltip, formatDuration } from "./tooltip.js";
import { config } from "../web/global.js";
import { itemForSlot, placeItemOnHotbar, refreshHotbarItems, useItem } from "./consumables.js";
import { placeHotbar } from "./hotbarplacement.js";
import { keepPartyTarget, partyAbsorb, updateFarPartyTargetStats } from "./partytarget.js";
import { hasName } from "./names.js";
import { toZoomedPx, zoomOf } from "./uiscale.js";
import { openGameContext, worldContext } from "./gamecanvas.js";
import { HotbarSaves, layoutSlots } from "./hotbarsaves.js";
import { isPermanent, withEndTimes } from "./effecttime.js";
import { showStun } from "./stunmark.js";
import { isLook } from "./classlooks.js";
const statUI = document.getElementById("stat-screen") as HTMLDivElement;
const friendsListUI = document.getElementById("friends-list-container") as HTMLDivElement;
const inventoryUI = document.getElementById("inventory") as HTMLDivElement;
const spellBookUI = document.getElementById("spell-book-container") as HTMLDivElement;
const collectablesUI = document.getElementById("collectables-container") as HTMLDivElement;
const questFrameUI = document.getElementById("quest-frame-container") as HTMLDivElement;
const questLogUI = document.getElementById("quest-log-container") as HTMLDivElement;
const questTrackerUI = document.getElementById("quest-tracker") as HTMLDivElement;
const pauseMenu = document.getElementById("pause-menu-container") as HTMLDivElement;
const menuElements = ["options-menu-container"];
const chatInput = document.getElementById("chat-input") as HTMLInputElement;
const canvas = document.getElementById("game") as HTMLCanvasElement;
// (see-through on the mobile renderer, whose map is drawn under it: gamecanvas.ts)
const ctx = openGameContext(canvas);
const fpsSlider = document.getElementById("fps-slider") as HTMLInputElement;
const healthBar = document.getElementById("health-progress-bar") as HTMLDivElement;
const manaBar = document.getElementById("mana-progress-bar") as HTMLDivElement;
const absorptionOverlayCanvas = document.getElementById("absorption-overlay-canvas") as HTMLCanvasElement;
const absorptionOverlayCtx = absorptionOverlayCanvas ? absorptionOverlayCanvas.getContext("2d") : null;
if (absorptionOverlayCanvas) {
  absorptionOverlayCanvas.width = 179;
  absorptionOverlayCanvas.height = 16;
}
const xpBar = document.getElementById("xp-bar") as HTMLDivElement;
/** The numbers on the bars of the hotbar, which show while the mouse is over it (game.css). */
const barValues = { health: document.getElementById("health-bar-value"), mana: document.getElementById("mana-bar-value"), xp: document.getElementById("xp-bar-value") };
const musicSlider = document.getElementById("music-slider") as HTMLInputElement;
const effectsSlider = document.getElementById("effects-slider") as HTMLInputElement;
const ambienceSlider = document.getElementById("ambience-slider") as HTMLInputElement;
const weatherSlider = document.getElementById("weather-slider") as HTMLInputElement;
const mutedCheckbox = document.getElementById("muted-checkbox") as HTMLInputElement;
/** Settings: take a corpse's loot at once, without the loot window (creatureloot.ts). */
const autoLootCheckbox = document.getElementById("auto-loot-checkbox") as HTMLInputElement;
/** Settings: no lightning flashes or other flicker (accessibility.ts). */
const epilepsyCheckbox = document.getElementById("epilepsy-checkbox") as HTMLInputElement;
const overlay = document.getElementById("overlay") as HTMLDivElement;
const optionsMenu = document.getElementById("options-menu-container") as HTMLDivElement;
const friendsList = document.getElementById("friends-list-content") as HTMLDivElement;
const friendsListSearch = document.getElementById("friends-list-search") as HTMLInputElement;
const onlinecount = document.getElementById("onlinecount") as HTMLDivElement;
const progressBar = document.getElementById("progress-bar") as HTMLDivElement;
const progressBarContainer = document.getElementById("progress-bar-container") as HTMLDivElement;
const loadingHint = document.querySelector<HTMLSpanElement>("#loading-screen .loading-hint");

/** What the loading screen says it is loading, under "Loading". */
function setLoadingHint(text: string): void {
  if (loadingHint && loadingHint.textContent !== text) loadingHint.textContent = text;
}
const loadingEyebrow = document.querySelector<HTMLSpanElement>("#loading-screen .loading-eyebrow");

/** The loading screen's heading over the hint: "Loading", or "In queue" while the login waits its turn. */
function setLoadingEyebrow(text: string): void {
  if (loadingEyebrow && loadingEyebrow.textContent !== text) loadingEyebrow.textContent = text;
}
const inventoryGrid = document.getElementById("grid") as HTMLDivElement;
const chatMessages = document.getElementById("chat-messages") as HTMLDivElement;
const loadingScreen = document.getElementById("loading-screen");
const usernameLabel = document.getElementById("stats-screen-username-label") as HTMLDivElement;
const levelLabel = document.getElementById("stats-screen-level-label") as HTMLDivElement;
const damageLabel = document.getElementById("stats-screen-damage-label") as HTMLDivElement;
const resilienceLabel = document.getElementById("stats-screen-resilience-label") as HTMLDivElement;
const healingLabel = document.getElementById("stats-screen-healing-label") as HTMLDivElement;
const armorLabel = document.getElementById("stats-screen-armor-label") as HTMLDivElement;
const critChanceLabel = document.getElementById("stats-screen-crit-chance-label") as HTMLDivElement;
const critDamageLabel = document.getElementById("stats-screen-crit-damage-label") as HTMLDivElement;
const avoidanceLabel = document.getElementById("stats-screen-avoidance-label") as HTMLDivElement;
const serverTime = document.getElementById("server-time-value") as HTMLDivElement;
const ambience = document.getElementById("ambience-overlay") as HTMLDivElement;
const ambienceCool = document.getElementById("ambience-cool-overlay") as HTMLDivElement;
const sunFlare = document.getElementById("sun-flare") as HTMLDivElement;
const weatherCanvas = document.getElementById("weather") as HTMLCanvasElement;
const weatherCtx = weatherCanvas.getContext("2d");
const lightCanvas = document.getElementById("light-overlay") as HTMLCanvasElement;
const lightCtx = smoothContext(lightCanvas);
const lightDodgeCanvas = document.getElementById("light-dodge") as HTMLCanvasElement;
const lightDodgeCtx = lightDodgeCanvas ? smoothContext(lightDodgeCanvas) : null;
const lightLiftCanvas = document.getElementById("light-lift") as HTMLCanvasElement;
const lightLiftCtx = lightLiftCanvas ? smoothContext(lightLiftCanvas) : null;
const ghostCanvas = document.getElementById("ghost-layer") as HTMLCanvasElement;
const ghostCtx = ghostCanvas ? ghostCanvas.getContext("2d") : null;
const aboveCanvas = document.getElementById("game-above") as HTMLCanvasElement;
const aboveCtx = aboveCanvas ? aboveCanvas.getContext("2d") : null;
/** The world's debug drawing, over every other layer of the world (see #debug-layer). */
const castbarCanvas = document.getElementById("castbar-layer") as HTMLCanvasElement;
const castbarCtx = castbarCanvas ? castbarCanvas.getContext("2d") : null;
const debugLayerCanvas = document.getElementById("debug-layer") as HTMLCanvasElement;
const debugLayerCtx = debugLayerCanvas ? debugLayerCanvas.getContext("2d") : null;
// (WebGL draws all of these on the game's own canvas: glworld)
if (worldContext()) for (const layer of [ambience, ambienceCool, sunFlare, weatherCanvas, lightCanvas, lightDodgeCanvas, lightLiftCanvas, ghostCanvas, aboveCanvas, castbarCanvas]) if (layer) layer.style.display = "none";
const guildContainer = document.getElementById("guild-container") as HTMLDivElement;
const guildName = document.getElementById("guild-name") as HTMLDivElement;
const guildRank = document.getElementById("guild-rank") as HTMLDivElement;
const guildMembersList = document.getElementById("guild-members-list") as HTMLDivElement;
const guildMemberCount = document.getElementById("guild-member-count") as HTMLDivElement;
const guildCreateInput = document.getElementById("guild-create-input") as HTMLInputElement;
const guildCreateButton = document.getElementById("guild-create-button") as HTMLButtonElement;
const guildCreateSection = document.getElementById("guild-create-section") as HTMLDivElement;
const equipmentLeftColumn = document.getElementById("equipment-left-column") as HTMLDivElement;
const equipmentRightColumn = document.getElementById("equipment-right-column") as HTMLDivElement;
const equipmentBottomCenter = document.getElementById("equipment-bottom-center") as HTMLDivElement;
const hotbar = document.getElementById("hotbar") as HTMLDivElement;
const hotbarGrid = hotbar.querySelector("#grid") as HTMLDivElement;
const hotbarSlots = hotbarGrid.querySelectorAll(".slot") as NodeListOf<HTMLDivElement>;
const castbar = document.getElementById("castbar") as HTMLDivElement;

let touchDragJustEnded = false;

hotbarSlots.forEach((slot, index) => {
  slot.addEventListener("click", (event) => {
    event.preventDefault();
    if (touchDragJustEnded) {
      touchDragJustEnded = false;
      return;
    }
    cast(index);
  });

  // Disable tooltips on mobile devices
  if (!isMobileDevice) {
    setupSpellTooltip(slot, () => {
      const spellName = slot.dataset.spellName;
      if (!spellName) return null;
      const spells = Cache.getInstance().spells;
      return spells ? spells[spellName] : null;
    }, { anchor: "bottom-right" });
    // A slot that holds a consumable shows the item's tooltip instead.
    setupItemTooltip(slot, () => itemForSlot(slot));
  }
});

const buffBar = document.getElementById("buff-bar") as HTMLDivElement;
const buffElements = new Map<string, { el: HTMLDivElement; timerEl: HTMLDivElement; stacksEl: HTMLDivElement; endTime: number; spell: string; isDebuff: boolean; info: any }>();

function getMissingIconUrl(): string {
  return `${config.ASSET_SERVER_URL}/icon?name=missing_icon`;
}

function getEffectIconUrl(spell: string): string {
  const key = spell.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  return `${config.ASSET_SERVER_URL}/icon?name=${encodeURIComponent(key)}`;
}

function createBuffIcon(spell: string, endTime: number, isDebuff: boolean = false, info: any = null) {
  const el = document.createElement("div");
  el.className = isDebuff ? "buff-icon debuff ui" : "buff-icon ui";

  const meta = Cache.getInstance().spells[spell];
  const img = new Image();
  img.draggable = false;
  // What an item gave shows the item's own icon, and a class's look its own.
  img.src = isLook(info) ? info.icon || getMissingIconUrl()
    : (info?.kind === "item" && info.icon) || meta?.spriteUrl || info?.icon || (spell ? getEffectIconUrl(spell) : getMissingIconUrl());
  img.addEventListener("error", () => {
    if (img.src !== getMissingIconUrl()) img.src = getMissingIconUrl();
  }, { once: true });
  el.appendChild(img);

  const timerEl = document.createElement("div");
  timerEl.className = "buff-timer";
  el.appendChild(timerEl);

  const stacksEl = document.createElement("div");
  stacksEl.className = "buff-stacks";
  el.appendChild(stacksEl);

  const entry = { el, timerEl, stacksEl, endTime, spell, isDebuff, info };

  if (!isMobileDevice) {
    setupSpellTooltip(el, () => {
      const spellMeta = Cache.getInstance().spells[spell];
      return {
        name: spell,
        description: spellMeta?.description,
        isDebuff: entry.isDebuff,
        activeEffect: {
          value: entry.info?.value,
          interval: entry.info?.interval,
          stacks: entry.info?.stacks,
          kind: entry.info?.kind,
          amount: entry.info?.amount,
          description: entry.info?.description,
          remaining: Math.max(0, Math.ceil((entry.endTime - Date.now()) / 1000)),
        },
      };
    });
  }

  // Right-click buffs (not debuffs) to cancel the effect
  if (!isDebuff) {
    el.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      if (isPermanent(entry.info)) return;
      sendRequest({ type: "CANCEL_EFFECT", data: { id: entry.info?.id || spell } });
    });
  }

  return entry;
}

function setBuffStacks(entry: { stacksEl: HTMLDivElement }, stacks: number) {
  if (stacks > 1) {
    entry.stacksEl.innerText = `${stacks}`;
    entry.stacksEl.style.display = "block";
  } else {
    entry.stacksEl.innerText = "";
    entry.stacksEl.style.display = "none";
  }
}

function removeBuffElement(entry: { el: HTMLDivElement }) {
  removeItemTooltip(entry.el);
  entry.el.remove();
}

function tickBuffTimers() {
  const now = Date.now();
  for (const [id, entry] of buffElements) {
    const remaining = Math.ceil((entry.endTime - now) / 1000);
    if (remaining <= 0) {
      removeBuffElement(entry);
      buffElements.delete(id);
    } else {
      // (a permanent one never runs out and has no timer)
      const left = Number.isFinite(remaining) ? formatDuration(remaining) : "";
      if (entry.timerEl.innerText !== left) entry.timerEl.innerText = left;
    }
  }
}

function updateBuffBar(effects: any[]) {
  showStun(effects, getMissingIconUrl());
  if (!buffBar) return;

  const incoming = new Map<string, { spell: string; endTime: number; isDebuff: boolean; stacks: number; raw: any }>();
  for (const e of withEndTimes(effects || [], Date.now())) {
    // Visual-only effects (particles, nothing else) don't show in the buff bar
    if (e.isVisual) continue;
    incoming.set(e.id, {
      spell: e.spell,
      endTime: e.endTime,
      isDebuff: e.isDebuff === true,
      stacks: Number(e.stacks) || 1,
      raw: e,
    });
  }

  for (const [id, entry] of buffElements) {
    if (!incoming.has(id)) {
      removeBuffElement(entry);
      buffElements.delete(id);
    }
  }

  for (const [id, info] of incoming) {
    const existing = buffElements.get(id);
    if (!existing) {
      const entry = createBuffIcon(info.spell, info.endTime, info.isDebuff, info.raw);
      setBuffStacks(entry, info.stacks);
      buffElements.set(id, entry);
      buffBar.appendChild(entry.el);
    } else {
      existing.endTime = info.endTime;
      existing.info = info.raw;
      setBuffStacks(existing, info.stacks);
    }
  }

  tickBuffTimers();
}

setInterval(tickBuffTimers, 1000);

// --- Hotbar spell cooldown clock + "ready" flash ---
const READY_FLASH_MS = 600;
export const spellCooldowns = new Map<string, { start: number; end: number }>();
let cooldownRaf = 0;

function startSpellCooldown(spellName: string) {
  if (!spellName) return;
  const meta = Cache.getInstance().spells[spellName];
  const cooldownSec = Number(meta?.cooldown) || 0;
  if (cooldownSec <= 0) return;
  const now = performance.now();
  spellCooldowns.set(spellName, { start: now, end: now + cooldownSec * 1000 });
  if (!cooldownRaf) cooldownRaf = requestAnimationFrame(tickSpellCooldowns);
}

function startPersistentSpellCooldown(spellName: string, remainingMs: number) {
  if (!spellName || remainingMs <= 0) return;
  const meta = Cache.getInstance().spells[spellName];
  const cooldownSec = Number(meta?.cooldown) || 0;
  const fullMs = cooldownSec * 1000;
  if (fullMs <= 0) return;
  const now = performance.now();
  const elapsedMs = Math.max(0, fullMs - remainingMs);
  spellCooldowns.set(spellName, { start: now - elapsedMs, end: now + remainingMs });
  if (!cooldownRaf) cooldownRaf = requestAnimationFrame(tickSpellCooldowns);
}

function getCooldownOverlay(slot: HTMLDivElement): HTMLDivElement {
  let overlay = slot.querySelector(".cooldown-overlay") as HTMLDivElement | null;
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.className = "cooldown-overlay";
    slot.appendChild(overlay);
  }
  return overlay;
}

function flashSlotReady(slot: HTMLDivElement) {
  slot.classList.remove("glow");
  void slot.offsetWidth;
  slot.classList.add("glow");
  window.setTimeout(() => slot.classList.remove("glow"), READY_FLASH_MS);
}

function tickSpellCooldowns() {
  const now = performance.now();
  let active = false;

  spellCooldowns.forEach((cd, spellName) => {
    const total = cd.end - cd.start;
    const progress = total > 0 ? Math.max(0, Math.min(1, (now - cd.start) / total)) : 1;
    const finished = now >= cd.end;

    hotbarSlots.forEach((slot) => {
      if (slot.dataset.spellName !== spellName) return;
      if (finished) {
        const overlay = slot.querySelector(".cooldown-overlay") as HTMLDivElement | null;
        if (overlay) overlay.remove();
        flashSlotReady(slot);
      } else {
        const overlay = getCooldownOverlay(slot);
        overlay.style.background = `conic-gradient(transparent ${progress * 360}deg, rgba(0, 0, 0, 0.6) ${progress * 360}deg)`;
      }
    });

    const grid = spellBookUI.querySelector("#grid");
    if (grid) {
      grid.querySelectorAll(".slot").forEach((slot: Element) => {
        const el = slot as HTMLDivElement;
        if (el.dataset.spellName !== spellName) return;
        if (finished) {
          const overlay = el.querySelector(".cooldown-overlay") as HTMLDivElement | null;
          if (overlay) overlay.remove();
        } else {
          const overlay = getCooldownOverlay(el);
          overlay.style.background = `conic-gradient(transparent ${progress * 360}deg, rgba(0, 0, 0, 0.6) ${progress * 360}deg)`;
        }
      });
    }

    if (finished) {
      spellCooldowns.delete(spellName);
    } else {
      active = true;
    }
  });

  cooldownRaf = active ? requestAnimationFrame(tickSpellCooldowns) : 0;
}

/** One spell is ready now, before its time. */
export function endSpellCooldown(spellName: string): void {
  const cd = spellCooldowns.get(spellName);
  if (!cd) return;
  cd.end = 0;
  tickSpellCooldowns();
}

/** Every spell cooldown and the spell lockout end now: an admin reset them (COOLDOWNS_RESET). */
export function clearSpellCooldowns() {
  // Each is over as the clock next reads it, which takes its overlay off and flashes its slot.
  spellCooldowns.forEach((cd) => {
    cd.end = 0;
  });
  tickSpellCooldowns();
  startSpellLockout(0);
}

export function refreshSpellbookCooldowns() {
  if (spellCooldowns.size > 0 && !cooldownRaf) {
    cooldownRaf = requestAnimationFrame(tickSpellCooldowns);
  } else if (spellCooldowns.size > 0) {
    tickSpellCooldowns();
  }
}

// --- Spell lockout (e.g. from an interrupt): grey out all hotbar spells ---
let spellLockoutTimeout = 0;

function startSpellLockout(durationSec: number) {
  const cache = Cache.getInstance();
  const durationMs = Math.max(0, Number(durationSec) || 0) * 1000;

  const getAllSpellSlots = (): HTMLDivElement[] => {
    const slots: HTMLDivElement[] = [...hotbarSlots];
    const grid = spellBookUI.querySelector("#grid");
    if (grid) {
      grid.querySelectorAll(".slot").forEach((s) => slots.push(s as HTMLDivElement));
    }
    return slots;
  };

  if (durationMs <= 0) {
    if (spellLockoutTimeout) window.clearTimeout(spellLockoutTimeout);
    spellLockoutTimeout = 0;
    cache.spellLockoutUntil = 0;
    getAllSpellSlots().forEach((slot) => {
      slot.classList.remove("spell-locked");
      if (slot.dataset.spellName) flashSlotReady(slot);
    });
    return;
  }
  const end = Date.now() + durationMs;
  if (end <= cache.spellLockoutUntil) return;
  cache.spellLockoutUntil = end;

  getAllSpellSlots().forEach((slot) => {
    if (slot.dataset.spellName) slot.classList.add("spell-locked");
  });

  if (spellLockoutTimeout) window.clearTimeout(spellLockoutTimeout);
  spellLockoutTimeout = window.setTimeout(() => {
    spellLockoutTimeout = 0;
    getAllSpellSlots().forEach((slot) => {
      slot.classList.remove("spell-locked");
      if (slot.dataset.spellName) flashSlotReady(slot);
    });
  }, durationMs);
}

export const hotbarSaves = new HotbarSaves(() => saveHotbarConfiguration());

function saveHotbarConfiguration() {
  const hotbarConfig: { [key: string]: string | null } = {};
  // The hotbar was just rearranged: the slots that hold items are drawn again, with how many are left.
  refreshHotbarItems();
  if (hotbarSaves.held) return;

  hotbarSlots.forEach((slot, index) => {
    const spellName = slot.dataset.spellName;
    hotbarConfig[index.toString()] = spellName || null;
  });

  sendRequest({
    type: "SAVE_HOTBAR",
    data: hotbarConfig
  });
}

let successfulHotbarDrop = false;

hotbarSlots.forEach((slot, index) => {

  slot.addEventListener("mousedown", (event: MouseEvent) => {
    if (event.shiftKey && slot.dataset.spellName) {
      slot.draggable = true;
    } else {
      slot.draggable = false;
    }
  });

  slot.addEventListener("dragstart", (event: DragEvent) => {
    if (!event.shiftKey || !slot.dataset.spellName) {
      event.preventDefault();
      return;
    }

    successfulHotbarDrop = false;

    if (event.dataTransfer) {

      event.dataTransfer.setData("hotbar-source-index", index.toString());
      event.dataTransfer.setData("text/plain", slot.dataset.spellName);

      const img = slot.querySelector("img") as HTMLImageElement;
      if (img) {
        event.dataTransfer.setData("image/src", img.src);
      }

      event.dataTransfer.effectAllowed = "move";
      slot.style.opacity = "0.5";
    }
  });

  slot.addEventListener("dragend", (event: DragEvent) => {
    slot.style.opacity = "1";
    slot.draggable = false;

    if (!successfulHotbarDrop && event.dataTransfer && event.dataTransfer.dropEffect === "none") {

      delete slot.dataset.spellName;
      const existingKey = slot.querySelector(".hotbar-key");
      slot.innerHTML = "";
      if (existingKey) slot.appendChild(existingKey);
      saveHotbarConfiguration();
    }

    successfulHotbarDrop = false;
  });

  slot.addEventListener("dragover", (event: DragEvent) => {
    event.preventDefault();
    if (event.dataTransfer) {

      const isHotbarDrag = event.dataTransfer.types.includes("hotbar-source-index");
      event.dataTransfer.dropEffect = isHotbarDrag ? "move" : "copy";
    }
    slot.style.backgroundColor = "rgba(255, 255, 255, 0.2)";
  });

  slot.addEventListener("dragleave", () => {
    slot.style.backgroundColor = "";
  });

  slot.addEventListener("drop", (event: DragEvent) => {
    event.preventDefault();
    slot.style.backgroundColor = "";

    if (event.dataTransfer) {
      // A consumable dragged from the bags goes on the slot. Any other item does nothing here.
      const droppedItem = event.dataTransfer.getData("inventory-item-name");
      if (droppedItem) {
        if (placeItemOnHotbar(slot, droppedItem)) saveHotbarConfiguration();
        return;
      }

      const sourceIndex = event.dataTransfer.getData("hotbar-source-index");
      const spellName = event.dataTransfer.getData("text/plain");
      const imageSrc = event.dataTransfer.getData("image/src");

      if (spellName) {

        if (sourceIndex !== "" && sourceIndex !== index.toString()) {
          const sourceSlot = hotbarSlots[parseInt(sourceIndex)];

          const targetSpellName = slot.dataset.spellName;
          const targetImg = slot.querySelector("img") as HTMLImageElement;
          const targetImageSrc = targetImg ? targetImg.src : null;

          slot.dataset.spellName = spellName;
          const targetKey = slot.querySelector(".hotbar-key");
          slot.innerHTML = "";
          if (targetKey) slot.appendChild(targetKey);

          if (imageSrc) {
            const iconImage = new Image();
            iconImage.src = imageSrc;
            iconImage.draggable = false;
            slot.appendChild(iconImage);
          } else {
            const textNode = document.createTextNode(spellName);
            slot.appendChild(textNode);
          }

          if (targetSpellName && targetSpellName !== "") {

            sourceSlot.dataset.spellName = targetSpellName;
            const sourceKey = sourceSlot.querySelector(".hotbar-key");
            sourceSlot.innerHTML = "";
            if (sourceKey) sourceSlot.appendChild(sourceKey);

            if (targetImageSrc) {
              const iconImage = new Image();
              iconImage.src = targetImageSrc;
              iconImage.draggable = false;
              sourceSlot.appendChild(iconImage);
            } else {
              const textNode = document.createTextNode(targetSpellName);
              sourceSlot.appendChild(textNode);
            }
          } else {

            delete sourceSlot.dataset.spellName;
            const sourceKey2 = sourceSlot.querySelector(".hotbar-key");
            sourceSlot.innerHTML = "";
            if (sourceKey2) sourceSlot.appendChild(sourceKey2);
          }

          successfulHotbarDrop = true;
        } else {

          slot.dataset.spellName = spellName;
          const selfKey = slot.querySelector(".hotbar-key");
          slot.innerHTML = "";
          if (selfKey) slot.appendChild(selfKey);

          if (imageSrc) {
            const iconImage = new Image();
            iconImage.src = imageSrc;
            iconImage.draggable = false;
            slot.appendChild(iconImage);
          } else {
            const textNode = document.createTextNode(spellName);
            slot.appendChild(textNode);
          }
        }

        saveHotbarConfiguration();
      }
    }
  });

  slot.addEventListener("contextmenu", (event: MouseEvent) => {
    event.preventDefault();
  });
});

let activeCastbarClone: HTMLDivElement | null = null;

const isMobileDevice = window.matchMedia("(hover: none) and (pointer: coarse)").matches;

for (const name of ["stat-screen", "chat", "inventory", "spellbook", "collectables", "friends", "guild", "party", "hotbar"]) {
  try {
    localStorage.removeItem(`panel-pos-${name}`);
  } catch { /* nothing was kept, or the browser keeps nothing */ }
}

function toggleUI(element: HTMLElement, _toggleFlag?: boolean, _hidePosition?: number) {
  const isOpen = element.style.display === "block";
  element.style.display = isOpen ? "none" : "block";
  element.classList.toggle("open", !isOpen);
  return !isOpen;
}

const statScreenClose = document.getElementById("stat-screen-close") as HTMLButtonElement;
if (statScreenClose) {
  statScreenClose.addEventListener("click", (e) => {
    e.stopPropagation();
    statUI.style.display = "none";
    stopStatPreview();
  });
}

function handleStatsUI() {
  if (statUI.style.display === "block") {
    statUI.style.display = "none";
    stopStatPreview();
  } else {
    sendRequest({ type: "INSPECTPLAYER", data: null });
  }
}

// Touch-based drag from spellbook to hotbar, and hotbar rearrange/remove (mobile)
let touchDragActive = false;
let touchDragSource: "spellbook" | "hotbar" | "inventory" = "spellbook";
let touchDragSourceIndex = -1;
let touchDragSpellName: string | null = null;
let touchDragImageSrc: string | null = null;
let touchDragGhost: HTMLDivElement | null = null;
let touchStartX = 0;
let touchStartY = 0;
let touchStartTime = 0;

function createTouchGhost(x: number, y: number) {
  const ghost = document.createElement("div");
  ghost.id = "touch-drag-ghost";
  ghost.style.position = "fixed";
  ghost.style.width = "40px";
  ghost.style.height = "40px";
  ghost.style.pointerEvents = "none";
  ghost.style.zIndex = "9999";
  ghost.style.opacity = "0.85";
  ghost.style.transform = "translate(-50%, -50%)";

  if (touchDragImageSrc) {
    const ghostImg = document.createElement("img");
    ghostImg.src = touchDragImageSrc;
    ghostImg.width = 40;
    ghostImg.height = 40;
    ghostImg.style.pointerEvents = "none";
    ghostImg.draggable = false;
    ghost.appendChild(ghostImg);
  } else {
    ghost.textContent = touchDragSpellName || "";
    ghost.style.background = "rgba(30, 30, 45, 0.92)";
    ghost.style.color = "#e0e7ff";
    ghost.style.borderRadius = "6px";
    ghost.style.border = "1px solid rgba(255,255,255,0.25)";
    ghost.style.display = "flex";
    ghost.style.alignItems = "center";
    ghost.style.justifyContent = "center";
    ghost.style.fontSize = "9px";
    ghost.style.padding = "2px";
    ghost.style.boxSizing = "border-box";
    ghost.style.width = "auto";
    ghost.style.minWidth = "36px";
    ghost.style.maxWidth = "64px";
    ghost.style.whiteSpace = "nowrap";
    ghost.style.overflow = "hidden";
    ghost.style.textOverflow = "ellipsis";
    ghost.style.backdropFilter = "blur(4px)";
  }

  ghost.style.left = x + "px";
  ghost.style.top = y + "px";
  document.body.appendChild(ghost);
  touchDragGhost = ghost;
}

function startTouchDrag(source: "spellbook" | "hotbar" | "inventory", slot: HTMLDivElement, index: number) {
  touchDragActive = true;
  (window as any).__touchDragActive = true;
  touchDragSource = source;
  touchDragSourceIndex = index;
  touchDragSpellName = slot.dataset.spellName || slot.dataset.itemName || null;
  let img = slot.querySelector("img") as HTMLImageElement;
  if (!img && source === "inventory") {
    const cache = Cache.getInstance();
    const item = cache.inventory?.find((i: any) => i.name === touchDragSpellName);
    if (item?.iconUrl) {
      img = new Image();
      img.src = item.iconUrl;
    }
  }
  touchDragImageSrc = img ? img.src : null;
  createTouchGhost(touchStartX, touchStartY);
}

function clearTouchDrag() {
  if (touchDragGhost) {
    touchDragGhost.remove();
    touchDragGhost = null;
  }
  if (touchDragSource === "inventory" && touchDragSourceIndex >= 0) {
    const invSlots = inventoryGrid.querySelectorAll(".slot");
    const sourceSlot = invSlots[touchDragSourceIndex] as HTMLDivElement;
    if (sourceSlot) sourceSlot.style.opacity = "1";
  }
  touchDragActive = false;
  (window as any).__touchDragActive = false;
  touchDragSpellName = null;
  touchDragImageSrc = null;
  touchDragSourceIndex = -1;
  touchStartTime = 0;
  inventoryPendingSlot = null;
  inventoryPendingIndex = -1;
  inventoryPendingStartTime = 0;
}

// Spellbook: immediate drag on touch start
spellBookUI.addEventListener("touchstart", (e: TouchEvent) => {
  if (touchDragActive) return;
  const touch = e.touches[0];
  const target = document.elementFromPoint(touch.clientX, touch.clientY) as HTMLElement;
  const slot = target?.closest(".slot") as HTMLDivElement;
  if (!slot?.dataset?.spellName) return;

  e.preventDefault();
  touchStartX = touch.clientX;
  touchStartY = touch.clientY;
  startTouchDrag("spellbook", slot, -1);
}, { passive: false });

// Hotbar: long-press (500ms detected in touchmove) then drag
let hotbarPendingSlot: HTMLDivElement | null = null;
let hotbarPendingIndex = -1;

hotbar.addEventListener("touchstart", (e: TouchEvent) => {
  if (touchDragActive) return;
  const touch = e.touches[0];
  const target = document.elementFromPoint(touch.clientX, touch.clientY) as HTMLElement;
  const slot = target?.closest(".slot") as HTMLDivElement;
  if (!slot?.dataset?.spellName) return;

  touchStartX = touch.clientX;
  touchStartY = touch.clientY;
  touchStartTime = performance.now();
  hotbarPendingSlot = slot;
  hotbarPendingIndex = Array.from(hotbarSlots).indexOf(slot);
}, { passive: true });

// Inventory: long-press (500ms) then drag to rearrange
let inventoryPendingSlot: HTMLDivElement | null = null;
let inventoryPendingIndex = -1;
let inventoryPendingStartX = 0;
let inventoryPendingStartY = 0;
let inventoryPendingStartTime = 0;

inventoryUI.addEventListener("touchstart", (e: TouchEvent) => {
  if (touchDragActive) return;
  const touch = e.touches[0];
  const target = document.elementFromPoint(touch.clientX, touch.clientY) as HTMLElement;
  const slot = target?.closest(".slot") as HTMLDivElement;
  if (!slot?.dataset?.itemName) return;

  inventoryPendingSlot = slot;
  inventoryPendingIndex = Array.from(inventoryGrid.querySelectorAll(".slot")).indexOf(slot);
  inventoryPendingStartX = touch.clientX;
  inventoryPendingStartY = touch.clientY;
  inventoryPendingStartTime = performance.now();
}, { passive: true });

// Shared touchmove: handles long-press detection AND ghost movement
document.addEventListener("touchmove", (e: TouchEvent) => {
  if (touchDragActive && touchDragGhost) {
    e.preventDefault();
    const touch = e.touches[0];
    touchDragGhost.style.left = touch.clientX + "px";
    touchDragGhost.style.top = touch.clientY + "px";
    return;
  }

  // Hotbar long-press detection
  if (hotbarPendingSlot && !touchDragActive) {
    const touch = e.touches[0];
    const dx = touch.clientX - touchStartX;
    const dy = touch.clientY - touchStartY;
    if (Math.abs(dx) > 20 || Math.abs(dy) > 20) {
      hotbarPendingSlot = null;
      hotbarPendingIndex = -1;
      touchStartTime = 0;
    } else if (performance.now() - touchStartTime >= 500) {
      e.preventDefault();
      const slot = hotbarPendingSlot;
      const idx = hotbarPendingIndex;
      hotbarPendingSlot = null;
      hotbarPendingIndex = -1;
      startTouchDrag("hotbar", slot, idx);
      touchDragGhost!.style.left = touch.clientX + "px";
      touchDragGhost!.style.top = touch.clientY + "px";
    }
  }

  // Inventory long-press detection
  if (inventoryPendingSlot && !touchDragActive) {
    const touch = e.touches[0];
    const dx = touch.clientX - inventoryPendingStartX;
    const dy = touch.clientY - inventoryPendingStartY;
    if (Math.abs(dx) > 20 || Math.abs(dy) > 20) {
      inventoryPendingSlot = null;
      inventoryPendingIndex = -1;
      inventoryPendingStartTime = 0;
    } else if (performance.now() - inventoryPendingStartTime >= 500) {
      e.preventDefault();
      const slot = inventoryPendingSlot;
      const idx = inventoryPendingIndex;
      inventoryPendingSlot = null;
      inventoryPendingIndex = -1;
      startTouchDrag("inventory", slot, idx);
      slot.style.opacity = "0.4";
      touchDragGhost!.style.left = touch.clientX + "px";
      touchDragGhost!.style.top = touch.clientY + "px";
    }
  }
}, { passive: false });

hotbar.addEventListener("touchend", () => {
  if (!touchDragActive) {
    hotbarPendingSlot = null;
    hotbarPendingIndex = -1;
    touchStartTime = 0;
  }
});

inventoryUI.addEventListener("touchend", () => {
  if (!touchDragActive) {
    if (inventoryPendingSlot) {
      inventoryPendingSlot.style.opacity = "1";
    }
    inventoryPendingSlot = null;
    inventoryPendingIndex = -1;
    inventoryPendingStartTime = 0;
  }
});

// Shared touchend for drop handling
document.addEventListener("touchend", (e: TouchEvent) => {
  if (!touchDragActive) return;

  const touch = (e as any).changedTouches?.[0] || { clientX: touchStartX, clientY: touchStartY };
  const target = document.elementFromPoint(touch.clientX, touch.clientY) as HTMLElement;
  const hotbarSlot = target?.closest("#hotbar .slot") as HTMLDivElement;

  if (touchDragSource === "spellbook") {
    if (hotbarSlot && touchDragSpellName) {
      hotbarSlot.dataset.spellName = touchDragSpellName;
      const existingKey = hotbarSlot.querySelector(".hotbar-key");
      hotbarSlot.innerHTML = "";
      if (existingKey) hotbarSlot.appendChild(existingKey);
      hotbarSlot.classList.remove("empty");
      if (touchDragImageSrc) {
        const iconImage = new Image();
        iconImage.src = touchDragImageSrc;
        iconImage.draggable = false;
        hotbarSlot.appendChild(iconImage);
      } else {
        hotbarSlot.appendChild(document.createTextNode(touchDragSpellName));
      }
      saveHotbarConfiguration();
    }
  } else if (touchDragSource === "hotbar") {
    if (hotbarSlot && touchDragSpellName) {
      const targetIndex = Array.from(hotbarSlots).indexOf(hotbarSlot);
      const targetSpellName = hotbarSlot.dataset.spellName || null;
      const targetImg = hotbarSlot.querySelector("img") as HTMLImageElement;
      const targetImageSrc = targetImg ? targetImg.src : null;

      hotbarSlot.dataset.spellName = touchDragSpellName;
      const targetKey = hotbarSlot.querySelector(".hotbar-key");
      hotbarSlot.innerHTML = "";
      if (targetKey) hotbarSlot.appendChild(targetKey);
      hotbarSlot.classList.remove("empty");
      if (touchDragImageSrc) {
        const iconImage = new Image();
        iconImage.src = touchDragImageSrc;
        iconImage.draggable = false;
        hotbarSlot.appendChild(iconImage);
      } else {
        hotbarSlot.appendChild(document.createTextNode(touchDragSpellName));
      }

      if (touchDragSourceIndex !== targetIndex && touchDragSourceIndex >= 0) {
        const sourceSlot = hotbarSlots[touchDragSourceIndex];
        if (targetSpellName && targetSpellName !== touchDragSpellName) {
          sourceSlot.dataset.spellName = targetSpellName;
          const sourceKey = sourceSlot.querySelector(".hotbar-key");
          sourceSlot.innerHTML = "";
          if (sourceKey) sourceSlot.appendChild(sourceKey);
          sourceSlot.classList.remove("empty");
          if (targetImageSrc) {
            const iconImage = new Image();
            iconImage.src = targetImageSrc;
            iconImage.draggable = false;
            sourceSlot.appendChild(iconImage);
          } else {
            sourceSlot.appendChild(document.createTextNode(targetSpellName));
          }
        } else {
          const sourceKey = sourceSlot.querySelector(".hotbar-key");
          sourceSlot.innerHTML = "";
          if (sourceKey) sourceSlot.appendChild(sourceKey);
          sourceSlot.classList.add("empty");
          delete sourceSlot.dataset.spellName;
        }
      }

      saveHotbarConfiguration();
    } else if (touchDragSourceIndex >= 0) {
      const sourceSlot = hotbarSlots[touchDragSourceIndex];
      const sourceKey = sourceSlot.querySelector(".hotbar-key");
      sourceSlot.innerHTML = "";
      if (sourceKey) sourceSlot.appendChild(sourceKey);
      sourceSlot.classList.add("empty");
      delete sourceSlot.dataset.spellName;
      saveHotbarConfiguration();
    }
  } else if (touchDragSource === "inventory") {
    if (inventoryPendingSlot) {
      inventoryPendingSlot.style.opacity = "1";
    }
    // Dropped on the hotbar: a consumable goes on the slot.
    if (hotbarSlot && touchDragSpellName && placeItemOnHotbar(hotbarSlot, touchDragSpellName)) saveHotbarConfiguration();
    const invTarget = target?.closest("#inventory .slot") as HTMLDivElement;
    const invSlots = inventoryGrid.querySelectorAll(".slot");
    const targetIndex = invTarget ? Array.from(invSlots).indexOf(invTarget) : -1;

    if (invTarget && targetIndex >= 0 && targetIndex !== touchDragSourceIndex && touchDragSpellName) {
      const sourceSlot = invSlots[touchDragSourceIndex] as HTMLDivElement;

      const targetItemName = invTarget.dataset.itemName || null;
      const targetItemType = invTarget.dataset.itemType || null;
      const targetEquipmentSlot = invTarget.dataset.equipmentSlot || null;
      const targetImg = invTarget.querySelector("img") as HTMLImageElement;
      const targetImgSrc = targetImg ? targetImg.src : null;
      const targetQuantityLabel = invTarget.querySelector(".quantity-label");
      const targetHTML = invTarget.innerHTML;
      const targetClasses = Array.from(invTarget.classList).filter(c => c !== "slot" && c !== "ui" && c !== "empty");

      invTarget.innerHTML = "";
      invTarget.className = "slot ui";
      if (targetQuantityLabel) {
        invTarget.classList.add("has-quantity");
      }

      const sourceImg = sourceSlot.querySelector("img") as HTMLImageElement;
      if (sourceImg) {
        const newImg = new Image();
        newImg.src = sourceImg.src;
        newImg.draggable = false;
        newImg.width = 32;
        newImg.height = 32;
        newImg.style.pointerEvents = "none";
        invTarget.appendChild(newImg);
      }

      const sourceQtyLabel = sourceSlot.querySelector(".quantity-label");
      if (sourceQtyLabel) {
        const newQtyLabel = sourceQtyLabel.cloneNode(true) as HTMLElement;
        newQtyLabel.style.pointerEvents = "none";
        invTarget.appendChild(newQtyLabel);
        invTarget.classList.add("has-quantity");
      }

      if (sourceSlot.dataset.itemName) invTarget.dataset.itemName = sourceSlot.dataset.itemName;
      if (sourceSlot.dataset.itemType) invTarget.dataset.itemType = sourceSlot.dataset.itemType;
      if (sourceSlot.dataset.equipmentSlot) invTarget.dataset.equipmentSlot = sourceSlot.dataset.equipmentSlot;
      Array.from(sourceSlot.classList).forEach(cls => {
        if (cls !== "slot" && cls !== "ui" && cls !== "empty") invTarget.classList.add(cls);
      });
      invTarget.classList.remove("empty");
      invTarget.draggable = true;

      removeItemTooltip(invTarget);
      setupItemTooltip(invTarget, () => {
        const itemName = invTarget.dataset.itemName;
        const cache = Cache.getInstance();
        if (!itemName || !cache.inventory) return null;
        return cache.inventory.find((invItem: any) => invItem.name === itemName);
      });

      sourceSlot.innerHTML = "";
      sourceSlot.className = "slot ui";

      if (targetItemName) {
        if (targetImgSrc) {
          const newImg = new Image();
          newImg.src = targetImgSrc;
          newImg.draggable = false;
          newImg.width = 32;
          newImg.height = 32;
          newImg.style.pointerEvents = "none";
          sourceSlot.appendChild(newImg);
        }

        const origQty = targetHTML.match(/<div class="quantity-label">([^<]+)<\/div>/);
        if (origQty) {
          const qtyDiv = document.createElement("div");
          qtyDiv.classList.add("quantity-label");
          qtyDiv.innerText = origQty[1];
          qtyDiv.style.pointerEvents = "none";
          sourceSlot.appendChild(qtyDiv);
          sourceSlot.classList.add("has-quantity");
        }

        sourceSlot.dataset.itemName = targetItemName;
        if (targetItemType) sourceSlot.dataset.itemType = targetItemType;
        if (targetEquipmentSlot) sourceSlot.dataset.equipmentSlot = targetEquipmentSlot;
        targetClasses.forEach(cls => sourceSlot.classList.add(cls));
        sourceSlot.classList.remove("empty");
        sourceSlot.draggable = true;

        removeItemTooltip(sourceSlot);
        setupItemTooltip(sourceSlot, () => {
          const itemName = sourceSlot.dataset.itemName;
          const cache = Cache.getInstance();
          if (!itemName || !cache.inventory) return null;
          return cache.inventory.find((invItem: any) => invItem.name === itemName);
        });
      } else {
        delete sourceSlot.dataset.itemName;
        delete sourceSlot.dataset.itemType;
        delete sourceSlot.dataset.equipmentSlot;
        sourceSlot.classList.add("empty");
        sourceSlot.draggable = false;
        removeItemTooltip(sourceSlot);
      }

      saveInventoryConfiguration();
    } else if (touchDragSourceIndex >= 0) {
      const sourceSlot = invSlots[touchDragSourceIndex] as HTMLDivElement;
      sourceSlot.style.opacity = "1";
    }
  }

  clearTouchDrag();
  touchDragJustEnded = true;
  setTimeout(() => { touchDragJustEnded = false; }, 100);
});

document.addEventListener("touchcancel", () => {
  clearTouchDrag();
});

// The party's frames stand between the player's frame and the chat box and never reach either: scaled down when there is
// no room for them. A raid's hang below the player's frame in two columns, or three when two would reach the chat box.
const RAID_GAP = 8;

function shownRect(id: string): DOMRect | null {
  const element = document.getElementById(id);
  if (!element || getComputedStyle(element).display === "none") return null;
  const rect = element.getBoundingClientRect();
  return rect.height > 0 ? rect : null;
}

function fitPartyFrames() {
  const partyContainer = document.getElementById("party-container");
  if (!partyContainer) return;
  for (const property of ["--raid-rows", "top", "bottom", "transform", "transform-origin", "max-height"]) partyContainer.style.removeProperty(property);
  const raid = partyContainer.classList.contains("party-raid"), count = partyContainer.querySelectorAll(".party-member").length;
  // (on a touch screen a party is a row under the player's frame)
  if (!count || (!raid && getComputedStyle(partyContainer).flexDirection === "row")) return;

  const chat = shownRect("chat-container");
  const floor = (chat ? chat.top : window.innerHeight) - RAID_GAP;
  // Below your own frame, counting the parts that stick out of it (the level badge).
  const selfFrame = document.getElementById("self-frame");
  let ceiling = RAID_GAP;
  if (shownRect("self-frame") && selfFrame) {
    for (const part of [selfFrame, ...Array.from(selfFrame.querySelectorAll<HTMLElement>("*"))]) {
      const rect = part.getBoundingClientRect();
      if (rect.height > 0) ceiling = Math.max(ceiling, rect.bottom + RAID_GAP);
    }
  }
  const available = Math.max(0, floor - ceiling);
  // The scale the stylesheet gives the frames on this screen; a raid is never drawn larger than that.
  const styled = getComputedStyle(partyContainer).transform;
  const baseScale = styled && styled !== "none" ? new DOMMatrixReadOnly(styled).a : 1;

  // Its height on the screen without that scale, the UI's zoom counted in (uiscale.ts): the rest is measured on the screen too.
  const unscaledHeight = () => partyContainer.getBoundingClientRect().height / (baseScale || 1);
  const zoom = zoomOf(partyContainer);

  partyContainer.style.maxHeight = "none";
  partyContainer.style.setProperty("--raid-rows", String(Math.ceil(count / 2)));
  if (unscaledHeight() * baseScale > available) partyContainer.style.setProperty("--raid-rows", String(Math.ceil(count / 3)));
  const height = unscaledHeight(), scale = Math.min(baseScale, available / Math.max(1, height));
  // (a party is in the middle of the room there is)
  const top = raid ? ceiling : ceiling + (available - height * scale) / 2;

  partyContainer.style.top = `${toZoomedPx(top, zoom)}px`;
  partyContainer.style.bottom = "auto";
  partyContainer.style.transformOrigin = "top left";
  partyContainer.style.transform = `scale(${scale})`;
}

window.addEventListener("resize", fitPartyFrames);
// Your own frame can appear or change size after the raid was laid out.
const raidSelfFrame = document.getElementById("self-frame");
if (raidSelfFrame) new ResizeObserver(() => fitPartyFrames()).observe(raidSelfFrame);

// On a narrow screen the hotbar never covers the chat box (hotbarplacement.ts): it slides right of the chat while it
// still fits, and the chat rises above it when it does not. Moved with `translate`, which adds to each layout's own
// `transform` (the scaled landscape variants), measured after the resize has set the body's classes.
let hotbarShift = 0, chatLift = 0, hotbarPlacementQueued = false;

function placeHotbarClearOfChat() {
  hotbarPlacementQueued = false;
  const hotbar = document.getElementById("hotbar");
  const chat = document.getElementById("chat-container");
  if (!hotbar || !chat) return;
  // Where the stylesheet puts each one, without the move made here.
  const chatRect = shownRect("chat-container");
  const hotbarRect = shownRect("hotbar");
  const place = placeHotbar(
    window.innerWidth,
    chatRect && { left: chatRect.left, right: chatRect.right, top: chatRect.top + chatLift, bottom: chatRect.bottom + chatLift },
    hotbarRect && { left: hotbarRect.left - hotbarShift, right: hotbarRect.right - hotbarShift, top: hotbarRect.top, bottom: hotbarRect.bottom },
  );
  // (measured on the screen, moved in the UI's zoom: uiscale.ts)
  if (place.shiftX !== hotbarShift) {
    hotbarShift = place.shiftX;
    hotbar.style.translate = hotbarShift ? `${toZoomedPx(hotbarShift, zoomOf(hotbar))}px 0` : "";
    // (the cast bar stays in the middle over it, also one that is running)
    for (const bar of [castbar, activeCastbarClone]) if (bar) bar.style.translate = hotbar.style.translate;
  }
  if (place.liftChat !== chatLift) {
    chatLift = place.liftChat;
    chat.style.translate = chatLift ? `0 ${-toZoomedPx(chatLift, zoomOf(chat))}px` : "";
  }
  // (the party's frames end above the chat box)
  fitPartyFrames();
}

function queueHotbarPlacement() {
  if (hotbarPlacementQueued) return;
  hotbarPlacementQueued = true;
  requestAnimationFrame(placeHotbarClearOfChat);
}

window.addEventListener("resize", queueHotbarPlacement);
// Either one being shown or hidden changes its size.
for (const id of ["hotbar", "chat-container"]) {
  const element = document.getElementById(id);
  if (element) new ResizeObserver(queueHotbarPlacement).observe(element);
}

/** The numbers on a bar of a party frame, shown while the mouse is over the frame. */
function partyValue(): HTMLElement {
  const value = document.createElement("div");
  value.className = "party-member-value ui";
  return value;
}

/** What each party member's bars last were, for a frame made later: at a login they come before the player's own character is loaded. */
const partyStats = new Map<string, Parameters<typeof updatePartyMemberStats>>();

function createPartyUI(partyMembers: string[], players?: any[]) {
  for (const name of partyStats.keys()) if (!hasName(partyMembers, name)) partyStats.delete(name);
  const partyContainer = document.getElementById("party-container");
  if (!partyContainer) return;

  // A party of more than five is a raid.
  partyContainer.classList.toggle("party-raid", partyMembers.length > 5);

  if (partyMembers.length === 0) {
    const existingMembers = partyContainer.querySelectorAll(".party-member");
    existingMembers.forEach(member => partyContainer.removeChild(member));
    fitPartyFrames();
    keepPartyTarget([]);
    return;
  }

  const existingElements = Array.from(
    partyContainer.querySelectorAll(".party-member-username")
  );

  const existingNames = new Map<string, HTMLElement>();
  existingElements.forEach(el => {
    const name = el.textContent?.toLowerCase();
    if (name) {
      const container = el.closest(".party-member") as HTMLElement;
      if (container) {
        existingNames.set(name, container);
      }
    }
  });

  const desiredNames = new Set(partyMembers.map(name => name.toLowerCase()));

  for (const [name, el] of existingNames.entries()) {
    if (!desiredNames.has(name)) {
      partyContainer.removeChild(el);
    }
  }

  partyMembers.sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));

  for (const member of partyMembers) {
    const lowerName = member.toLowerCase();
    if (!existingNames.has(lowerName)) {
      const memberElement = document.createElement("div");
      memberElement.className = "party-member ui";
      memberElement.dataset.username = lowerName;
      if (!Cache.getInstance().onlinePlayers.has(lowerName)) {
        memberElement.classList.add("party-offline");
      }

      const usernameElement = document.createElement("div");
      usernameElement.className = "party-member-username ui";
      usernameElement.innerText = member.charAt(0).toUpperCase() + member.slice(1);

      const barsContainer = document.createElement("div");
      barsContainer.className = "party-member-bars ui";

      const healthBarContainer = document.createElement("div");
      healthBarContainer.className = "party-member-health-bar ui";
      const healthProgress = document.createElement("div");
      healthProgress.className = "party-member-health-progress ui green";
      healthProgress.style.setProperty("--health-scale", "1");
      healthBarContainer.appendChild(healthProgress);
      const absorbOverlay = document.createElement("div");
      absorbOverlay.className = "party-member-health-absorb ui";
      absorbOverlay.style.display = "none";
      healthBarContainer.append(absorbOverlay, partyValue());

      const manaBarContainer = document.createElement("div");
      manaBarContainer.className = "party-member-mana-bar ui";
      const manaProgress = document.createElement("div");
      manaProgress.className = "party-member-mana-progress ui";
      manaProgress.style.setProperty("--mana-scale", "1");
      manaBarContainer.append(manaProgress, partyValue());

      barsContainer.appendChild(healthBarContainer);
      barsContainer.appendChild(manaBarContainer);

      memberElement.appendChild(usernameElement);
      memberElement.appendChild(barsContainer);
      partyContainer.appendChild(memberElement);

      const told = partyStats.get(lowerName);
      const playerData = players?.find(p => p.username?.toLowerCase() === lowerName);
      if (playerData?.stats) {
        updatePartyMemberStats(
          member,
          playerData.stats.health,
          playerData.stats.total_max_health,
          playerData.stats.mana,
          playerData.stats.total_max_mana
        );
      } else if (told) updatePartyMemberStats(...told);
    }
  }
  fitPartyFrames();
  keepPartyTarget(partyMembers);
}

function createGuildUI(guildMembers: string[], guildNameValue: string | null) {
  const guildNameEl = document.getElementById("guild-name");
  if (!guildMembersList) return;

  if (!guildNameValue) {
    if (guildNameEl) {
      guildNameEl.textContent = "Create Guild";
      guildNameEl.style.display = "block";
    }
    if (guildRank) guildRank.style.display = "none";
    if (guildMemberCount) guildMemberCount.style.display = "none";
    if (guildMembersList) guildMembersList.style.display = "none";
    if (guildCreateSection) guildCreateSection.style.display = "block";
    if (guildCreateButton) guildCreateButton.style.display = "block";

    const separator = document.getElementById("guild-header-separator");
    if (separator) separator.style.display = "none";

    const leaveButton = document.getElementById("guild-leave-button");
    if (leaveButton) leaveButton.style.display = "none";

    if (guildMotdInput) endGuildMotdEdit(false);
    for (const id of ["guild-motd-row", "guild-ranks-button", "guild-member-panel", "guild-ranks-panel"]) {
      const el = document.getElementById(id);
      if (el) el.style.display = "none";
    }

    const existingMembers = guildMembersList.querySelectorAll(".guild-member");
    existingMembers.forEach(member => guildMembersList.removeChild(member));
    return;
  }

  if (guildCreateSection) guildCreateSection.style.display = "none";
  if (guildCreateButton) guildCreateButton.style.display = "none";
  if (guildMembersList) guildMembersList.style.display = "block";

  const separator = document.getElementById("guild-header-separator");
  if (separator) separator.style.display = "block";

  if (guildNameEl) {
    guildNameEl.textContent = guildNameValue;
    guildNameEl.style.display = "block";
  }

  const currentPlayer = Array.from(Cache.getInstance().players)
    .find((p: any) => p.id === cachedPlayerId);

  const isLeader = guildMembers.length > 0
    && guildMembers[0].toLowerCase() === currentPlayer?.username?.toLowerCase();

  const roster: Array<{ username: string; rank: number; public_note: string; officer_note?: string }> =
    currentPlayer?.guild_roster?.length ? currentPlayer.guild_roster : guildMembers.map((username, i) => ({ username, rank: i === 0 ? 0 : 1, public_note: "" }));
  const ranks: Array<{ index: number; name: string; permissions: number }> = currentPlayer?.guild_ranks || [];
  const rankName = (index: number) => ranks.find((rank) => rank.index === index)?.name || (index === 0 ? "Guild Master" : "Member");

  if (guildRank) {
    const myRank = currentPlayer?.guild_rank;
    guildRank.textContent = typeof myRank === "number" ? rankName(myRank) : "";
    guildRank.style.display = "block";
  }

  if (guildMemberCount) {
    guildMemberCount.textContent = `${guildMembers.length}`;
    guildMemberCount.style.display = "block";
  }

  const motdRow = document.getElementById("guild-motd-row");
  if (motdRow) motdRow.style.display = "";
  const motd = document.getElementById("guild-motd");
  // While the MOTD is being edited its text box stays: an update must not drop what is being typed.
  if (motd && !guildMotdInput) {
    motd.textContent = currentPlayer?.guild_motd || "No message of the day";
    motd.title = currentPlayer?.guild_motd || "";
  }
  const motdEdit = document.getElementById("guild-motd-edit");
  if (motdEdit) {
    const mayEdit = guildCan(GuildBit.SET_MOTD);
    if (!mayEdit && guildMotdInput) endGuildMotdEdit(false);
    motdEdit.style.display = mayEdit ? "block" : "none";
  }
  const ranksButton = document.getElementById("guild-ranks-button");
  if (ranksButton) ranksButton.style.display = currentPlayer?.guild_rank === 0 ? "block" : "none";
  refreshOpenGuildPanels();

  const leaveButton = document.getElementById("guild-leave-button");
  if (leaveButton) {
    if (isLeader) {
      leaveButton.textContent = "Disband Guild";
      leaveButton.style.display = "block";
    } else {
      leaveButton.textContent = "Leave Guild";
      leaveButton.style.display = "block";
    }
  }

  guildMembersList.querySelectorAll(".guild-member").forEach((el) => el.remove());
  const sorted = [...roster].sort((a, b) => a.rank - b.rank || a.username.toLowerCase().localeCompare(b.username.toLowerCase()));
  const cache = Cache.getInstance();
  for (const entry of sorted) {
    const lowerName = entry.username.toLowerCase();
    const row = document.createElement("div");
    row.className = "guild-member ui";
    row.dataset.username = lowerName;

    const name = document.createElement("div");
    name.className = "guild-member-username ui";
    name.innerText = entry.username.charAt(0).toUpperCase() + entry.username.slice(1);

    const rank = document.createElement("div");
    rank.className = "guild-member-rank ui";
    rank.innerText = rankName(entry.rank);

    const note = document.createElement("div");
    note.className = "guild-member-note ui";
    note.innerText = entry.public_note || "";

    const status = document.createElement("span");
    status.className = "guild-member-status ui";
    status.classList.add(cache.onlinePlayers.has(lowerName) ? "guild-online" : "guild-offline");

    row.append(name, rank, note, status);
    row.addEventListener("click", () => openGuildMemberPanel(entry.username));
    guildMembersList.appendChild(row);
  }
}

// Permission bits (engine systems/guildranks.ts). The client only uses them to hide buttons; the server decides.
const GuildBit = {
  INVITE: 1 << 4, KICK: 1 << 5, PROMOTE: 1 << 6, DEMOTE: 1 << 7, SET_MOTD: 1 << 8,
  EDIT_PUBLIC_NOTE: 1 << 9, VIEW_OFFICER_NOTE: 1 << 10, EDIT_OFFICER_NOTE: 1 << 11,
};
const GUILD_PERMISSION_LABELS: Array<[number, string]> = [
  [1 << 0, "Hear guild chat"], [1 << 1, "Talk in guild chat"],
  [1 << 2, "Hear officer chat"], [1 << 3, "Talk in officer chat"],
  [1 << 4, "Invite"], [1 << 5, "Kick"], [1 << 6, "Promote"], [1 << 7, "Demote"],
  [1 << 8, "Set MOTD"], [1 << 9, "Edit public notes"],
  [1 << 10, "See officer notes"], [1 << 11, "Edit officer notes"],
];

function guildSelf(): any {
  const cache = Cache.getInstance();
  return Array.from(cache.players).find((p: any) => p.id === cachedPlayerId);
}

function guildCan(bit: number): boolean {
  const me = guildSelf();
  if (!me || me.guild_rank === null || me.guild_rank === undefined) return false;
  if (me.guild_rank === 0) return true;
  const rank = (me.guild_ranks || []).find((r: any) => r.index === me.guild_rank);
  return !!rank && (rank.permissions & bit) === bit;
}

let guildPanelMember: string | null = null;
let guildPanelRank: number | null = null;

function openGuildMemberPanel(username: string) {
  guildPanelMember = username.toLowerCase();
  const panel = document.getElementById("guild-member-panel");
  if (panel) panel.style.display = "block";
  fillGuildMemberPanel();
}

function fillGuildMemberPanel() {
  const panel = document.getElementById("guild-member-panel");
  const me = guildSelf();
  if (!panel || !guildPanelMember || !me) return;
  const entry = (me.guild_roster || []).find((r: any) => r.username.toLowerCase() === guildPanelMember);
  if (!entry) { panel.style.display = "none"; guildPanelMember = null; return; }
  const self = entry.username.toLowerCase() === me.username?.toLowerCase();
  const below = typeof me.guild_rank === "number" && entry.rank > me.guild_rank;
  const lowest = Math.max(0, ...((me.guild_ranks || []).map((r: any) => r.index)));
  const show = (id: string, on: boolean) => { const el = document.getElementById(id); if (el) el.style.display = on ? "" : "none"; };

  (document.getElementById("guild-member-panel-name") as HTMLElement).innerText = entry.username.charAt(0).toUpperCase() + entry.username.slice(1);
  (document.getElementById("guild-member-panel-rank") as HTMLElement).innerText =
    (me.guild_ranks || []).find((r: any) => r.index === entry.rank)?.name || "";

  const publicNote = document.getElementById("guild-member-public-note") as HTMLInputElement;
  const officerNote = document.getElementById("guild-member-officer-note") as HTMLInputElement;
  publicNote.value = entry.public_note || "";
  publicNote.disabled = !(self || (below && guildCan(GuildBit.EDIT_PUBLIC_NOTE)));
  const seesOfficer = "officer_note" in entry;
  show("guild-member-officer-label", seesOfficer);
  show("guild-member-officer-note", seesOfficer);
  officerNote.value = entry.officer_note || "";
  officerNote.disabled = !((self || below) && guildCan(GuildBit.EDIT_OFFICER_NOTE));
  show("guild-member-save-notes", !publicNote.disabled || (seesOfficer && !officerNote.disabled));

  show("guild-member-promote", below && guildCan(GuildBit.PROMOTE) && entry.rank - 1 > me.guild_rank);
  show("guild-member-demote", below && guildCan(GuildBit.DEMOTE) && entry.rank < lowest);
  show("guild-member-kick", below && guildCan(GuildBit.KICK));
  show("guild-member-leader", me.guild_rank === 0 && !self);
}

function openGuildRanksPanel() {
  const panel = document.getElementById("guild-ranks-panel");
  if (panel) panel.style.display = "block";
  if (guildPanelRank === null) guildPanelRank = 1;
  fillGuildRanksPanel();
}

function fillGuildRanksPanel() {
  const panel = document.getElementById("guild-ranks-panel");
  const me = guildSelf();
  if (!panel || panel.style.display === "none" || !me) return;
  if (me.guild_rank !== 0) { panel.style.display = "none"; return; }
  const ranks: any[] = me.guild_ranks || [];
  if (!ranks.some((r) => r.index === guildPanelRank)) guildPanelRank = ranks[ranks.length - 1]?.index ?? 0;

  const list = document.getElementById("guild-ranks-list") as HTMLElement;
  list.replaceChildren();
  for (const rank of ranks) {
    const row = document.createElement("div");
    row.className = "guild-rank-row ui" + (rank.index === guildPanelRank ? " selected" : "");
    row.innerText = rank.name;
    row.addEventListener("click", () => { guildPanelRank = rank.index; fillGuildRanksPanel(); });
    list.appendChild(row);
  }

  const selected = ranks.find((r) => r.index === guildPanelRank);
  (document.getElementById("guild-rank-name") as HTMLInputElement).value = selected?.name || "";
  const boxes = document.getElementById("guild-rank-permissions") as HTMLElement;
  boxes.replaceChildren();
  for (const [bit, label] of GUILD_PERMISSION_LABELS) {
    const line = document.createElement("label");
    line.className = "guild-permission ui";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.className = "guild-checkbox ui";
    box.dataset.bit = String(bit);
    box.checked = selected?.index === 0 || ((selected?.permissions ?? 0) & bit) === bit;
    box.disabled = selected?.index === 0;
    line.append(box, document.createTextNode(label));
    boxes.appendChild(line);
  }
  const lowest = Math.max(...ranks.map((r) => r.index));
  const del = document.getElementById("guild-rank-delete") as HTMLButtonElement;
  del.disabled = ranks.length <= 2 || (me.guild_roster || []).some((m: any) => m.rank === lowest);
  (document.getElementById("guild-rank-add") as HTMLButtonElement).disabled = ranks.length >= 8;
}

const guildPanelFills: Array<[string, () => void]> = [
  ["guild-member-panel", fillGuildMemberPanel],
  ["guild-ranks-panel", fillGuildRanksPanel],
];
const guildPanelStale = new Set<string>();

function typingInPanel(panel: HTMLElement | null, el: Element | null): boolean {
  return !!panel && el instanceof HTMLInputElement && panel.contains(el);
}

function refreshOpenGuildPanels() {
  for (const [id, fill] of guildPanelFills) {
    if (typingInPanel(document.getElementById(id), document.activeElement)) {
      guildPanelStale.add(id);
      continue;
    }
    guildPanelStale.delete(id);
    fill();
  }
}

function updateGuildMemberOnlineStatus(username: string, isOnline: boolean) {
  if (!guildMembersList) return;
  const memberElement = guildMembersList.querySelector(
    `.guild-member[data-username="${username.toLowerCase()}"]`
  ) as HTMLElement;
  if (!memberElement) return;
  const statusElement = memberElement.querySelector(".guild-member-status") as HTMLElement;
  if (!statusElement) return;
  statusElement.classList.toggle("guild-online", isOnline);
  statusElement.classList.toggle("guild-offline", !isOnline);
}

function updatePartyMemberOnlineStatus(username: string, isOnline: boolean) {
  const partyContainer = document.getElementById("party-container");
  if (!partyContainer) return;
  const memberElement = partyContainer.querySelector(
    `.party-member[data-username="${username.toLowerCase()}"]`
  ) as HTMLElement;
  if (!memberElement) return;
  memberElement.classList.toggle("party-offline", !isOnline);
}

/**
 * A party frame's stats. `absorb` is the member's barrier as the packet carried it: a member out of view is not loaded
 * here, so the frame cannot read it from them.
 */
function updatePartyMemberStats(username: string, health: number, maxHealth: number, mana: number, maxMana: number, absorb?: number) {
  updateFarPartyTargetStats(username, health, maxHealth, mana, maxMana, absorb);
  partyStats.set(username.toLowerCase(), [username, health, maxHealth, mana, maxMana, absorb]);
  const partyContainer = document.getElementById("party-container");
  if (!partyContainer) return;

  const lowerUsername = username.toLowerCase();
  const memberElement = partyContainer.querySelector(
    `.party-member[data-username="${lowerUsername}"]`
  ) as HTMLElement;

  if (!memberElement) return;

  const healthProgress = memberElement.querySelector(".party-member-health-progress") as HTMLElement;
  const manaProgress = memberElement.querySelector(".party-member-mana-progress") as HTMLElement;

  if (healthProgress && maxHealth > 0) {
    const healthPercent = (health / maxHealth) * 100;
    const healthScale = Math.max(0, Math.min(1, health / maxHealth));
    healthProgress.style.setProperty("--health-scale", healthScale.toString());

    let colorClass = "green";
    if (healthPercent < 30) {
      colorClass = "red";
    } else if (healthPercent < 50) {
      colorClass = "orange";
    } else if (healthPercent < 80) {
      colorClass = "yellow";
    }

    const current = Array.from(healthProgress.classList).find(c =>
      ["green", "yellow", "orange", "red"].includes(c)
    );

    if (current !== colorClass) {
      healthProgress.classList.remove("green", "yellow", "orange", "red");
      healthProgress.classList.add(colorClass);
    }
  }

  if (manaProgress && maxMana > 0) {
    const manaScale = Math.max(0, Math.min(1, mana / maxMana));
    manaProgress.style.setProperty("--mana-scale", manaScale.toString());
  }

  const [healthValue, manaValue] = memberElement.querySelectorAll<HTMLElement>(".party-member-value");
  if (healthValue && maxHealth > 0) healthValue.textContent = `${Math.max(0, Math.round(health))}/${Math.round(maxHealth)}`;
  if (manaValue && maxMana > 0) manaValue.textContent = `${Math.max(0, Math.round(mana))}/${Math.round(maxMana)}`;

  const absorbOverlay = memberElement.querySelector(".party-member-health-absorb") as HTMLElement;
  if (absorbOverlay) {
    const memberData = Array.from(Cache.getInstance().players).find(
      (p: any) => p.username?.toLowerCase() === lowerUsername
    ) as any;
    const absorbtion = partyAbsorb(absorb, memberData?.stats?.absorbtion);
    if (absorbtion > 0 && maxHealth > 0) {
      const absorbScale = Math.max(0, Math.min(1, absorbtion / maxHealth));
      absorbOverlay.style.setProperty("--absorb-scale", absorbScale.toString());
      absorbOverlay.style.display = "block";
    } else {
      absorbOverlay.style.display = "none";
    }
  }
}


/** How full each bar was last shown: asked for every frame, and each animation has the browser style the page again. */
const barShown = new WeakMap<HTMLElement, number>();
function fillTo(bar: HTMLElement, percent: number): boolean {
  const xscale = Math.max(0, Math.min(1, percent / 100)) || 0;
  if (barShown.get(bar) === xscale) return false;
  barShown.set(bar, xscale);
  bar.animate([
    { transform: `scaleX(${xscale})` }
  ], {
    duration: 0,
    fill: 'forwards'
  });
  return true;
}

function updateHealthBar(bar: HTMLDivElement, healthPercent: number) {
  if (!fillTo(bar, healthPercent)) return;

  let colorClass = "green";
  if (healthPercent < 30) {
    colorClass = "red";
  } else if (healthPercent < 50) {
    colorClass = "orange";
  } else if (healthPercent < 80) {
    colorClass = "yellow";
  }

  const current = Array.from(bar.classList).find(c =>
    ["green", "yellow", "orange", "red"].includes(c)
  );

  if (current !== colorClass) {
    bar.classList.remove("green", "yellow", "orange", "red");
    bar.classList.add(colorClass);
  }

  if (!bar.classList.contains("ui")) {
    bar.classList.add("ui");
  }
}

function updateManaBar(bar: HTMLDivElement, manaPercent: number) {
  fillTo(bar, manaPercent);
}

const valuesShown: Record<string, string> = {};
/** Writes what a bar of the hotbar stands at, as the unit frames do: "120 / 200". */
function showBarValue(bar: keyof typeof barValues, has: number, most: number): void {
  const says = most > 0 ? `${Math.max(0, Math.round(has))} / ${Math.round(most)}` : "", on = barValues[bar];
  if (!on || valuesShown[bar] === says) return;
  on.textContent = valuesShown[bar] = says;
}

/** The absorption last drawn over the health bar, as the share of it and nothing for none. */
let absorptionShown = -1;

function updateAbsorptionBar(absorbtion: number, totalMaxHealth: number) {
  if (!absorptionOverlayCtx) return;
  const ctxA = absorptionOverlayCtx;
  const share = absorbtion > 0 && totalMaxHealth > 0 ? absorbtion / totalMaxHealth : 0;
  if (share === absorptionShown) return;
  absorptionShown = share;
  ctxA.clearRect(0, 0, 179, 16);
  if (!absorbtion || absorbtion <= 0 || !totalMaxHealth || totalMaxHealth <= 0) return;

  const width = Math.max(0, Math.min(1, absorbtion / totalMaxHealth)) * 179;
  const barTop = 3;
  const barHeight = 10;

  // Light, very transparent blue fill from left to the value point, with a soft overall glow
  ctxA.shadowColor = "rgba(180, 220, 255, 0.7)";
  ctxA.shadowBlur = 6;
  ctxA.fillStyle = "rgba(180, 220, 255, 0.4)";
  ctxA.fillRect(0, barTop, width, barHeight);

  // Glowing border on the right side of the bar's value point
  ctxA.shadowColor = "rgba(200, 230, 255, 0.95)";
  ctxA.shadowBlur = 9;
  ctxA.fillStyle = "rgba(210, 235, 255, 0.6)";
  ctxA.fillRect(Math.max(0, width - 1.5), barTop, 2, barHeight);
  ctxA.shadowBlur = 0;
}

/** Keeps the time left on the player's own cast bar for as long as the bar is there. */
function countDown(bar: HTMLElement, endsAt: number): void {
  const text = bar.children[2] as HTMLElement | undefined;
  if (!text) return;
  const show = () => { text.textContent = (Math.max(0, endsAt - performance.now()) / 1000).toFixed(1); };
  show();
  const timer = setInterval(() => { if (activeCastbarClone === bar) show(); else clearInterval(timer); }, 100);
}

/** Where the filling of the own cast bar is when this much of the cast is done: it comes in from the left, so its end keeps its shape. */
const castFill = (share: number): string => `translateX(${(Math.max(0, Math.min(1, share)) - 1) * 100}%)`;

function castSpell(id: string, spell: string, time: number) {
  const shownName = castName(spell);
  spell = spell.toLowerCase();

  if (id !== cachedPlayerId) {
    const cache = Cache.getInstance();
    const player = Array.from(cache.players).find(p => p.id === id);

    if (player) {
      if (time === 0) {
        player.castingSpell = null;
        player.castingDuration = 0;
        player.castingInterrupted = false;
        return;
      }
      if (spell === 'interrupted' || spell === 'failed') {

        if (player.castingSpell && !player.castingInterrupted) {
          const elapsed = performance.now() - player.castingStartTime;
          player.castingInterruptedProgress = Math.min(elapsed / player.castingDuration, 1);
        } else {
          player.castingInterruptedProgress = 0;
        }

        player.castingSpell = spell.charAt(0).toUpperCase() + spell.slice(1);
        player.castingInterrupted = true;
        player.castingStartTime = performance.now();
        player.castingDuration = 1500;
      } else {

        player.castingSpell = shownName;
        player.castingStartTime = performance.now();
        player.castingDuration = time * 1000;
        player.castingInterrupted = false;
        player.castingInterruptedProgress = undefined;
      }
    }
    return;
  }

  if (time === 0) {
    if (activeCastbarClone) {
      activeCastbarClone.remove();
      activeCastbarClone = null;
    }
    const cache = Cache.getInstance();
    const localPlayer = Array.from(cache.players).find(p => p.id === cachedPlayerId);
    if (localPlayer) {
      localPlayer.castingSpell = null;
      localPlayer.castingDuration = 0;
      localPlayer.castingInterrupted = false;
    }
    return;
  }

  let currentProgress = 0;
  if (activeCastbarClone && (spell == 'interrupted' || spell == 'failed')) {
    if (spell == 'failed') {

      currentProgress = 1.0;
    } else {

      const cloneProgress = activeCastbarClone.querySelector("#castbar-progress") as HTMLDivElement;
      if (cloneProgress) {
        const animations = cloneProgress.getAnimations();
        for (const anim of animations) {
          if (anim.effect && (anim.effect as KeyframeEffect).getKeyframes().some((kf: any) => kf.transform)) {
            const currentTime = anim.currentTime as number;
            const duration = (anim.effect as AnimationEffect).getTiming().duration as number;
            if (currentTime && duration) {
              currentProgress = currentTime / duration;
            }
            break;
          }
        }
      }
    }
  }

  if (activeCastbarClone) {
    activeCastbarClone.remove();
    activeCastbarClone = null;
  }

  if (spell == 'interrupted' || spell == 'failed') {

    const cache = Cache.getInstance();
    const localPlayer = Array.from(cache.players).find(p => p.id === cachedPlayerId);
    if (localPlayer) {
      if (!localPlayer.castingInterrupted) {
        const elapsed = performance.now() - localPlayer.castingStartTime;
        localPlayer.castingInterruptedProgress = Math.min(elapsed / localPlayer.castingDuration, 1);
      }
      localPlayer.castingSpell = spell.charAt(0).toUpperCase() + spell.slice(1);
      localPlayer.castingInterrupted = true;
      localPlayer.castingStartTime = performance.now();
      localPlayer.castingDuration = 1500;
    }

    const interruptClone = castbar.cloneNode(true) as HTMLDivElement;
    interruptClone.id = "castbar-active-clone";

    interruptClone.style.display = "block";
    interruptClone.style.position = "fixed";
    interruptClone.style.zIndex = "100";

    const children = interruptClone.children;
    const clonedProgress = children[0]?.firstElementChild as HTMLDivElement;
    const clonedText = children[1] as HTMLDivElement;

    if (clonedProgress && clonedText) {

      clonedProgress.style.transform = castFill(currentProgress);

      interruptClone.classList.add(spell);
      interruptClone.style.setProperty("--bar", barPicture(spell as CastState));
      clonedText.innerText = spell.charAt(0).toUpperCase() + spell.slice(1);

      clonedProgress.getAnimations().forEach(anim => anim.cancel());
    }

    castbar.parentNode?.insertBefore(interruptClone, castbar.nextSibling);
    activeCastbarClone = interruptClone;

    setTimeout(() => {
      if (activeCastbarClone === interruptClone) {
        interruptClone.remove();
        activeCastbarClone = null;
      }
    }, 1500);

    return;
  }

  const castClone = castbar.cloneNode(true) as HTMLDivElement;
  castClone.id = "castbar-active-clone";

  const children = castClone.children;
  const clonedProgress = children[0]?.firstElementChild as HTMLDivElement;
  const clonedText = children[1] as HTMLDivElement;

  if (clonedProgress && clonedText) {

    castClone.style.display = "block";
    castClone.style.position = "fixed";
    castClone.style.zIndex = "100";

    clonedProgress.style.transform = castFill(0);
    castClone.style.setProperty("--bar", barPicture("casting"));

    clonedText.innerText = shownName;

    const timeMs = time * 1000;

    clonedProgress.animate([
      { transform: castFill(0) },
      { transform: castFill(1) }
    ], {
      duration: timeMs,
      fill: 'forwards'
    });

    castbar.parentNode?.insertBefore(castClone, castbar.nextSibling);
    activeCastbarClone = castClone;
    countDown(castClone, performance.now() + time * 1000);

    setTimeout(() => {
      if (activeCastbarClone === castClone) {
        castClone.remove();
        activeCastbarClone = null;
      }
    }, timeMs + 100);
  }
}

function saveInventoryConfiguration() {
  flushInventorySlots();
}

function saveInventorySlots() {
  const cache = Cache.getInstance();
  const inventorySlots = inventoryGrid.querySelectorAll(".slot");
  inventorySlots.forEach((s, idx) => {
    const el = s as HTMLElement;
    if (el.dataset.itemName) {
      const invItem = rowOf(cache.inventory || [], el.dataset.itemId, el.dataset.itemName);
      if (invItem) invItem.slot = idx;
    }
  });
}

/** Equips a copy from the bags, once its player agrees when it binds on equip. False when they did not. */
async function equipWithConfirm(row: any, name: string, slotIndex: number): Promise<boolean> {
  if (needsBindConfirm(row) && !(await confirmDialog({ title: `Equip ${name}?`, body: BIND_CONFIRM, okLabel: "Equip" }))) return false;
  sendRequest({ type: "EQUIP_ITEM", data: equipData(row, name, slotIndex) });
  return true;
}

function flushInventorySlots() {
  const cache = Cache.getInstance();
  const held = Array.from(inventoryGrid.querySelectorAll(".slot")).map((s) => {
    const el = s as HTMLElement;
    return { name: el.dataset.itemName, id: el.dataset.itemId };
  });
  // Each copy of worn equipment is its own row: its id says which one stands in which slot.
  const slots = slotEntries(held, cache.inventory || []);
  if (slots.length > 0) {
    sendRequest({ type: "SAVE_INVENTORY_SLOTS", data: { slots } });
  }
}

async function loadInventoryConfiguration(inventoryConfig: any, inventoryData: any[]) {

  const itemMap: { [key: string]: any } = {};
  inventoryData.forEach(item => {
    itemMap[item.name] = item;
  });

  const sortedInventory: any[] = [];
  const usedItems = new Set<string>();

  Object.keys(inventoryConfig).sort((a, b) => parseInt(a) - parseInt(b)).forEach(index => {
    const itemName = inventoryConfig[index];
    if (itemName && itemMap[itemName] && !usedItems.has(itemName)) {
      sortedInventory.push(itemMap[itemName]);
      usedItems.add(itemName);
    }
  });

  inventoryData.forEach(item => {
    if (!usedItems.has(item.name)) {
      sortedInventory.push(item);
    }
  });

  return sortedInventory;
}

let hotbarLoads = 0;

/** Puts a saved layout on the hotbar, in place of all that is on it. */
function layHotbar(hotbarConfig: any, iconOf: (spell: string) => string | undefined, known?: (spell: string) => boolean) {
  const held = layoutSlots(hotbarConfig, hotbarSlots.length, known);
  hotbarSlots.forEach((slot, index) => {
    const spellName = held[index];

    // (an item is drawn from the bags, below)
    if (spellName?.startsWith("item:")) {
      slot.dataset.spellName = spellName;
      return;
    }

    // Preserve the hotbar key label
    const existingKey = slot.querySelector(".hotbar-key");
    slot.innerHTML = "";
    if (existingKey) slot.appendChild(existingKey);
    slot.classList.toggle("empty", !spellName);
    if (!spellName) {
      delete slot.dataset.spellName;
      return;
    }

    slot.dataset.spellName = spellName;
    const iconImage = new Image();
    iconImage.src = iconOf(spellName) || getMissingIconUrl();
    iconImage.draggable = false;
    iconImage.addEventListener("error", () => {
      if (iconImage.src !== getMissingIconUrl()) iconImage.src = getMissingIconUrl();
    }, { once: true });
    slot.appendChild(iconImage);
  });
  refreshHotbarItems();
}

/** The hotbar of the subclass just taken (HOTBAR). The server has it stored: it is not saved back. */
export function replaceHotbar(hotbarConfig: any) {
  // (one still waiting for the spell book's icons is out of date)
  hotbarLoads++;
  hotbarSaves.layoutArrived();
  const spells = Cache.getInstance().spells;
  layHotbar(hotbarConfig, (spell) => spells[spell]?.spriteUrl, (spell) => !!spells[spell]);
}

async function loadHotbarConfiguration(hotbarConfig: any) {
  const load = ++hotbarLoads;

  const waitForSpellbookImages = async (maxAttempts = 50, delayMs = 100) => {
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const spellbookSpells = document.querySelectorAll("#spell-book-container #grid .slot") as NodeListOf<HTMLDivElement>;
      const imagesExist = Array.from(spellbookSpells).some(slot => slot.querySelector("img"));

      if (imagesExist) {
        return true;
      }

      await new Promise(resolve => setTimeout(resolve, delayMs));
    }

    return false;
  };

  await waitForSpellbookImages();
  if (load !== hotbarLoads) return;

  const spellbookSpells = document.querySelectorAll("#spell-book-container #grid .slot") as NodeListOf<HTMLDivElement>;
  const spellImageMap: { [key: string]: string } = {};

  spellbookSpells.forEach(slot => {
    const spellName = slot.dataset.spellName;
    const img = slot.querySelector("img") as HTMLImageElement;
    if (spellName && img) {
      spellImageMap[spellName] = img.src;
    }
  });

  layHotbar(hotbarConfig, (spell) => spellImageMap[spell]);
}

// Member panel, MOTD and rank editor. Panels close only by their X.
const byId = (id: string) => document.getElementById(id) as HTMLElement | null;

byId("guild-member-panel-close")?.addEventListener("click", () => { guildPanelMember = null; byId("guild-member-panel")!.style.display = "none"; });
byId("guild-ranks-close")?.addEventListener("click", () => { byId("guild-ranks-panel")!.style.display = "none"; });
byId("guild-ranks-button")?.addEventListener("click", () => openGuildRanksPanel());

byId("guild-member-promote")?.addEventListener("click", () => { if (guildPanelMember) sendRequest({ type: "GUILD_PROMOTE", data: { username: guildPanelMember } }); });
byId("guild-member-demote")?.addEventListener("click", () => { if (guildPanelMember) sendRequest({ type: "GUILD_DEMOTE", data: { username: guildPanelMember } }); });
byId("guild-member-kick")?.addEventListener("click", () => { if (guildPanelMember) sendRequest({ type: "KICK_GUILD_MEMBER", data: { username: guildPanelMember } }); });
// Handing over the guild asks first, in the same popup as Disband: the old Guild Master cannot take it back.
byId("guild-member-leader")?.addEventListener("click", () => {
  const target = guildPanelMember;
  if (!target) return;
  document.getElementById("guild-confirm-popup")?.remove();

  const name = target.charAt(0).toUpperCase() + target.slice(1);
  const popup = document.createElement("div");
  popup.id = "guild-confirm-popup";
  popup.className = "popup";
  const title = document.createElement("h2");
  title.textContent = "Make Leader";
  const text = document.createElement("p");
  text.textContent = `Make ${name} the Guild Master? You will become an Officer.`;
  const buttons = document.createElement("div");
  buttons.className = "button-container";
  const confirm = document.createElement("button");
  confirm.id = "confirm-guild-leader";
  confirm.textContent = "Confirm";
  const cancel = document.createElement("button");
  cancel.id = "cancel-guild-leader";
  cancel.textContent = "Cancel";
  buttons.append(confirm, cancel);
  popup.append(title, text, buttons);
  document.body.appendChild(popup);

  confirm.addEventListener("click", () => {
    sendRequest({ type: "GUILD_TRANSFER_LEADER", data: { username: target } });
    popup.remove();
  });
  cancel.addEventListener("click", () => popup.remove());
});
byId("guild-member-save-notes")?.addEventListener("click", () => {
  if (!guildPanelMember) return;
  const publicNote = byId("guild-member-public-note") as HTMLInputElement;
  const officerNote = byId("guild-member-officer-note") as HTMLInputElement;
  // Only a note that was changed is sent.
  const entry = (guildSelf()?.guild_roster || []).find((r: any) => r.username.toLowerCase() === guildPanelMember);
  if (!publicNote.disabled && publicNote.value.trim() !== (entry?.public_note ?? "")) {
    sendRequest({ type: "GUILD_SET_NOTE", data: { username: guildPanelMember, note: publicNote.value, officer: false } });
  }
  if (!officerNote.disabled && officerNote.style.display !== "none" && officerNote.value.trim() !== (entry?.officer_note ?? "")) {
    sendRequest({ type: "GUILD_SET_NOTE", data: { username: guildPanelMember, note: officerNote.value, officer: true } });
  }
});

// Edit turns the MOTD into a text box and itself into Save; Save sends it and turns back. Escape leaves without saving.
let guildMotdInput: HTMLInputElement | null = null;

function endGuildMotdEdit(save: boolean) {
  const motd = byId("guild-motd");
  const button = byId("guild-motd-edit");
  if (save && guildMotdInput) sendRequest({ type: "GUILD_SET_MOTD", data: { motd: guildMotdInput.value } });
  guildMotdInput = null;
  if (motd) motd.textContent = guildSelf()?.guild_motd || "No message of the day";
  if (button) button.textContent = "Edit";
}

byId("guild-motd-edit")?.addEventListener("click", () => {
  if (guildMotdInput) {
    endGuildMotdEdit(true);
    return;
  }
  const motd = byId("guild-motd");
  if (!motd) return;
  const input = document.createElement("input");
  input.type = "text";
  input.maxLength = 128;
  input.className = "guild-input ui";
  input.autocomplete = "off";
  input.spellcheck = false;
  input.value = guildSelf()?.guild_motd || "";
  guildMotdInput = input;
  motd.replaceChildren(input);
  (byId("guild-motd-edit") as HTMLElement).textContent = "Save";
  input.focus();
  input.addEventListener("keydown", (event) => {
    // Kept from the game's keys (Enter would open chat): Enter saves as the button does, Escape leaves.
    if (event.key !== "Enter" && event.key !== "Escape") return;
    event.stopPropagation();
    event.preventDefault();
    endGuildMotdEdit(event.key === "Enter");
  });
});

byId("guild-rank-save")?.addEventListener("click", () => {
  if (guildPanelRank === null) return;
  const name = (byId("guild-rank-name") as HTMLInputElement).value;
  let permissions = 0;
  byId("guild-rank-permissions")?.querySelectorAll<HTMLInputElement>("input[type=checkbox]").forEach((box) => { if (box.checked) permissions |= Number(box.dataset.bit); });
  sendRequest({ type: "GUILD_EDIT_RANK", data: guildPanelRank === 0 ? { index: 0, name } : { index: guildPanelRank, name, permissions } });
});
byId("guild-rank-add")?.addEventListener("click", () => {
  // The name box still shows the selected rank's name unless something new was typed into it.
  const typed = (byId("guild-rank-name") as HTMLInputElement).value.trim();
  const selected = (guildSelf()?.guild_ranks || []).find((r: any) => r.index === guildPanelRank);
  const name = !typed || typed === selected?.name ? "New Rank" : typed;
  sendRequest({ type: "GUILD_ADD_RANK", data: { name } });
});
byId("guild-rank-delete")?.addEventListener("click", () => sendRequest({ type: "GUILD_DELETE_RANK", data: {} }));

// Enter in a note or the rank name saves, Escape leaves the box; neither reaches the game (which would focus chat).
for (const [inputId, saveId] of [
  ["guild-member-public-note", "guild-member-save-notes"],
  ["guild-member-officer-note", "guild-member-save-notes"],
  ["guild-rank-name", "guild-rank-save"],
]) {
  const input = byId(inputId) as HTMLInputElement | null;
  input?.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== "Escape") return;
    event.stopPropagation();
    event.preventDefault();
    if (event.key === "Enter") byId(saveId)?.click();
    input.blur();
  });
}

// A panel left stale while its inputs had focus is refilled once focus moves out of its inputs.
for (const [id, fill] of guildPanelFills) {
  const panel = byId(id);
  panel?.addEventListener("focusout", (event) => {
    if (!guildPanelStale.has(id) || typingInPanel(panel, event.relatedTarget as Element | null)) return;
    guildPanelStale.delete(id);
    fill();
  });
}

const guildLeaveButton = document.getElementById("guild-leave-button");
if (guildLeaveButton) {
  guildLeaveButton.addEventListener("click", () => {
    const currentPlayer = Array.from(Cache.getInstance().players).find((p: any) => p.id === cachedPlayerId);
    const isLeader = currentPlayer?.guild?.length > 0
      && currentPlayer?.guild?.[0]?.toLowerCase() === currentPlayer?.username?.toLowerCase();

    if (isLeader) {
      const existing = document.getElementById("guild-confirm-popup");
      if (existing) existing.remove();

      const popup = document.createElement("div");
      popup.id = "guild-confirm-popup";
      popup.className = "popup";
      popup.innerHTML = `
        <h2>Disband Guild</h2>
        <p>Are you sure you want to disband "${currentPlayer.guild_name}"? This cannot be undone.</p>
        <div class="button-container">
          <button id="confirm-disband">Disband</button>
          <button id="cancel-disband">Cancel</button>
        </div>
      `;
      document.body.appendChild(popup);

      document.getElementById("confirm-disband")?.addEventListener("click", () => {
        sendRequest({ type: "DISBAND_GUILD", data: null });
        popup.remove();
      });

      document.getElementById("cancel-disband")?.addEventListener("click", () => {
        popup.remove();
      });
    } else {
      sendRequest({ type: "LEAVE_GUILD", data: null });
    }
  });
}

if (guildCreateButton) {
  guildCreateButton.addEventListener("click", () => {
    const name = guildCreateInput?.value.trim();
    if (!name) return;
    sendRequest({
      type: "CREATE_GUILD",
      data: { name },
    });
    guildCreateInput.value = "";
  });
}

export {
    toggleUI, handleStatsUI, createPartyUI, createGuildUI, updateGuildMemberOnlineStatus, updatePartyMemberOnlineStatus, updatePartyMemberStats, updateHealthBar, updateManaBar, updateAbsorptionBar, updateBuffBar, startSpellCooldown, startPersistentSpellCooldown, startSpellLockout, castSpell,
    friendsListUI, inventoryUI, spellBookUI, questFrameUI, questLogUI, questTrackerUI, pauseMenu, menuElements, chatInput, canvas, ctx, fpsSlider, healthBar,
    manaBar, showBarValue, xpBar, musicSlider, effectsSlider, ambienceSlider, weatherSlider, mutedCheckbox, autoLootCheckbox, epilepsyCheckbox, statUI, overlay,
    optionsMenu, friendsList, friendsListSearch, onlinecount, progressBar, progressBarContainer, setLoadingHint, setLoadingEyebrow,
    inventoryGrid, chatMessages, loadingScreen, usernameLabel, levelLabel, damageLabel, healingLabel, resilienceLabel, armorLabel, critChanceLabel, critDamageLabel, avoidanceLabel,
    serverTime, ambience, ambienceCool, sunFlare, weatherCanvas, weatherCtx, lightCanvas, lightCtx, lightDodgeCanvas, lightDodgeCtx, lightLiftCanvas, lightLiftCtx, ghostCanvas, ghostCtx, aboveCanvas, aboveCtx, castbarCanvas, castbarCtx, debugLayerCanvas, debugLayerCtx, guildContainer, guildName, guildRank, guildMembersList,
    guildMemberCount, collectablesUI,
    hotbarSlots, saveHotbarConfiguration, loadHotbarConfiguration, equipmentLeftColumn, equipmentRightColumn, equipmentBottomCenter,
    saveInventoryConfiguration, loadInventoryConfiguration, saveInventorySlots, flushInventorySlots, setupInventorySlotHandlers, updateCurrencyDisplay,
};

function updateCurrencyDisplay() {
  const cache = Cache.getInstance();

  if (!cachedPlayerId) return;

  const currentPlayer = Array.from(cache.players).find(
    (p) => p.id === cachedPlayerId
  );

  if (!currentPlayer || !currentPlayer.currency) return;

  const goldElement = document.getElementById("currency-gold");
  const silverElement = document.getElementById("currency-silver");
  const copperElement = document.getElementById("currency-copper");

  if (goldElement) goldElement.textContent = currentPlayer.currency.gold.toString();
  if (silverElement) silverElement.textContent = currentPlayer.currency.silver.toString();
  if (copperElement) copperElement.textContent = currentPlayer.currency.copper.toString();
}

function setupInventorySlotHandlers() {
  const inventorySlots = inventoryGrid.querySelectorAll(".slot") as NodeListOf<HTMLDivElement>;

  inventorySlots.forEach((slot, index) => {

    slot.addEventListener("dblclick", async () => {
      // A consumable is used: the server answers with the bags and stats as they then are.
      if (slot.dataset.itemType === "consumable" && slot.dataset.itemName) {
        useItem(slot.dataset.itemName);
        return;
      }
      if (slot.dataset.itemType === "equipment" && slot.dataset.itemName) {
        hideItemTooltip();
        if (slot.dataset.equipmentSlot === "bag") {
          const bagSlots = document.querySelectorAll("[data-bag-slot]");
          let chosen: string | null = null;
          bagSlots.forEach((bs: any) => {
            if (!chosen && bs.classList.contains("bag-empty")) chosen = bs.dataset.bagSlot;
          });
          sendRequest({
            type: "BAG_EQUIP",
            data: { item: slot.dataset.itemName, slot: chosen || "slot_1" },
          });
        } else {
          const invItem = rowOf(cache.inventory || [], slot.dataset.itemId, slot.dataset.itemName);
          if (!(await equipWithConfirm(invItem, slot.dataset.itemName, index))) return;
          if (invItem && invItem.quantity > 1) {
            invItem.quantity -= 1;
            const ql = slot.querySelector('.quantity-label');
            if (ql) ql.textContent = `x${invItem.quantity}`;
          } else {
            slot.innerHTML = '';
            slot.dataset.itemName = '';
            slot.dataset.itemType = '';
            delete slot.dataset.equipmentSlot;
            slot.classList.add('empty');
            slot.draggable = false;
          }
        }
      }
    });

    // Touch double-tap for mobile (dblclick unreliable on touch devices)
    let lastTapTime = 0;
    slot.addEventListener("touchend", async (e) => {
      const now = Date.now();
      if (now - lastTapTime < 300) {
        e.preventDefault();
        if (slot.dataset.itemType === "consumable" && slot.dataset.itemName) {
          useItem(slot.dataset.itemName);
          lastTapTime = 0;
          return;
        }
        if (slot.dataset.itemType === "equipment" && slot.dataset.itemName) {
          hideItemTooltip();
          if (slot.dataset.equipmentSlot === "bag") {
            const bagSlots = document.querySelectorAll("[data-bag-slot]");
            let chosen: string | null = null;
            bagSlots.forEach((bs: any) => {
              if (!chosen && bs.classList.contains("bag-empty")) chosen = bs.dataset.bagSlot;
            });
            sendRequest({
              type: "BAG_EQUIP",
              data: { item: slot.dataset.itemName, slot: chosen || "slot_1" },
            });
          } else {
            const invItem = rowOf(cache.inventory || [], slot.dataset.itemId, slot.dataset.itemName);
            if (!(await equipWithConfirm(invItem, slot.dataset.itemName, index))) return;
            if (invItem && invItem.quantity > 1) {
              invItem.quantity -= 1;
              const ql = slot.querySelector('.quantity-label');
              if (ql) ql.textContent = `x${invItem.quantity}`;
            } else {
              slot.innerHTML = '';
              slot.dataset.itemName = '';
              slot.dataset.itemType = '';
              delete slot.dataset.equipmentSlot;
              slot.classList.add('empty');
              slot.draggable = false;
            }
          }
        }
      }
      lastTapTime = now;
    });

    slot.addEventListener("dragstart", (event: DragEvent) => {
      if (!slot.draggable) {
        event.preventDefault();
        return;
      }

      hideItemTooltip();

      if (event.dataTransfer) {
        event.dataTransfer.setData("inventory-rearrange-index", index.toString());

        const itemName = slot.dataset.itemName;
        if (itemName) {
          event.dataTransfer.setData("inventory-item-name", itemName);
          if (slot.dataset.itemId) event.dataTransfer.setData("inventory-item-id", slot.dataset.itemId);
        }

        if (slot.dataset.itemType === "equipment" && slot.dataset.equipmentSlot) {
          event.dataTransfer.setData("equipment-slot", slot.dataset.equipmentSlot);
        }

        event.dataTransfer.effectAllowed = "move";

        const origImg = slot.style.backgroundImage;
        slot.style.backgroundImage = "none";
        slot.style.background = "none";
        event.dataTransfer.setDragImage(slot, 20, 20);
        slot.style.backgroundImage = origImg;
        slot.style.background = "";
        slot.style.opacity = "0.5";
      }
    });

    slot.addEventListener("dragend", () => {
      slot.style.opacity = "1";
    });

    slot.addEventListener("dragover", (event: DragEvent) => {
      event.preventDefault();
      if (event.dataTransfer) {
        if (event.dataTransfer.types.includes("inventory-rearrange-index") ||
            event.dataTransfer.types.includes("equipped-item-slot")) {
          event.dataTransfer.dropEffect = "move";
        }
      }
    });

    slot.addEventListener("dragleave", () => {
      slot.style.border = "";
    });

    slot.addEventListener("drop", (event: DragEvent) => {
      event.preventDefault();
      slot.style.border = "";

      if (event.dataTransfer) {

        const equippedItemSlot = event.dataTransfer.getData("equipped-item-slot");
        const equippedItemName = event.dataTransfer.getData("equipped-item-name");

        if (equippedItemSlot && equippedItemName) {

          sendRequest({
            type: "UNEQUIP_ITEM",
            data: { slot: equippedItemSlot, targetSlotIndex: index },
          });
          return;
        }

        const sourceIndex = event.dataTransfer.getData("inventory-rearrange-index");

        if (sourceIndex !== "" && sourceIndex !== index.toString()) {
          const sourceSlot = inventorySlots[parseInt(sourceIndex)];

          const targetItemName = slot.dataset.itemName;
          const targetItemId = slot.dataset.itemId;
          const targetItemType = slot.dataset.itemType;
          const targetEquipmentSlot = slot.dataset.equipmentSlot;
          const targetImg = slot.querySelector("img") as HTMLImageElement;
          const targetImgSrc = targetImg ? targetImg.src : null;
          const targetHTML = slot.innerHTML;
          const targetClasses = Array.from(slot.classList).filter(c => c !== "slot" && c !== "ui");

          slot.innerHTML = "";
          slot.className = "slot ui";

          const sourceImg = sourceSlot.querySelector("img") as HTMLImageElement;
          if (sourceImg) {
            const newImg = new Image();
            newImg.src = sourceImg.src;
            newImg.draggable = false;
            newImg.width = 32;
            newImg.height = 32;
            newImg.style.pointerEvents = "none";
            slot.appendChild(newImg);
          }

          const sourceQuantityLabel = sourceSlot.querySelector(".quantity-label");
          if (sourceQuantityLabel) {
            const newQuantityLabel = sourceQuantityLabel.cloneNode(true) as HTMLElement;
            newQuantityLabel.style.pointerEvents = "none";
            slot.appendChild(newQuantityLabel);
          }

          if (sourceSlot.dataset.itemName) slot.dataset.itemName = sourceSlot.dataset.itemName;
          if (sourceSlot.dataset.itemId) slot.dataset.itemId = sourceSlot.dataset.itemId;
          else delete slot.dataset.itemId;
          if (sourceSlot.dataset.itemType) slot.dataset.itemType = sourceSlot.dataset.itemType;
          if (sourceSlot.dataset.equipmentSlot) slot.dataset.equipmentSlot = sourceSlot.dataset.equipmentSlot;

          Array.from(sourceSlot.classList).forEach(cls => {
            if (cls !== "slot" && cls !== "ui") slot.classList.add(cls);
          });

          slot.draggable = true;

          const cache = Cache.getInstance();
          removeItemTooltip(slot);
          setupItemTooltip(slot, () => {
            const itemName = slot.dataset.itemName;
            if (!itemName || !cache.inventory) return null;
            return rowOf(cache.inventory, slot.dataset.itemId, itemName);
          });

          sourceSlot.innerHTML = "";
          sourceSlot.className = "slot ui";

          if (targetItemName) {

            if (targetImgSrc) {
              const newImg = new Image();
              newImg.src = targetImgSrc;
              newImg.draggable = false;
              newImg.width = 32;
              newImg.height = 32;
              newImg.style.pointerEvents = "none";
              sourceSlot.appendChild(newImg);

              const targetQuantityLabel = document.createElement("div");
              const origQuantityLabel = targetHTML.match(/<div class="quantity-label">([^<]+)<\/div>/);
              if (origQuantityLabel) {
                targetQuantityLabel.classList.add("quantity-label");
                targetQuantityLabel.innerText = origQuantityLabel[1];
                targetQuantityLabel.style.pointerEvents = "none";
                sourceSlot.appendChild(targetQuantityLabel);
              }
            }

            if (targetItemName) sourceSlot.dataset.itemName = targetItemName;
            if (targetItemId) sourceSlot.dataset.itemId = targetItemId;
            else delete sourceSlot.dataset.itemId;
            if (targetItemType) sourceSlot.dataset.itemType = targetItemType;
            if (targetEquipmentSlot) sourceSlot.dataset.equipmentSlot = targetEquipmentSlot;

            targetClasses.forEach(cls => sourceSlot.classList.add(cls));
            sourceSlot.draggable = true;

            removeItemTooltip(sourceSlot);
            setupItemTooltip(sourceSlot, () => {
              const itemName = sourceSlot.dataset.itemName;
              if (!itemName || !cache.inventory) return null;
              return rowOf(cache.inventory, sourceSlot.dataset.itemId, itemName);
            });
          } else {

            delete sourceSlot.dataset.itemName;
            delete sourceSlot.dataset.itemId;
            delete sourceSlot.dataset.itemType;
            delete sourceSlot.dataset.equipmentSlot;
            sourceSlot.classList.add("empty");
            sourceSlot.draggable = false;

            removeItemTooltip(sourceSlot);
          }

          flushInventorySlots();
        }
      }
    });
  });
}