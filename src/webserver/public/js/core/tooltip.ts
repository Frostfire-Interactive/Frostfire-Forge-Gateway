import Cache from "./cache.js";
import { coinHtml, sellPriceOf } from "./coins.js";
import { bindingLine } from "./inventoryrows.js";
import { useText } from "./consumables.js";
import { requirementLine } from "./professionrules.js";
import { toZoomedPx, zoomOf } from "./uiscale.js";
import { descriptionLines } from "./effecttime.js";

export function formatDuration(totalSeconds: number): string {
  if (totalSeconds === Infinity) return "";
  const sec = Math.max(0, Math.floor(totalSeconds));
  if (sec < 60) return `${sec}`;
  return `${Math.ceil(sec / 60)}m`;
}

const tooltip = document.getElementById("item-tooltip") as HTMLDivElement;
const tooltipName = document.getElementById("tooltip-name") as HTMLDivElement;
const tooltipType = document.getElementById("tooltip-type") as HTMLDivElement;
const tooltipStats = document.getElementById("tooltip-stats") as HTMLDivElement;
const tooltipDescription = document.getElementById("tooltip-description") as HTMLDivElement;
const tooltipSell = document.getElementById("tooltip-sell") as HTMLDivElement | null;
const tooltipUse = document.getElementById("tooltip-use") as HTMLDivElement | null;

let currentTooltipElement: HTMLElement | null = null;
let currentItemData: any = null;
let currentMouseX: number = 0;
let currentMouseY: number = 0;
let currentTooltipKind: "item" | "spell" | "text" | null = null;

function showItemTooltip(element: HTMLElement, itemData: any, mouseX: number, mouseY: number, compareMode: boolean = false, force: boolean = false) {
  if (!force && window.matchMedia('(hover: none) and (pointer: coarse)').matches) return;
  if (!tooltip || !itemData) return;

  currentTooltipElement = element;
  currentItemData = itemData;
  currentMouseX = mouseX;
  currentMouseY = mouseY;
  currentTooltipKind = "item";

  tooltipName.className = "ui";
  tooltipName.innerText = "";
  tooltipType.innerText = "";
  tooltipStats.innerHTML = "";
  tooltipDescription.innerText = "";

  tooltipName.innerText = itemData.name || "Unknown Item";
  if (itemData.quality) {
    tooltipName.classList.add(itemData.quality.toLowerCase());
  }

  if (itemData.type === "equipment" && itemData.equipment_slot) {
    const slotName = itemData.equipment_slot.replace(/_/g, " ");
    let typeText = `${slotName.charAt(0).toUpperCase() + slotName.slice(1)}`;

    if (itemData.level_requirement) {

      const cache = Cache.getInstance();
      const playerLevel = cache.players.size > 0
        ? Array.from(cache.players).find((p: any) => p.id === (window as any).cachedPlayerId)?.stats?.level || 1
        : 1;

      const meetsRequirement = playerLevel >= itemData.level_requirement;
      const requirementText = ` (Requires Level ${itemData.level_requirement})`;

      if (!meetsRequirement) {

        tooltipType.innerHTML = `${typeText}<span class="tt-bad">${requirementText}</span>`;
      } else {

        typeText += requirementText;
        tooltipType.innerText = typeText;
      }
    } else {
      tooltipType.innerText = typeText;
    }
  } else if (itemData.type) {
    tooltipType.innerText = itemData.type.charAt(0).toUpperCase() + itemData.type.slice(1);
  }
  // How it binds ("Soulbound", "Binds when equipped"): a line of its own above the type.
  const binds = bindingLine(itemData);
  if (binds) {
    const bound = document.createElement("div");
    bound.className = "tooltip-soulbound";
    bound.innerText = binds;
    tooltipType.prepend(bound);
  }
  // The profession and skill a recipe item needs, in red when the player does not have them.
  const needs = requirementLine(itemData, Cache.getInstance().professions);
  if (needs) {
    const line = document.createElement("div");
    line.innerText = needs.text;
    if (!needs.met) line.className = "tt-bad";
    tooltipType.append(line);
  }

  let equippedItem: any = null;
  if (compareMode && itemData.type === "equipment" && itemData.equipment_slot) {
    const cache = Cache.getInstance();
    const equippedItemName = cache.equipment?.[itemData.equipment_slot];
    if (equippedItemName && cache.inventory) {
      equippedItem = cache.inventory.find((item: any) => item.name === equippedItemName);
    }
  }

  const statNames = [
    { key: 'stat_damage', label: 'Damage', suffix: '' },
    { key: 'stat_healing', label: 'Healing', suffix: '' },
    { key: 'stat_armor', label: 'Armor', suffix: '%' },
    { key: 'stat_health', label: 'Health', suffix: '' },
    { key: 'stat_mana', label: 'Mana', suffix: '' },
    { key: 'stat_critical_chance', label: 'Critical Chance', suffix: '%' },
    { key: 'stat_critical_damage', label: 'Critical Damage', suffix: '%' },
    { key: 'stat_avoidance', label: 'Avoidance', suffix: '%' },
    { key: 'stat_resilience', label: 'Resilience', suffix: '' }
  ];

  let hasStats = false;
  // A consumable's stats are what using it gives for a time: its "Use:" line says them.
  (itemData.type === "consumable" ? [] : statNames).forEach(({ key, label, suffix }) => {
    const itemValue = itemData[key] || 0;
    const equippedValue = equippedItem?.[key] || 0;

    if (itemValue !== 0 || (compareMode && equippedItem && equippedValue !== 0)) {
      hasStats = true;
      const statDiv = document.createElement("div");

      if (compareMode && equippedItem) {

        const difference = itemValue - equippedValue;
        if (difference > 0) {

          statDiv.className = "tt-good";
          statDiv.innerText = `+${itemValue}${suffix} ${label} (+${difference}${suffix})`;
        } else if (difference < 0) {

          statDiv.className = "tt-bad";
          statDiv.innerText = `+${itemValue}${suffix} ${label} (${difference}${suffix})`;
        } else {

          statDiv.innerText = `+${itemValue}${suffix} ${label}`;
        }
      } else {

        statDiv.innerText = `+${itemValue}${suffix} ${label}`;
      }

      tooltipStats.appendChild(statDiv);
    }
  });

  if (!hasStats) {
    tooltipStats.style.display = "none";
  } else {
    tooltipStats.style.display = "block";
  }

  // What using it does, and where it cannot be used. Nothing is said of an item with no use.
  const use = useText(itemData);
  if (tooltipUse) {
    tooltipUse.style.display = use ? "block" : "none";
    tooltipUse.replaceChildren();
    if (use) {
      const line = document.createElement("div");
      line.innerText = use;
      tooltipUse.appendChild(line);
      const noCombat = itemData.no_combat && itemData.no_combat !== "0";
      if (noCombat) {
        const limit = document.createElement("div");
        limit.className = "tooltip-use-limit ui";
        limit.innerText = "Cannot be used in combat.";
        tooltipUse.appendChild(limit);
      }
    }
  }

  // (one that only says again what using it does is left out)
  if (itemData.description && use !== `Use: ${String(itemData.description).trim()}`) {
    // Shown again: an item before this one that had none hid it.
    tooltipDescription.style.display = "block";
    tooltipDescription.classList.add("tooltip-flavor");
    tooltipDescription.innerText = itemData.description;
  } else {
    tooltipDescription.style.display = "none";
  }

  // What a vendor pays for one. Nothing is said of an item vendors do not buy.
  const sells = sellPriceOf(itemData);
  if (tooltipSell) {
    tooltipSell.style.display = sells > 0 ? "flex" : "none";
    tooltipSell.innerHTML = sells > 0 ? `<span>Sells for</span>${coinHtml(sells)}` : "";
  }

  tooltip.style.display = "block";

  positionTooltip(mouseX, mouseY);
}

function positionTooltip(mouseX: number, mouseY: number) {
  if (!tooltip) return;

  const offset = 15;
  const padding = 10;

  const rect = tooltip.getBoundingClientRect();
  const tooltipWidth = rect.width;
  const tooltipHeight = rect.height;

  let x = mouseX + offset;
  let y = mouseY + offset;

  if (x + tooltipWidth > window.innerWidth - padding) {
    x = mouseX - tooltipWidth - offset;
  }

  if (y + tooltipHeight > window.innerHeight - padding) {
    y = mouseY - tooltipHeight - offset;
  }

  if (x < padding) {
    x = padding;
  }

  if (y < padding) {
    y = padding;
  }

  // Measured on the screen, written in the UI's zoom (uiscale.ts).
  const zoom = zoomOf(tooltip);
  tooltip.style.left = `${toZoomedPx(x, zoom)}px`;
  tooltip.style.top = `${toZoomedPx(y, zoom)}px`;
}

function hideItemTooltip() {
  if (tooltip) {
    tooltip.style.display = "none";
    currentTooltipElement = null;
    currentItemData = null;
    currentTooltipKind = null;
  }
}

function updateTooltipPosition(mouseX: number, mouseY: number) {
  if (tooltip && tooltip.style.display === "block") {
    positionTooltip(mouseX, mouseY);
  }
}

const HOLD_MS = 600;
const HOLD_MOVE_PX = 12;
const HOLD_TAP_MS = 300;

interface HoldState {
  timer: ReturnType<typeof setTimeout> | null;
  touch: { x: number; y: number; at: number } | null;
  consumeClick: boolean;
}

// Element whose hold-tooltip is currently open (touch only).
let holdOpenEl: HTMLElement | null = null;
let holdGuardInstalled = false;

const isTouchDevice = () =>
  typeof window !== "undefined" &&
  window.matchMedia("(hover: none) and (pointer: coarse)").matches;

function installHoldGuards(): void {
  if (holdGuardInstalled) return;
  holdGuardInstalled = true;
  // A new touch anywhere else dismisses an open hold-tooltip.
  document.addEventListener("touchstart", (e: TouchEvent) => {
    if (!holdOpenEl) return;
    if (holdOpenEl.contains(e.target as Node)) return;
    holdOpenEl = null;
    hideItemTooltip();
  }, { passive: true, capture: true });
  const endHold = (e: TouchEvent) => {
    const slot = (e.target as HTMLElement | null)?.closest?.("[data-hold-tip]") as HTMLElement | null;
    const st = (slot as any)?._holdTip as HoldState | undefined;
    if (st?.timer) { clearTimeout(st.timer); st.timer = null; }
  };
  document.addEventListener("touchend", endHold, { capture: true });
  document.addEventListener("touchcancel", endHold, { capture: true });
  document.addEventListener("touchend", (e: TouchEvent) => {
    const touches = (e as any).changedTouches;
    const touch = touches?.[0];
    if (!touch || touches.length !== 1) return;
    const target = e.target as HTMLElement | null;
    const slot = target?.closest?.("[data-hold-tip]") as HTMLElement | null;
    if (!slot || holdOpenEl !== slot) return;
    const st = (slot as any)._holdTip as HoldState | undefined;
    const started = st?.touch;
    if (!started) return;
    const dt = Date.now() - started.at;
    const moved = Math.abs(touch.clientX - started.x) > HOLD_MOVE_PX ||
      Math.abs(touch.clientY - started.y) > HOLD_MOVE_PX;
    if (dt > HOLD_TAP_MS || moved) return;
    holdOpenEl = null;
    hideItemTooltip();
    if (st) st.consumeClick = true;
    e.stopPropagation();
  }, { capture: true });
}

function clearHoldTooltip(element: HTMLElement): void {
  const handlers = (element as any)._holdTipHandlers;
  if (handlers) {
    element.removeEventListener("touchstart", handlers.onTouchStart);
    element.removeEventListener("touchmove", handlers.onTouchMove);
    element.removeEventListener("touchend", handlers.onTouchEnd);
    element.removeEventListener("touchcancel", handlers.onTouchCancel);
    element.removeEventListener("click", handlers.onClick);
    delete (element as any)._holdTipHandlers;
  }
  const st = (element as any)._holdTip as HoldState | undefined;
  if (st?.timer) clearTimeout(st.timer);
  delete (element as any)._holdTip;
  element.removeAttribute("data-hold-tip");
  if (holdOpenEl === element) {
    holdOpenEl = null;
  }
}

function setupHoldTooltip(element: HTMLElement, getItemData: () => any): void {
  if (!isTouchDevice()) return;
  installHoldGuards();
  clearHoldTooltip(element);
  element.setAttribute("data-hold-tip", "1");
  const init: HoldState = { timer: null, touch: null, consumeClick: false };
  (element as any)._holdTip = init;

  const stateOf = (): HoldState | undefined => (element as any)._holdTip;

  const clearTimer = () => {
    const st = stateOf();
    if (st?.timer) { clearTimeout(st.timer); st.timer = null; }
  };

  const onTouchStart = (e: TouchEvent) => {
    const st = stateOf();
    if (!st) return;
    const touch = e.touches[0];
    if (!touch || e.touches.length !== 1) return;
    st.touch = { x: touch.clientX, y: touch.clientY, at: Date.now() };
    clearTimer();
    st.timer = setTimeout(() => {
      st.timer = null;
      const fresh = stateOf();
      if (!fresh) return;
      // A second finger landed meanwhile: not a still single-finger hold.
      if (holdOpenEl === element) return;
      // A long-press drag beat us here: never pop a tooltip over a drag.
      if ((window as any).__touchDragActive) return;
      const data = getItemData();
      if (!data) return;
      holdOpenEl = element;
      showItemTooltip(element, data, touch.clientX, touch.clientY, false, true);
    }, HOLD_MS);
  };

  const onTouchMove = (e: TouchEvent) => {
    const st = stateOf();
    if (!st?.touch) return;
    const touch = e.touches[0];
    if (!touch) return;
    if (Math.abs(touch.clientX - st.touch.x) > HOLD_MOVE_PX || Math.abs(touch.clientY - st.touch.y) > HOLD_MOVE_PX) {
      clearTimer();
      st.touch = null;
      if (holdOpenEl === element) {
        holdOpenEl = null;
        hideItemTooltip();
      }
    }
  };

  const onTouchEnd = () => {
    clearTimer();
  };

  const onTouchCancel = () => {
    clearTimer();
    const st = stateOf();
    if (st) st.touch = null;
    if (holdOpenEl === element) {
      holdOpenEl = null;
      hideItemTooltip();
    }
  };

  const onClick = (e: Event) => {
    const st = stateOf();
    if (st?.consumeClick) {
      st.consumeClick = false;
      e.stopImmediatePropagation();
    }
  };

  element.addEventListener("touchstart", onTouchStart as EventListener, { passive: true });
  element.addEventListener("touchmove", onTouchMove as EventListener, { passive: true });
  element.addEventListener("touchend", onTouchEnd as EventListener);
  element.addEventListener("touchcancel", onTouchCancel as EventListener);
  element.addEventListener("click", onClick as EventListener);
  (element as any)._holdTipHandlers = { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel, onClick };
}

function setupItemTooltip(element: HTMLElement, getItemData: () => any) {
  // Touch devices get press-and-hold inspect alongside the hover handlers.
  setupHoldTooltip(element, getItemData);

  const handleMouseEnter = (e: MouseEvent) => {
    const itemData = getItemData();
    if (itemData && itemData.name) {

      const compareMode = e.shiftKey;
      showItemTooltip(element, itemData, e.clientX, e.clientY, compareMode);
    }
  };

  const handleMouseMove = (e: MouseEvent) => {
    if (currentTooltipElement === element) {
      updateTooltipPosition(e.clientX, e.clientY);

      const itemData = getItemData();
      if (itemData && itemData.name) {
        const compareMode = e.shiftKey;
        showItemTooltip(element, itemData, e.clientX, e.clientY, compareMode);
      }
    }
  };

  const handleMouseLeave = () => {
    if (currentTooltipElement === element) {
      hideItemTooltip();
    }
  };

  (element as any)._tooltipHandlers = {
    mouseenter: handleMouseEnter,
    mousemove: handleMouseMove,
    mouseleave: handleMouseLeave
  };

  element.addEventListener("mouseenter", handleMouseEnter);
  element.addEventListener("mousemove", handleMouseMove);
  element.addEventListener("mouseleave", handleMouseLeave);
}

function removeItemTooltip(element: HTMLElement) {
  const handlers = (element as any)._tooltipHandlers;
  if (handlers) {
    element.removeEventListener("mouseenter", handlers.mouseenter);
    element.removeEventListener("mousemove", handlers.mousemove);
    element.removeEventListener("mouseleave", handlers.mouseleave);
    delete (element as any)._tooltipHandlers;
  }

  // Disarm press-and-hold too: recycled slots must not fire with stale state.
  clearHoldTooltip(element);

  if (currentTooltipElement === element) {
    hideItemTooltip();
  }
}

function showSpellTooltip(element: HTMLElement, spellData: any, mouseX: number, mouseY: number, anchor: "cursor" | "bottom-right" = "cursor") {
  // Never show tooltips on mobile devices
  if (window.matchMedia('(hover: none) and (pointer: coarse)').matches) return;
  if (!tooltip || !spellData) return;

  currentTooltipElement = element;
  currentItemData = spellData;
  currentMouseX = mouseX;
  currentMouseY = mouseY;
  currentTooltipKind = "spell";

  tooltipName.className = "ui";
  tooltipName.classList.add("common");
  tooltipName.innerText = "";
  tooltipType.innerText = "";
  tooltipStats.innerHTML = "";
  tooltipDescription.innerText = "";
  // A spell is not something a vendor buys, nor an item to use.
  if (tooltipSell) tooltipSell.style.display = "none";
  if (tooltipUse) tooltipUse.style.display = "none";

  const rawName = spellData.name || "Unknown Spell";
  tooltipName.innerText = rawName.replace(/_/g, " ").replace(/\b\w/g, (c: string) => c.toUpperCase());

  tooltipType.innerText = spellData.isDebuff ? "Debuff" : spellData.activeEffect ? "Buff" : "Spell";

  // Each line's tone is a class (css/game.css: .tt-damage, .tt-heal, ...), so the tooltip's own colors read on it.
  const lines: { text: string; tone: string }[] = [];

  const aoeRadius = Number(spellData.aoe_radius) || 0;
  if (aoeRadius > 0) {
    lines.push({ text: `Area of Effect: ${aoeRadius}`, tone: "area" });
  }

  const damage = Number(spellData.damage) || 0;
  if (damage > 0) {
    lines.push({ text: `${damage} Damage`, tone: "damage" });
  } else if (damage < 0) {
    lines.push({ text: `${Math.abs(damage)} Healing`, tone: "heal" });
  }

  if (Array.isArray(spellData.effects)) {
    for (const effect of spellData.effects) {
      if (!effect) continue;
      if (effect.type === "absorbtion") {
        const duration = effect.duration ? ` for ${effect.duration}s` : "";
        lines.push({ text: `${effect.value} Absorb Shield${duration}`, tone: "shield" });
      } else if (effect.type === "damage_over_time") {
        const interval = Number(effect.interval) || 1;
        const duration = Number(effect.duration) || 0;
        let text = `${effect.value} Damage every ${interval}s for ${duration}s`;
        if (effect.stackable) {
          text += ` (stacks up to ${effect.max_stacks || 5})`;
        }
        lines.push({ text, tone: "dot" });
      } else if (effect.type === "interrupt") {
        const duration = Number(effect.duration) || 3;
        lines.push({ text: `Interrupts spell casting, locking spells for ${duration}s`, tone: "note" });
      }
    }
  }

  if (spellData.activeEffect) {
    const active = spellData.activeEffect;
    const stacks = Number(active.stacks) || 1;
    const kind = active.kind;
    if (kind === "dot") {
      const value = Number(active.value) || 0;
      const interval = Number(active.interval) || 1;
      if (value > 0) {
        lines.push({ text: `Taking ${value * stacks} Damage every ${interval}s`, tone: "damage" });
      } else if (value < 0) {
        lines.push({ text: `Restoring ${Math.abs(value) * stacks} Health every ${interval}s`, tone: "heal" });
      }
    } else if (kind === "slow") {
      const value = Number(active.value) || 0;
      if (value > 0) {
        lines.push({ text: `Movement slowed by ${value}%`, tone: "shield" });
      }
    } else if (kind === "barrier") {
      const amount = Number(active.amount) || 0;
      if (amount > 0) {
        lines.push({ text: `Absorbs ${amount} damage`, tone: "shield" });
      }
    } else if (!kind) {
      // Legacy fallback for payloads that predate kinds.
      const value = Number(active.value) || 0;
      if (spellData.isDebuff && value > 0) {
        const interval = Number(active.interval) || 1;
        lines.push({ text: `Taking ${value * stacks} Damage every ${interval}s`, tone: "damage" });
      }
    }
    for (const text of descriptionLines(active.description)) lines.push({ text, tone: "note" });
    if (stacks > 1) {
      lines.push({ text: `${stacks} Stacks`, tone: "note" });
    }
    const remaining = Number(active.remaining) || 0;
    if (remaining > 0 && Number.isFinite(remaining)) {
      const label = remaining < 60 ? `${remaining}s` : formatDuration(remaining);
      lines.push({ text: `${label} Remaining`, tone: "muted" });
    }
  }

  // What it costs and how long it takes: a row under the rest, the mana and cast time on the left, the cooldown on the
  // right.
  const meta: { text: string; tone: string }[] = [];
  if (!spellData.activeEffect) {
    // Mana is a percentage of base (level) mana, as WoW words it.
    if (spellData.mana) meta.push({ text: `${spellData.mana}% of base mana`, tone: "mana" });
    if (spellData.cast_time) meta.push({ text: `${spellData.cast_time}s cast`, tone: "muted" });
    else meta.push({ text: "Instant", tone: "muted" });
    if (spellData.cooldown) meta.push({ text: `${spellData.cooldown}s cooldown`, tone: "muted tt-right" });
  }

  if (lines.length > 0 || meta.length > 0) {
    lines.forEach(({ text, tone }) => {
      const statDiv = document.createElement("div");
      statDiv.className = `tt-${tone}`;
      statDiv.innerText = text;
      tooltipStats.appendChild(statDiv);
    });
    if (meta.length > 0) {
      const row = document.createElement("div");
      row.className = "tt-meta";
      for (const { text, tone } of meta) {
        const cell = document.createElement("span");
        cell.className = `tt-${tone}`;
        cell.innerText = text;
        row.appendChild(cell);
      }
      tooltipStats.appendChild(row);
    }
    tooltipStats.style.display = "block";
  } else {
    tooltipStats.style.display = "none";
  }

  if (spellData.description) {
    tooltipDescription.style.display = "block";
    tooltipDescription.classList.remove("tooltip-flavor");
    tooltipDescription.innerText = spellData.description;
  } else {
    tooltipDescription.style.display = "none";
  }

  tooltip.style.display = "block";
  if (anchor === "bottom-right") {
    positionTooltipBottomRight();
  } else {
    positionTooltip(mouseX, mouseY);
  }
}

function positionTooltipBottomRight() {
  if (!tooltip) return;
  const padding = 10;
  const rect = tooltip.getBoundingClientRect();
  const x = window.innerWidth - rect.width - padding;
  const y = window.innerHeight - rect.height - padding;
  const zoom = zoomOf(tooltip);
  tooltip.style.left = `${toZoomedPx(Math.max(padding, x), zoom)}px`;
  tooltip.style.top = `${toZoomedPx(Math.max(padding, y), zoom)}px`;
}

function setupSpellTooltip(element: HTMLElement, getSpellData: () => any, options?: { anchor?: "cursor" | "bottom-right" }) {
  const anchor = options?.anchor || "cursor";

  const handleMouseEnter = (e: MouseEvent) => {
    const spellData = getSpellData();
    if (spellData && spellData.name) {
      showSpellTooltip(element, spellData, e.clientX, e.clientY, anchor);
    }
  };

  const handleMouseMove = (e: MouseEvent) => {
    if (currentTooltipElement === element && anchor === "cursor") {
      updateTooltipPosition(e.clientX, e.clientY);
    }
  };

  const handleMouseLeave = () => {
    if (currentTooltipElement === element) {
      hideItemTooltip();
    }
  };

  (element as any)._tooltipHandlers = {
    mouseenter: handleMouseEnter,
    mousemove: handleMouseMove,
    mouseleave: handleMouseLeave
  };

  element.addEventListener("mouseenter", handleMouseEnter);
  element.addEventListener("mousemove", handleMouseMove);
  element.addEventListener("mouseleave", handleMouseLeave);
}

document.addEventListener("keydown", (e: KeyboardEvent) => {
  if (e.key === "Shift" && currentTooltipElement && currentItemData && currentTooltipKind === "item") {

    showItemTooltip(currentTooltipElement, currentItemData, currentMouseX, currentMouseY, true);
  }
});

document.addEventListener("keyup", (e: KeyboardEvent) => {
  if (e.key === "Shift" && currentTooltipElement && currentItemData && currentTooltipKind === "item") {

    showItemTooltip(currentTooltipElement, currentItemData, currentMouseX, currentMouseY, false);
  }
});

/** A plain tooltip in the same box: a name, a line under it (a button's chat command, say), and what it is in more words. */
export type TextTooltip = { name: string; type?: string; text?: string };

function showTextTooltip(element: HTMLElement, text: TextTooltip, mouseX: number, mouseY: number) {
  // Never show tooltips on mobile devices
  if (window.matchMedia('(hover: none) and (pointer: coarse)').matches) return;
  if (!tooltip || !text?.name) return;

  currentTooltipElement = element;
  currentItemData = text;
  currentMouseX = mouseX;
  currentMouseY = mouseY;
  currentTooltipKind = "text";

  tooltipName.className = "ui";
  tooltipName.classList.add("common");
  tooltipName.innerText = text.name;
  tooltipType.innerText = text.type ?? "";
  tooltipStats.innerHTML = "";
  tooltipStats.style.display = "none";
  tooltipDescription.innerText = text.text ?? "";
  tooltipDescription.classList.remove("tooltip-flavor");
  tooltipDescription.style.display = text.text ? "block" : "none";
  if (tooltipSell) tooltipSell.style.display = "none";
  if (tooltipUse) tooltipUse.style.display = "none";

  tooltip.style.display = "block";
  positionTooltip(mouseX, mouseY);
}

/** Shows `getText()` in the game's tooltip while the pointer is over `element`, following it; a press hides it. */
function setupTextTooltip(element: HTMLElement, getText: () => TextTooltip) {
  element.addEventListener("mouseenter", (e: MouseEvent) => showTextTooltip(element, getText(), e.clientX, e.clientY));
  element.addEventListener("mousemove", (e: MouseEvent) => {
    if (currentTooltipElement === element) updateTooltipPosition(e.clientX, e.clientY);
  });
  const hide = () => {
    if (currentTooltipElement === element) hideItemTooltip();
  };
  element.addEventListener("mouseleave", hide);
  element.addEventListener("mousedown", hide);
}

export { setupItemTooltip, removeItemTooltip, showItemTooltip, hideItemTooltip, updateTooltipPosition, setupSpellTooltip, showSpellTooltip, setupTextTooltip };
