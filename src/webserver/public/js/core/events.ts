import { sendRequest, sendViewSizeSoon, getIsLoaded, getMovementAllowed, cachedPlayerId, itemsByName, showNotification } from "./socket.js";
import { teleportsHome } from "./consumables.js";
import { isSelfDead, isSelfActionLocked, isSelfGhost, showGraveyardOfferPopup } from "./death.js";
import { spiritHealerAt } from "./spirithealer.js";
import Cache from "./cache.js";
import "./renderer.js";
import { worldContext } from "./gamecanvas.js";
const cache = Cache.getInstance();
import { chatInput, pauseMenu, optionsMenu, fpsSlider, musicSlider, effectsSlider, ambienceSlider, weatherSlider, mutedCheckbox, autoLootCheckbox, epilepsyCheckbox, canvas, ctx, friendsList } from "./ui.js";
import { showItemTooltip, hideItemTooltip } from "./tooltip.js";
import { frameSize } from "./cutsceneframe.js";
import { getUserHasInteracted, setUserHasInteracted, setControllerConnected, getLastSentDirection, setLastSentDirection, getStickDirection, setStickDirection,
    getLastTypingPacket, setLastTypingPacket, getContextMenuKeyTriggered, setContextMenuKeyTriggered, blacklistedKeys,
    pressedKeys,
    setIsKeyPressed,
    getIsKeyPressed,
    getIsMoving,
    handleKeyPress,
    keyHandlers,
    COOLDOWN_DURATION,
    cooldowns,
    stopMovement,
    setIsMoving} from "./input.js";
import { stickHeading } from "./stickheading.js";
import { friendsListSearch } from "./friends.js";
import { heldThroughWarp } from "./portaltransit.js";
import { createContextMenu, createNpcContextMenu, createPartyContextMenu, createGuildContextMenu, createFriendContextMenu, createIgnoredContextMenu } from "./actions.js";
import { isTrading, offerItem } from "./trade.js";
import { isVendorOpen, sellItem } from "./vendor.js";
import { touchStoneAt } from "./summonstones.js";
import { setPartyTarget } from "./partytarget.js";
import { pickablePlayer, shadowsStone, stoneAt } from "./stonelist.js";
import { editableNpcAt, npcAt, npcOver } from "./npcpick.js";
import { mouseOver } from "./hoverlight.js";
import { canOpenStaffTool } from "./stafftools.js";
import { isMailOpen, attachItem, openNearestMailbox, mailboxAt } from "./mail.js";
import { craftStationAt, openNearestStation, openStationAt } from "./crafting.js";
import { isAuctionOpen, sellAuctionItem } from "./auction.js";
import { useFlagUnder, useNearestFlag } from "./battleground.js";
import { gather, gatherNearest, gatherNodeAt } from "./gathering.js";
import { installFishingInput, tileClick } from "./fishing.js";
import { lootNearestCorpse, useNearestBody } from "./creatureloot.js";
import { timingKeyDown, timingKeyUp } from "./timingbar.js";
import { playerAt } from "./playerpick.js";
import { closeRadialMenu } from "./mobileui.js";
import "./creatureinput.js";
import "./skeletons.js";
import { pinching, applyWorldTransform, installWorldZoom, screenToWorld } from "./worldzoom.js";
import { actionFor, defaultCodeOf, type ActionId } from "./keybinds.js";
import "./keybindsui.js";
import { rowOf } from "./inventoryrows.js";
import "./slotsearch.js";
import "./bookpages.js";
import { warpOnMap } from "./worldmap.js";
import { clickWarp } from "./clickwarp.js";
import { onWindows } from "./overwindows.js";

const MOVE_ACTIONS: ReadonlySet<ActionId> = new Set<ActionId>(["moveUp", "moveLeft", "moveDown", "moveRight"]);
/** The movement keys held down: two of them can be for the same way (W and the up arrow). */
const heldMoveKeys = new Set<string>();

/**
 * Closes in on the nearest target (the Target Closest key). The current target stays until the server answers
 * with the next one: it does not flicker, and Tab on the only one there keeps it targeted.
 */
function targetClosest() {
  const from = screenToWorld(0, 0), to = screenToWorld(window.innerWidth, window.innerHeight);
  // What the screen shows, so that Tab picks nobody the player cannot see.
  sendRequest({ type: "TARGETCLOSEST", data: { current: currentTabTarget(), view: [from.x, from.y, to.x, to.y].map(Math.round) } });
}

/** What Tab cycles on from: the targeted creature (`c:<id>`) or player, or "" for none. */
function currentTabTarget(): string {
  if (typeof cache.targetId === "string" && cache.targetId.startsWith("c:")) return cache.targetId;
  const player = Array.from(cache.players).find((p) => p.targeted);
  return player ? String(player.id) : "";
}

/** Extra world pixels around an NPC that still count as a tap on it (touch only). */
const TOUCH_TARGET_SLOP = 24;
let typingTimer: number | null = null;

// Loot pickup state
let lootKeyDownTime: number | null = null;
let lootHolding = false;
export let lootPickupProgress = 0;
let nearestLootId: string | null = null;
const LOOT_HOLD_DURATION = 1500;
const LOOT_HOLD_DELAY = 250;
const LOOT_PROGRESS_DURATION = LOOT_HOLD_DURATION - LOOT_HOLD_DELAY;
const LOOT_PICKUP_RADIUS = 100;

let chestKeyDownTime: number | null = null;
let chestHolding = false;
export let chestInteractionProgress = 0;
let nearestChestId: string | null = null;
const CHEST_HOLD_DURATION = 1500;
const CHEST_HOLD_DELAY = 250;
const CHEST_PROGRESS_DURATION = CHEST_HOLD_DURATION - CHEST_HOLD_DELAY;
const CHEST_INTERACTION_RADIUS = 120;

export function updateLootPickup(playerX: number, playerY: number, playerMap: string): void {
  const cache = Cache.getInstance();
  const lootItems = cache.loot || [];
  const normalizedMap = (playerMap || "").replace(".json", "").toLowerCase();
  const localUsername = Array.from(cache.players).find(p => p.id === cachedPlayerId)?.username;

  let nearestId: string | null = null;
  let nearestDist = Infinity;

  for (const loot of lootItems) {
    // Loot with no owner is anyone's to take.
    if (loot.ownerId && String(loot.ownerId) !== String(localUsername)) continue;
    const lootMap = (loot.map || "").replace(".json", "").toLowerCase();
    if (lootMap !== normalizedMap) continue;
    const dx = playerX - loot.x;
    const dy = playerY - loot.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < nearestDist && dist <= LOOT_PICKUP_RADIUS) {
      nearestDist = dist;
      nearestId = loot.id;
    }
  }

  nearestLootId = nearestId;

  if (!nearestLootId || !lootKeyDownTime) {
    if (lootHolding || lootKeyDownTime) {
      lootKeyDownTime = null;
      lootHolding = false;
      lootPickupProgress = 0;
      (window as any)._lootPickupProgress = 0;
    }
    return;
  }

  const elapsed = performance.now() - lootKeyDownTime;

  if (!lootHolding && elapsed > LOOT_HOLD_DELAY) {
    lootHolding = true;
  }

  if (lootHolding) {
    lootPickupProgress = Math.min((elapsed - LOOT_HOLD_DELAY) / LOOT_PROGRESS_DURATION, 1);
    (window as any)._lootPickupProgress = lootPickupProgress;

    if (lootPickupProgress >= 1) {
      lootKeyDownTime = null;
      lootHolding = false;
      lootPickupProgress = 0;
      (window as any)._lootPickupProgress = 0;
      sendRequest({ type: "BATCH_PICKUP_LOOT", data: {} });
    }
  }
}

export function updateChestInteraction(playerX: number, playerY: number, playerMap: string): void {
  const cache = Cache.getInstance();
  const chests = cache.lootChests || [];
  const nmap = (playerMap || "").replace(".json", "").toLowerCase();
  let nearestId: string | null = null, nearestDist = Infinity;
  for (const c of chests) {
    if ((c.map || "").replace(".json", "").toLowerCase() !== nmap) continue;
    const d = Math.sqrt((playerX - c.x) ** 2 + (playerY - c.y) ** 2);
    if (d < nearestDist && d <= CHEST_INTERACTION_RADIUS) { nearestDist = d; nearestId = c.id; }
  }
  nearestChestId = nearestId;
  if (!nearestChestId || !chestKeyDownTime) {
    if (chestHolding || chestKeyDownTime) { chestKeyDownTime = null; chestHolding = false; chestInteractionProgress = 0; (window as any).chestInteractionProgress = 0; }
    return;
  }
  const elapsed = performance.now() - chestKeyDownTime;
  if (!chestHolding && elapsed > CHEST_HOLD_DELAY) { chestHolding = true; }
  if (chestHolding) {
    chestInteractionProgress = Math.min((elapsed - CHEST_HOLD_DELAY) / CHEST_PROGRESS_DURATION, 1);
    (window as any).chestInteractionProgress = chestInteractionProgress;
    if (chestInteractionProgress >= 1) {
      chestKeyDownTime = null; chestHolding = false; chestInteractionProgress = 0; (window as any).chestInteractionProgress = 0;
      sendRequest({ type: "OPEN_LOOT_CHEST", data: { chestId: nearestChestId } });
    }
  }
}

(window as any).updateLootPickup = updateLootPickup;
(window as any).updateChestInteraction = updateChestInteraction;
(window as any).chestInteractionProgress = 0;

const getActualViewportHeight = () => {
  if (window.visualViewport) {
    return window.visualViewport.height;
  }
  return window.innerHeight;
};

document.documentElement.style.setProperty('--viewport-height', `${getActualViewportHeight()}px`);

const userInteractionListener = () => {
  if (!getUserHasInteracted()) {
    setUserHasInteracted(true);
    document.removeEventListener("mousedown", userInteractionListener);
    document.removeEventListener("keydown", userInteractionListener);
    document.removeEventListener("touchstart", userInteractionListener);
  }
};

document.addEventListener("mousedown", userInteractionListener);
document.addEventListener("keydown", userInteractionListener);
document.addEventListener("touchstart", userInteractionListener);
window.addEventListener("gamepadconnected", () => {
  setControllerConnected(true);
});
window.addEventListener("gamepaddisconnected", () => {
  setControllerConnected(false);
});

window.addEventListener("gamepadjoystick", (e: CustomEventInit) => {
  // Where the stick points is kept even when the move is held back, for a node handoff to resume (socket.ts).
  const heldX = e.detail.x, heldY = e.detail.y;
  const heading = stickHeading(heldX, heldY, getStickDirection()), stickHeld = heading !== "";
  setStickDirection(heading);
  // A stick held through a portal walks only once let go (portaltransit.ts HeldKeys), as the keys do.
  const stickWalks = heldThroughWarp.stickFree(stickHeld);
  if (!getIsLoaded() || !getMovementAllowed()) {
    setLastSentDirection("");
    return;
  }
  if (!stickWalks) return;
  if (isSelfDead()) return;
  if (pauseMenu.style.display == "block") return;

  if (!stickHeld) {
    if (getLastSentDirection() !== "ABORT") {
      sendRequest({
        type: "MOVEXY",
            data: "ABORT",
      });
      setLastSentDirection("ABORT");
    }
    return;
  }

  const direction = heading;
  if (direction && direction !== getLastSentDirection()) {
    if (pauseMenu.style.display == "block") return;
    sendRequest({
      type: "MOVEXY",
          data: direction,
    });
    setLastSentDirection(direction);
  }
});

chatInput.addEventListener("input", () => {

  if (typingTimer) {
    window.clearTimeout(typingTimer);
  }

  if (getLastTypingPacket() + 1000 < performance.now()) {
    sendRequest({
      type: "TYPING",
      data: null,
    });
    setLastTypingPacket(performance.now());
  }

  typingTimer = window.setTimeout(() => {
    if (chatInput.value.length > 0) {
      sendRequest({
        type: "TYPING",
        data: null,
      });
      setLastTypingPacket(performance.now());
    }
  }, 1000);
});

// Left without sending (the X over a phone's keyboard, a tap beside it): the bubble goes at once.
chatInput.addEventListener("blur", () => {
  if (typingTimer) window.clearTimeout(typingTimer);
  typingTimer = null;
  if (chatInput.value.length > 0) sendRequest({ type: "STOPTYPING", data: null });
});

function menuOpen(): boolean {
  return pauseMenu.style.display === "block" || optionsMenu.style.display === "block";
}

window.addEventListener("keydown", async (e) => {
  // Handle Ctrl+S globally to prevent player movement and spam
  if (e.ctrlKey && e.key === 's') {
    e.preventDefault();
    e.stopPropagation();

    // Only trigger save if tile editor is active
    const tileEditor = (window as any).tileEditor;
    if (tileEditor?.isActive) {
      // Delegate to tile editor's save method which properly handles all data
      tileEditor.saveMap();
    }
    return;
  }

  // Ctrl+W closes the tab: blocked wherever the browser lets the page see it (full screen, an installed app's window).
  // In an ordinary tab the browser acts on it first; the "Leave site?" question asked while Ctrl is held stays for that
  // (beforeunload below). W itself still goes on to the game.
  if (e.ctrlKey && e.code === 'KeyW') {
    e.preventDefault();
  }

  if (e.key === 'ContextMenu' || e.code === 'ContextMenu') {
    setContextMenuKeyTriggered(true);
  }

  const action = actionFor(e.code);
  // The network overlay's key: F3 is the browser's "find next" by default.
  if (action === "network") e.preventDefault();

  if (blacklistedKeys.has(e.code)) {

    if (action === "targetClosest" && !getContextMenuKeyTriggered() && !menuOpen()) {
      targetClosest();
      e.preventDefault();
      return;
    }

    e.preventDefault();
    return;
  }
  if (!getIsLoaded() || (menuOpen() && e.code !== "Escape")) return;

  const activeElement = document.activeElement;
  const isTypingInInput = activeElement && (
    activeElement.tagName === 'INPUT' ||
    activeElement.tagName === 'TEXTAREA' ||
    (activeElement as HTMLElement).contentEditable === 'true'
  );
  if (isTypingInInput && !["Enter", "Escape"].includes(e.code)) return;

  if (e.repeat && !(action && MOVE_ACTIONS.has(action))) return;

  if (action === "targetClosest") {
    targetClosest();
    e.preventDefault();
    return;
  }

  if (action === "interact") {
    // an open timing bar has the key for itself
    if (e.repeat || timingKeyDown()) return;
    // Corpses and ghosts cannot pick up loot.
    if (isSelfActionLocked()) return;
    const cache = Cache.getInstance();
    const lootItems = cache.loot || [];
    const localUsername = Array.from(cache.players).find(p => p.id === cachedPlayerId)?.username;
    let nearOwned = false;
    for (const loot of lootItems) {
      if (loot.ownerId && String(loot.ownerId) !== String(localUsername)) continue;
      nearOwned = true;
      break;
    }
    if (nearOwned) {
      lootKeyDownTime = performance.now();
      lootHolding = false;
      lootPickupProgress = 0;
      (window as any)._lootPickupProgress = 0;
    }
    return;
  }

  if (action === "openChest") {
    if (e.repeat) return;
    // F is the fill tool while the map editor is open.
    if ((window as any).tileEditor?.isActive) return;
    // Corpses and ghosts cannot open chests.
    if (isSelfActionLocked()) return;
    const cache = Cache.getInstance();
    if ((cache.lootChests || []).length > 0) {
      chestKeyDownTime = performance.now();
      chestHolding = false;
      chestInteractionProgress = 0;
    }
    return;
  }

  if (action && MOVE_ACTIONS.has(action)) {
    if (e.code.startsWith("Arrow")) {
      // A list or a dropdown that has the focus keeps the arrows for itself; elsewhere they must not scroll.
      if (e.defaultPrevented || activeElement?.tagName === "SELECT") return;
      e.preventDefault();
    }
    heldMoveKeys.add(e.code);
    pressedKeys.add(defaultCodeOf(action));
    if (!getIsKeyPressed()) {
      setIsKeyPressed(true);
      if (!getIsMoving()) {
        handleKeyPress();
      }
    }
  }

  const now = Date.now();
  if (!action) return;
  // The handlers and cooldowns are named by the key each action had before it could be rebound.
  const key = defaultCodeOf(action);
  const handler = keyHandlers[key as keyof typeof keyHandlers];
  if (!handler) return;

  if (cooldowns[key] && now - cooldowns[key] < COOLDOWN_DURATION) return;

  cooldowns[key] = now;

  try {
    await handler();
    closeRadialMenu();
  } catch (err) {
    console.error(`Error handling key ${e.code}:`, err);
  }
});

window.addEventListener("keyup", (e) => {
  heldMoveKeys.delete(e.code);
  const activeElement = document.activeElement;
  const isTypingInInput = activeElement && (
    activeElement.tagName === 'INPUT' ||
    activeElement.tagName === 'TEXTAREA' ||
    (activeElement as HTMLElement).contentEditable === 'true'
  );
  if (isTypingInInput) return;

  const action = actionFor(e.code);
  if (action === "interact" && timingKeyUp()) return;

  if (menuOpen() && (action === "interact" || action === "openChest")) {
    lootKeyDownTime = null;
    lootHolding = false;
    lootPickupProgress = 0;
    (window as any)._lootPickupProgress = 0;
    chestKeyDownTime = null;
    chestHolding = false;
    chestInteractionProgress = 0;
    return;
  }

  if (action === "interact") {
    if (lootKeyDownTime) {
      if (!lootHolding && nearestLootId) {
        sendRequest({ type: "PICKUP_LOOT", data: { id: nearestLootId } });
      }
      lootKeyDownTime = null;
      lootHolding = false;
      lootPickupProgress = 0;
      (window as any)._lootPickupProgress = 0;
      return;
    }
    if (isSelfActionLocked()) return;
    if (lootNearestCorpse() || useNearestFlag()) return;
    import("./quest.js").then((m) => {
      // then the mailbox the player stands at, then the nearest gathering node in reach
      // (and then a crafting station, and a dead creature something can be done on)
      if (!m.tryInteractNpc() && !openNearestMailbox() && !openNearestStation() && !useNearestBody()) gatherNearest();
    });
    return;
  }

  if (action === "openChest") {
    if (chestKeyDownTime) {
      if (!chestHolding && nearestChestId) {
        sendRequest({ type: "OPEN_LOOT_CHEST", data: { chestId: nearestChestId } });
      }
      chestKeyDownTime = null;
      chestHolding = false;
      chestInteractionProgress = 0;
    }
    return;
  }

  if (action && MOVE_ACTIONS.has(action) && ![...heldMoveKeys].some((code) => actionFor(code) === action)) {
    pressedKeys.delete(defaultCodeOf(action));
    if (pressedKeys.size === 0) {
      setIsKeyPressed(false);
    }
  }
});

const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !(window as any).MSStream;
const isIPhone = /iPhone/.test(navigator.userAgent);
const isIPad = /iPad/.test(navigator.userAgent);

function updateOrientationClass() {
  const isLandscape = window.innerWidth > window.innerHeight;
  const viewportHeight = window.innerHeight;

  document.body.classList.remove('portrait-mode', 'landscape-mode', 'ios-device', 'iphone-device', 'ipad-device', 'mobile-landscape', 'small-landscape', 'tiny-landscape');

  if (isIOS) {
    document.body.classList.add('ios-device');
  }

  if (isIPhone) {
    document.body.classList.add('iphone-device');
  }

  if (isIPad) {
    document.body.classList.add('ipad-device');
  }

  if (isLandscape) {
    document.body.classList.add('landscape-mode');

    if (viewportHeight <= 600) {
      document.body.classList.add('mobile-landscape');

      if (viewportHeight <= 450) {
        document.body.classList.add('small-landscape');

        if (viewportHeight <= 380) {
          document.body.classList.add('tiny-landscape');
        }
      }
    }
  } else {
    document.body.classList.add('portrait-mode');
  }
}

function updateViewportMetrics() {
  const actualHeight = window.visualViewport ? window.visualViewport.height : window.innerHeight;

  // Don't update viewport height if tile editor is active (it would break NPC dialog positioning)
  const tileEditor = (window as any).tileEditor;
  if (!tileEditor?.isActive) {
    document.documentElement.style.setProperty('--viewport-height', `${actualHeight}px`);
  }

  if (document.getElementById("context-menu")) {
    document.getElementById("context-menu")!.remove();
  }

  updateOrientationClass();
}

function resizeGameCanvas() {
  const rawDpr = window.devicePixelRatio || 1;
  const isTouchDevice = window.matchMedia("(hover: none) and (pointer: coarse)").matches;
  const dpr = isTouchDevice ? Math.min(rawDpr, 2) : rawDpr;

  const bodyStyle = getComputedStyle(document.body);
  const frame = frameSize();
  const displayWidth = frame?.w ?? (parseFloat(bodyStyle.width) || window.innerWidth);
  const displayHeight = frame?.h ?? (parseFloat(bodyStyle.height) || window.innerHeight);

  const targetWidth = Math.round(displayWidth * dpr);
  const targetHeight = Math.round(displayHeight * dpr);

  if (canvas.width === targetWidth && canvas.height === targetHeight) {
    return;
  }

  const prevWidth = canvas.width;
  const prevHeight = canvas.height;

  let snapshot: HTMLCanvasElement | null = null;
  // (WebGL's is empty once it was shown: the next frame fills it)
  if (ctx && !worldContext() && prevWidth > 0 && prevHeight > 0) {
    snapshot = document.createElement("canvas");
    snapshot.width = prevWidth;
    snapshot.height = prevHeight;
    snapshot.getContext("2d")?.drawImage(canvas, 0, 0);
  }

  canvas.width = targetWidth;
  canvas.height = targetHeight;

  canvas.style.width = displayWidth + "px";
  canvas.style.height = displayHeight + "px";

  if (ctx) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    if (snapshot) {
      ctx.drawImage(snapshot, 0, 0, prevWidth, prevHeight, 0, 0, targetWidth, targetHeight);
    }

    // device pixels, the touch screens' 0.85 and the player's zoom (worldzoom.ts); set again every frame
    applyWorldTransform(ctx);

  }
}

function handleViewportResize() {
  updateViewportMetrics();
  resizeGameCanvas();
  sendViewSizeSoon();
}

window.addEventListener("resize", handleViewportResize);
window.visualViewport?.addEventListener("resize", handleViewportResize);
window.addEventListener("viewframe", resizeGameCanvas);

window.visualViewport?.addEventListener("scroll", updateViewportMetrics);

window.addEventListener("orientationchange", () => {

  setTimeout(() => {
    updateOrientationClass();
  }, 100);
});

function settleViewport() {
  const active = document.activeElement;
  // (a field with the keyboard up is where the browser moved the page to on purpose: left alone)
  const typing = active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement;
  const moved = window.scrollX !== 0 || window.scrollY !== 0 || (window.visualViewport?.offsetTop ?? 0) !== 0 || (window.visualViewport?.offsetLeft ?? 0) !== 0;
  if (moved && !typing) window.scrollTo(0, 0);
  if (!(window as any).tileEditor?.isActive) {
    document.documentElement.style.setProperty('--viewport-height', `${getActualViewportHeight()}px`);
  }
  updateOrientationClass();
  resizeGameCanvas();
}

function settleViewportSoon() {
  for (const delay of [0, 120, 400, 900]) setTimeout(settleViewport, delay);
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") settleViewportSoon();
});
window.addEventListener("pageshow", settleViewportSoon);
window.addEventListener("focus", settleViewportSoon);
window.addEventListener("orientationchange", settleViewportSoon);
// (and when the browser moves what is seen of the page by itself)
window.visualViewport?.addEventListener("scroll", settleViewport);

updateOrientationClass();

window.addEventListener("blur", () => {
  setIsKeyPressed(false);
  pressedKeys.clear();
  heldMoveKeys.clear();
});

document
  .getElementById("pause-menu-action-back")
  ?.addEventListener("click", () => {
    pauseMenu.style.display = "none";
  });

document
  .getElementById("pause-menu-action-options")
  ?.addEventListener("click", () => {

    pauseMenu.style.display = "none";
    optionsMenu.style.display = "block";
  });

const profileButton = document.getElementById("pause-menu-action-profile") as HTMLButtonElement | null;
profileButton?.addEventListener("click", () => {
  window.open("/manage-profile", "_blank");
});

// Saves like Logout but sends DISCONNECT, which keeps the web login (LOGOUT clears the token); then the character list.
const changeCharacterButton = document.getElementById("pause-menu-action-change-character") as HTMLButtonElement | null;
// Away from an inn the server counts down first (LOGOUT_COUNTDOWN); it answers LOGOUT_DONE when the player may go.
changeCharacterButton?.addEventListener("click", () => {
  pauseMenu.style.display = "none";
  sendRequest({ type: "DISCONNECT", data: null });
});

if (profileButton || changeCharacterButton) {
  new MutationObserver(() => {
    if (pauseMenu.style.display !== "block") return;
    const self = Array.from(Cache.getInstance().players).find((p) => p.id === cachedPlayerId);
    const display = self?.isGuest ? "none" : "";
    if (profileButton) profileButton.style.display = display;
    if (changeCharacterButton) changeCharacterButton.style.display = display;
  }).observe(pauseMenu, { attributes: true, attributeFilter: ["style"] });
}

document
  .getElementById("pause-menu-action-exit")
  ?.addEventListener("click", () => {
    // Away from an inn the server counts down first; LOGOUT_DONE takes the player to the start page (socket.ts).
    pauseMenu.style.display = "none";
    sendRequest({
      type: "LOGOUT",
      data: null,
    });
  });

document
  .getElementById("pause-menu-close")
  ?.addEventListener("click", () => {
    pauseMenu.style.display = "none";
  });

document
  .getElementById("options-menu-close")
  ?.addEventListener("click", () => {
    optionsMenu.style.display = "none";
  });

fpsSlider.addEventListener("input", () => {
  document.getElementById(
    "limit-fps-label"
  )!.innerText = `FPS: (${Number(fpsSlider.value) >= 240 ? "240+" : fpsSlider.value})`;
});

musicSlider.addEventListener("input", () => {
  document.getElementById(
    "music-volume-label"
  )!.innerText = `Music: (${musicSlider.value})`;
});

effectsSlider.addEventListener("input", () => {
  document.getElementById(
    "effects-volume-label"
  )!.innerText = `Effects: (${effectsSlider.value})`;
});

ambienceSlider.addEventListener("input", () => {
  document.getElementById(
    "ambience-volume-label"
  )!.innerText = `Ambience: (${ambienceSlider.value})`;
});

weatherSlider.addEventListener("input", () => {
  document.getElementById(
    "weather-volume-label"
  )!.innerText = `Weather: (${weatherSlider.value})`;
});

[fpsSlider, musicSlider, effectsSlider, ambienceSlider, weatherSlider, mutedCheckbox, autoLootCheckbox, epilepsyCheckbox].forEach(element => {
  element.addEventListener("change", () => {
    sendRequest({
      type: "CLIENTCONFIG",
          data: {
            fps: parseInt(fpsSlider.value),
            music_volume: parseInt(musicSlider.value) || 0,
            effects_volume: parseInt(effectsSlider.value) || 0,
            ambience_volume: parseInt(ambienceSlider.value) || 0,
            weather_volume: parseInt(weatherSlider.value) || 0,
            muted: mutedCheckbox.checked,
            auto_loot: autoLootCheckbox.checked,
            epilepsy_mode: epilepsyCheckbox.checked,
          } as ConfigData,
    });
  });
});

let lastBagTap: { slot: Element; at: number } | null = null;
document.addEventListener("touchend", (event) => {
  const bagSlot = (event.target as HTMLElement | null)?.closest?.("#inventory .slot") as HTMLElement | null;
  const name = bagSlot?.dataset.itemName;
  if (!bagSlot || !name || (!isTrading() && !isVendorOpen() && !isMailOpen() && !isAuctionOpen())) {
    lastBagTap = null;
    return;
  }
  // (a finger that dragged the item, to move it in the bags, is not a tap)
  if ((window as any).__touchDragActive) return;
  const now = Date.now();
  const second = lastBagTap !== null && lastBagTap.slot === bagSlot && now - lastBagTap.at < 300;
  lastBagTap = second ? null : { slot: bagSlot, at: now };
  if (!second) return;
  event.preventDefault();
  event.stopPropagation();
  if (isTrading()) offerItem(name);
  else if (isVendorOpen()) sellItem(name);
  else if (isMailOpen()) attachItem(name);
  else sellAuctionItem(name);
}, { capture: true });

/** Opens the menu of the player or the NPC under a point of the world. False when neither is there. */
function openWorldMenu(event: MouseEvent, worldX: number, worldY: number): boolean {
  const player = playerAt(worldX, worldY, pickablePlayer);
  // An NPC has a menu only for those who may edit it.
  const npc = canOpenStaffTool("npc_editor") ? editableNpcAt(cache.npcs, worldX, worldY, !!(window as any).npcEditor?.isActive) : null;
  if (npc && (!player || npcOver(npc, player, cachedPlayerId, worldX, worldY))) createNpcContextMenu(event, npc.id);
  else if (player) createContextMenu(event, player.id);
  else return false;
  return true;
}

document.addEventListener("contextmenu", (event) => {
  if (!getIsLoaded()) return;

  if ((window as any).tileEditor?.isActive) return;
  if (getContextMenuKeyTriggered()) {
    event.preventDefault();
    setContextMenuKeyTriggered(false);
    return;
  }

  if (!onWindows(event) && openUnitFrameMenu(event)) {
    event.preventDefault();
    return;
  }

  if (onWindows(event)) {

    const partyMember = (event.target as HTMLElement).closest(".party-member") as HTMLElement;
    if (partyMember) {
      const username = partyMember.dataset.username;
      if (username) {
        createPartyContextMenu(event, username);
      }
      event.preventDefault();
      return;
    }

    const guildMember = (event.target as HTMLElement).closest(".guild-member") as HTMLElement;
    if (guildMember) {
      const username = guildMember.dataset.username;
      if (username) {
        const currentPlayer = Array.from(cache.players).find((p: any) => p.id === cachedPlayerId);
        const isSelf = currentPlayer?.username?.toLowerCase() === username.toLowerCase();
        const isLeader = currentPlayer?.guild?.length > 0
          && currentPlayer?.guild?.[0]?.toLowerCase() === currentPlayer?.username?.toLowerCase();
        if (!isSelf && !isLeader) {
          event.preventDefault();
          return;
        }
        createGuildContextMenu(event, username);
      }
      event.preventDefault();
      return;
    }

    const ignoredItem = (event.target as HTMLElement).closest(".ignored-item") as HTMLElement;
    if (ignoredItem) {
      if (ignoredItem.dataset.username) {
        createIgnoredContextMenu(event, ignoredItem.dataset.username);
      }
      event.preventDefault();
      return;
    }

    const friendItem = (event.target as HTMLElement).closest(".friend-item") as HTMLElement;
    if (friendItem) {
      const nameEl = friendItem.querySelector(".friend-name");
      if (nameEl?.textContent) {
        createFriendContextMenu(event, nameEl.textContent);
      }
      event.preventDefault();
      return;
    }

    // While trading, a right-click on an item in the bags puts it on this player's side of the trade.
    const bagSlot = (event.target as HTMLElement).closest("#inventory .slot") as HTMLElement;
    if (bagSlot?.dataset.itemName && isTrading()) {
      offerItem(bagSlot.dataset.itemName);
      event.preventDefault();
      return;
    }
    // At a vendor, the same right-click sells the item: all of it that is spare.
    if (bagSlot?.dataset.itemName && isVendorOpen()) {
      sellItem(bagSlot.dataset.itemName);
      event.preventDefault();
      return;
    }
    // At a mailbox, it attaches the item to the mail being written.
    if (bagSlot?.dataset.itemName && isMailOpen()) {
      attachItem(bagSlot.dataset.itemName);
      event.preventDefault();
      return;
    }
    // At an auctioneer, it picks the item to list on the Sell tab.
    if (bagSlot?.dataset.itemName && isAuctionOpen()) {
      sellAuctionItem(bagSlot.dataset.itemName);
      event.preventDefault();
      return;
    }
    return;
  }

  const rect = canvas.getBoundingClientRect();
  const screenX = event.clientX - rect.left;
  const screenY = event.clientY - rect.top;

  // the world under the cursor, at the world zoom (worldzoom.ts)
  const { x: worldX, y: worldY } = screenToWorld(screenX, screenY);

  if (openWorldMenu(event, worldX, worldY)) return;

  const existingMenu = document.getElementById("context-menu");
  if (existingMenu) existingMenu.remove();

  // with a map over the game an admin goes to the spot of the map
  if (warpOnMap(event.clientX, event.clientY)) return;

  void clickWarp(Math.floor(worldX), Math.floor(worldY));
});

// Long-press a player (or an NPC, for those who may edit it) on mobile to show its menu
let longPressTimer: ReturnType<typeof setTimeout> | null = null;
let longPressStartX = 0;
let longPressStartY = 0;

canvas.addEventListener("touchstart", (e) => {
  const isTouchDevice = window.matchMedia("(hover: none) and (pointer: coarse)").matches;
  if (!isTouchDevice) return;
  if ((window as any).tileEditor?.isActive) return;
  if (e.touches.length !== 1) { longPressTimer && clearTimeout(longPressTimer); longPressTimer = null; return; }

  const touch = e.touches[0];
  longPressStartX = touch.clientX;
  longPressStartY = touch.clientY;

  longPressTimer = setTimeout(() => {
    const rect = canvas.getBoundingClientRect();
    const screenX = longPressStartX - rect.left;
    const screenY = longPressStartY - rect.top;

    const { x: worldX, y: worldY } = screenToWorld(screenX, screenY);

    const at = { clientX: longPressStartX, clientY: longPressStartY } as MouseEvent;
    if (!openUnitFrameMenu(at)) openWorldMenu(at, worldX, worldY);

    longPressTimer = null;
  }, 500);
});

canvas.addEventListener("touchend", () => {
  if (longPressTimer) { clearTimeout(longPressTimer); longPressTimer = null; }
});

canvas.addEventListener("touchmove", (e) => {
  if (!longPressTimer) return;
  const touch = e.touches[0];
  const dx = touch.clientX - longPressStartX;
  const dy = touch.clientY - longPressStartY;
  if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
    clearTimeout(longPressTimer);
    longPressTimer = null;
  }
});

let npcTapStartX = 0;
let npcTapStartY = 0;
let npcTapStartAt = 0;
let npcTapOnUi = false;
const NPC_TAP_MAX_MS = 300;
const NPC_TAP_MAX_MOVE_PX = 12;

canvas.addEventListener("touchstart", (e) => {
  if (!window.matchMedia("(hover: none) and (pointer: coarse)").matches) return;
  const touch = e.touches[0];
  if (!touch || e.touches.length !== 1) { npcTapOnUi = true; return; }
  npcTapStartX = touch.clientX;
  npcTapStartY = touch.clientY;
  npcTapStartAt = Date.now();
  npcTapOnUi = !!(e.target as HTMLElement)?.closest?.(".ui");
}, { passive: true });

canvas.addEventListener("touchend", (e) => {
  if (!window.matchMedia("(hover: none) and (pointer: coarse)").matches) return;
  if (npcTapOnUi) return;
  if (!getIsLoaded() || (window as any).tileEditor?.isActive) return;
  const touch = (e as any).changedTouches?.[0];
  if (!touch || (e as any).changedTouches?.length !== 1) return;
  if (Date.now() - npcTapStartAt > NPC_TAP_MAX_MS) return;
  if (Math.abs(touch.clientX - npcTapStartX) > NPC_TAP_MAX_MOVE_PX) return;
  if (Math.abs(touch.clientY - npcTapStartY) > NPC_TAP_MAX_MOVE_PX) return;
  // The click that follows the tap does what a tap on a unit frame does (above).
  if (unitFrameAt(touch.clientX, touch.clientY)) return;

  const rect = canvas.getBoundingClientRect();
  const screenX = touch.clientX - rect.left;
  const screenY = touch.clientY - rect.top;
  const { x: worldX, y: worldY } = screenToWorld(screenX, screenY);
  // A ghost taps its Spirit Healer to be offered resurrection (spirithealer.ts).
  if (isSelfGhost() && spiritHealerAt(worldX, worldY, TOUCH_TARGET_SLOP)) {
    showGraveyardOfferPopup();
    return;
  }
  if (isSelfActionLocked()) return;
  import("./quest.js").then((m) => {
    if ((window as any).mailboxEditorTap?.(worldX, worldY, TOUCH_TARGET_SLOP)) return;
    if (useFlagUnder(worldX, worldY)) return;
    if (m.tryTapInteractNpcAt(worldX, worldY)) return;
    // A tap on a gathering node gathers it; the server says when it is too far.
    const node = gatherNodeAt(worldX, worldY, TOUCH_TARGET_SLOP);
    if (node) gather(node);
    else if (mailboxAt(worldX, worldY, TOUCH_TARGET_SLOP)) sendRequest({ type: "MAIL_OPEN", data: null });
    else if (craftStationAt(worldX, worldY, TOUCH_TARGET_SLOP)) openStationAt(worldX, worldY, TOUCH_TARGET_SLOP);
    // a tap on a summoning stone touches it
    // (another player standing there is the click's: the stone takes it only when no such player is hit; your own character never is)
    else if (!playerAt(worldX, worldY, (player) => shadowsStone(player, cachedPlayerId)) && touchStoneAt(worldX, worldY, TOUCH_TARGET_SLOP)) return;
    // a tap on a tile marked for an activity does it there (or, with a line out, was the reel)
    else tileClick(worldX, worldY);
  });
});

// Double-tap on mobile for admin warp
let lastTapTime = 0;
let lastTapX = 0;
let lastTapY = 0;

canvas.addEventListener("touchend", (e) => {
  if (!window.matchMedia("(hover: none) and (pointer: coarse)").matches) return;
  if ((window as any).tileEditor?.isActive) return;

  const now = Date.now();
  const touch = (e as any).changedTouches?.[0];
  if (!touch) return;
  // (two fingers lifted one after the other, close together, are no double tap)
  if (pinching()) {
    lastTapTime = 0;
    return;
  }

  const currentPlayer = Array.from(cache.players).find(p => p.id === cachedPlayerId);
  if (!currentPlayer?.isAdmin) return;

  if (now - lastTapTime < 300 &&
      Math.abs(touch.clientX - lastTapX) < 30 &&
      Math.abs(touch.clientY - lastTapY) < 30) {

    const rect = canvas.getBoundingClientRect();
    const screenX = touch.clientX - rect.left;
    const screenY = touch.clientY - rect.top;

    const { x: worldX, y: worldY } = screenToWorld(screenX, screenY);

    void clickWarp(Math.floor(worldX), Math.floor(worldY));

    lastTapTime = 0;
  } else {
    lastTapTime = now;
    lastTapX = touch.clientX;
    lastTapY = touch.clientY;
  }
});

// Ctrl + wheel zooms the world in, never the UI (worldzoom.ts).
installWorldZoom();
// Holding the mouse button or a finger down reels a fish in (fishing.ts).
installFishingInput();

let ctrlHeld = false;
const followCtrl = (event: KeyboardEvent | MouseEvent) => { ctrlHeld = event.ctrlKey; };
window.addEventListener("keydown", (event) => {
  ctrlHeld = event.ctrlKey || event.key === "Control";
  if (event.ctrlKey && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "w") event.preventDefault();
});
window.addEventListener("keyup", (event) => { ctrlHeld = event.ctrlKey && event.key !== "Control"; });
// a key let go while the question was up, or in another window, is not seen: the next key or mouse movement says
window.addEventListener("mousemove", followCtrl, { passive: true });
window.addEventListener("mousedown", followCtrl, { passive: true });
window.addEventListener("blur", () => { ctrlHeld = false; });
window.addEventListener("beforeunload", (event) => {
  if (!ctrlHeld) return;
  event.preventDefault();
  // older browsers show the question only when this is set
  event.returnValue = "";
});

canvas.addEventListener("mousemove", (event) => {
  const rect = canvas.getBoundingClientRect();
  const screenX = event.clientX - rect.left;
  const screenY = event.clientY - rect.top;

  const under = screenToWorld(screenX, screenY);
  (window as any).mouseWorldX = Math.floor(under.x);
  (window as any).mouseWorldY = Math.floor(under.y);

  const worldX = (window as any).mouseWorldX;
  const worldY = (window as any).mouseWorldY;
  const floatOffset = Math.round(Math.sin(performance.now() * 0.002) * 4);
  const lootItems = cache.loot || [];
  let hoveredLoot: any = null;

  for (const loot of lootItems) {
    const iconCenterX = loot.x;
    const iconCenterY = loot.y - 52 + floatOffset;
    const dx = worldX - iconCenterX;
    const dy = worldY - iconCenterY;
    if (dx * dx + dy * dy < 24 * 24) {
      hoveredLoot = loot;
      break;
    }
  }

  if (hoveredLoot) {
    const itemData = itemsByName.get(hoveredLoot.item) || { name: hoveredLoot.item, quality: hoveredLoot.quality };
    showItemTooltip(canvas, { ...itemData, quantity: hoveredLoot.quantity, quality: hoveredLoot.quality }, event.clientX, event.clientY, event.shiftKey);
    (window as any).__lootTooltipVisible = true;
  } else if ((window as any).__lootTooltipVisible) {
    hideItemTooltip();
    (window as any).__lootTooltipVisible = false;
  }
});

/**
 * Whether a screen point is over a shown unit frame (your own, the target's, the target's target). The frames let
 * clicks through to the canvas (pointer-events: none), so the world must not take one there: a click on the target's
 * portrait would land on the ground behind it and clear the target.
 */
function unitFrameAt(clientX: number, clientY: number): HTMLElement | null {
  for (const frame of document.querySelectorAll<HTMLElement>(".unit-frame.visible")) {
    const r = frame.getBoundingClientRect();
    if (r.width && clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) return frame;
  }
  return null;
}

// The numbers on a frame's bars show while the mouse is over it. (The frames take no mouse themselves: see above.)
let frameUnderMouse: HTMLElement | null = null;
function hoverUnitFrame(frame: HTMLElement | null): void {
  if (frame === frameUnderMouse) return;
  frameUnderMouse?.classList.remove("hovered");
  frame?.classList.add("hovered");
  frameUnderMouse = frame;
}
document.addEventListener("pointermove", (event) => {
  if (event.pointerType !== "mouse") return;
  const frame = unitFrameAt(event.clientX, event.clientY), rect = canvas.getBoundingClientRect();
  hoverUnitFrame(frame);
  // Who is under the mouse is lit (hoverlight.ts), but not through a window or a frame.
  mouseOver(!frame && event.target === canvas ? { x: event.clientX - rect.left, y: event.clientY - rect.top } : null);
});
document.documentElement.addEventListener("pointerleave", () => {
  hoverUnitFrame(null);
  mouseOver(null);
});

/** A right click or long press on a unit frame: your own opens your menu, the others nothing. False when there is none. */
function openUnitFrameMenu(event: MouseEvent): boolean {
  const frame = unitFrameAt(event.clientX, event.clientY);
  if (frame?.id === "self-frame" && cachedPlayerId) createContextMenu(event, cachedPlayerId);
  return !!frame;
}

/** A click or tap on a unit frame: your own targets you, as your party frame does; the others keep the target. */
function clickUnitFrame(clientX: number, clientY: number): boolean {
  const frame = unitFrameAt(clientX, clientY);
  if (!frame) return false;
  if (frame.id === "self-frame") {
    const username = Array.from(cache.players).find((p) => p.id === cachedPlayerId)?.username;
    if (username) {
      cache.targetId = null;
      setPartyTarget(username);
      sendRequest({ type: "SELECTPLAYER", data: { username } });
    }
  }
  return true;
}

document.addEventListener("click", (event) => {

  if (!getIsLoaded()) return;

  if ((window as any).tileEditor?.isActive) return;
  if (onWindows(event)) return;
  if (clickUnitFrame(event.clientX, event.clientY)) return;


  const contextMenu = document.getElementById("context-menu");
  if (contextMenu && !contextMenu.contains(event.target as Node)) {
    contextMenu.remove();
  }

  const rect = canvas.getBoundingClientRect();
  const screenX = event.clientX - rect.left;
  const screenY = event.clientY - rect.top;

  // Shared projection (worldzoom.ts): the touch screens' 0.85 and the player's zoom.
  const { x: worldX, y: worldY } = screenToWorld(screenX, screenY);

  // A fingertip is far less precise than a cursor: widen the hit area on touch.
  const isTouch = window.matchMedia("(hover: none) and (pointer: coarse)").matches;
  const slop = isTouch ? TOUCH_TARGET_SLOP : 0;

  if (cache.groundTargetingSpell) {
    // Corpses and ghosts cannot cast.
    if (isSelfActionLocked()) {
      cache.groundTargetingSpell = null;
      document.body.style.cursor = '';
      return;
    }
    const spellName = cache.groundTargetingSpell;
    cache.groundTargetingSpell = null;
    document.body.style.cursor = '';

    const currentPlayer = Array.from(cache.players).find(p => p.id === cachedPlayerId);
    if (currentPlayer) {
      const formattedSpellName = spellName.split('_').map((word: string) =>
        word.charAt(0).toUpperCase() + word.slice(1)
      ).join(' ');
      currentPlayer.castingSpell = formattedSpellName;
      currentPlayer.castingStartTime = performance.now();
      currentPlayer.castingDuration = 2000;
      currentPlayer.castingInterrupted = false;
    }

    sendRequest({
      type: "HOTBAR",
      data: {
        spell: spellName,
        groundX: Math.floor(worldX),
        groundY: Math.floor(worldY),
      }
    });
    return;
  }

  // A ghost clicks its Spirit Healer to be offered resurrection (spirithealer.ts).
  if (isSelfGhost() && spiritHealerAt(worldX, worldY, slop)) {
    showGraveyardOfferPopup();
    return;
  }

  // Check if clicked on NPC
  const clickedNpc = npcAt(cache.npcs, worldX, worldY, slop);

  // A click on a summoning stone touches it, keeping the target (the party member to summon); the server says when it is
  // too far. A tap is the touch handler's (above), which touches it the same way.
  // Another player standing at the stone is picked first: the stone takes the click only when no such player is under it.
  // Your own character never is: you stand within 150 px of the stone to touch it, so your sprite often covers it.
  if (!clickedNpc && !playerAt(worldX, worldY, (player) => shadowsStone(player, cachedPlayerId)) && stoneAt(worldX, worldY, slop) !== null) {
    if (!isTouch) touchStoneAt(worldX, worldY, slop);
    return;
  }

  // Clear previous target
  const prevPlayer = Array.from(cache.players).find(player => player.targeted);
  if (prevPlayer) {
    prevPlayer.targeted = false;
  }
  setPartyTarget(null);

  if (clickedNpc) {
    // An NPC is talked to and is never a target.
    cache.targetId = null;
    // A click on an NPC in reach talks to it, as the interact key does. A tap is the touch handler's (above).
    if (!isTouch && !isSelfActionLocked() && !(window as any).npcEditor?.isActive) void import("./quest.js").then((m) => m.interactWithNpc(clickedNpc));
    return;
  }

  // A click on a gathering node gathers it; the server says when it is too far. A tap is the touch handler's (below).
  const node = !isTouch ? gatherNodeAt(worldX, worldY, slop) : null;
  if (node) {
    if (!isSelfActionLocked()) gather(node);
    return;
  }

  // A click on the flag the player stands at uses it. A tap is the touch handler's (below).
  if (!isTouch && !isSelfActionLocked() && useFlagUnder(worldX, worldY)) return;

  // A click on a mailbox opens it; the server says when it is too far. A tap is the touch handler's (below).
  if (!isTouch && mailboxAt(worldX, worldY, slop)) {
    if (!isSelfActionLocked()) sendRequest({ type: "MAIL_OPEN", data: null });
    return;
  }

  // A click on a crafting station opens it, as a mailbox; the server says when it is too far.
  if (!isTouch && craftStationAt(worldX, worldY, slop)) {
    if (!isSelfActionLocked()) openStationAt(worldX, worldY, slop);
    return;
  }

  if (!isTouch && !isSelfActionLocked() && tileClick(worldX, worldY)) return;

  // Players are picked server-side; `touch` asks for the wider touch area.
  sendRequest({
    type: "SELECTPLAYER",
    data: { x: Math.floor(worldX), y: Math.floor(worldY), touch: isTouch },
  });
});

chatInput.addEventListener("focus", () => {
  stopMovement();
});

friendsListSearch.addEventListener("focus", () => {
  stopMovement();
});

// The inventory's, spellbook's and collectables' search boxes (slotsearch.ts).
document.querySelectorAll(".slot-search").forEach((box) => box.addEventListener("focus", () => {
  stopMovement();
}));

chatInput.addEventListener("blur", () => {
  sendRequest({
    type: "MOVEXY",
    data: "ABORT",
  });
  pressedKeys.clear();
  setIsKeyPressed(false);
  setIsMoving(false);
});

friendsListSearch.addEventListener("input", () => {
  const searchTerm = friendsListSearch.value.toLowerCase();
  const friendItems = Array.from(friendsList.querySelectorAll('.friend-item')) as HTMLElement[];
  if (!searchTerm) {

    friendItems.forEach(item => {
      item.style.display = '';
    });
    return;
  }

  friendItems.forEach(item => {
    const friendName = item.querySelector('.friend-name')?.textContent?.toLowerCase() || '';
    if (friendName.includes(searchTerm)) {
      item.style.display = '';
    } else {
      item.style.display = 'none';
    }
  });
});

// A click on a party member's frame targets them: their frame is highlighted, a summoning stone summons them, and the
// server selects them for spells when they are on this map.
document.addEventListener("click", (e) => {
  if (window.matchMedia("(hover: none) and (pointer: coarse)").matches) return;
  const partyMember = (e.target as HTMLElement)?.closest?.(".party-member") as HTMLElement | null;
  const username = partyMember?.dataset.username;
  if (!username) return;
  cache.targetId = null;
  setPartyTarget(username);
  sendRequest({ type: "SELECTPLAYER", data: { username } });
});

// Party member click on mobile shows context menu
document.addEventListener("click", (e) => {
  const isTouchDevice = window.matchMedia("(hover: none) and (pointer: coarse)").matches;
  if (!isTouchDevice) return;

  const partyMember = (e.target as HTMLElement).closest(".party-member") as HTMLElement;
  if (partyMember) {
    const username = partyMember.dataset.username;
    if (username) {
      createPartyContextMenu(e as MouseEvent, username);
    }
    return;
  }

  // A tap on a guild member opens the member panel (ui.ts createGuildUI), which carries its actions: no menu here.
  if ((e.target as HTMLElement).closest(".guild-member")) return;

  const friendItem = (e.target as HTMLElement).closest(".friend-item") as HTMLElement;
  if (friendItem) {
    const nameEl = friendItem.querySelector(".friend-name");
    if (nameEl?.textContent) {
      createFriendContextMenu(e as MouseEvent, nameEl.textContent);
    }
    return;
  }
});

// Allow dropping items from inventory/equipment onto the game world (canvas)
canvas.addEventListener("dragover", (e: DragEvent) => {
  if (e.dataTransfer?.types.includes("inventory-item-name") || e.dataTransfer?.types.includes("equipped-item-name")) {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  }
});

canvas.addEventListener("drop", (e: DragEvent) => {
  const itemName = e.dataTransfer?.getData("inventory-item-name")
    || e.dataTransfer?.getData("equipped-item-name");
  if (!itemName) return;

  e.preventDefault();
  const from = e.dataTransfer?.getData("equipped-item-name") ? "equipment" : "inventory";
  const slot = e.dataTransfer?.getData("equipped-item-slot") || null;
  // Which copy, for worn equipment, which does not stack: its row's id.
  const itemId = from === "inventory" ? Number(e.dataTransfer?.getData("inventory-item-id")) || undefined : undefined;

  const existing = document.getElementById("delete-item-popup");
  if (existing) existing.remove();

  const cache = Cache.getInstance();
  const lowerName = itemName.toLowerCase();
  const invItem = (itemId !== undefined ? rowOf(cache.inventory || [], itemId, itemName) : null)
    ?? (cache.inventory || []).find((i: any) => i.name.toLowerCase() === lowerName);
  // The home item stays with its player: the server refuses too.
  if (teleportsHome(invItem)) {
    showNotification(`${invItem.name} cannot be destroyed.`, true, false);
    return;
  }
  const quality = invItem?.quality || "common";
  const qty = invItem?.quantity || 1;
  const requiresTyping = quality.toLowerCase() === "legendary" || quality.toLowerCase() === "epic";

  // The item's name in its quality's color on the page (css: .delete-item-name, the tooltip's shades).
  const qualityClass = ["common", "uncommon", "rare", "epic", "legendary"].includes(quality.toLowerCase()) ? quality.toLowerCase() : "common";

  const popup = document.createElement("div");
  popup.id = "delete-item-popup";
  popup.className = "popup";
  popup.innerHTML = `
    <h2>Delete Item</h2>
    <p>Are you sure you want to destroy <strong class="delete-item-name ${qualityClass}">${itemName}</strong>${qty > 1 ? ` (x${qty})` : ""}? This cannot be undone.</p>
    ${requiresTyping ? `<p class="delete-item-note">Type <strong>delete</strong> below to confirm.</p>
    <input id="delete-confirm-input" type="text" placeholder="delete" autocomplete="off" spellcheck="false" aria-label="Type delete to confirm" />` : ""}
    <div class="button-container">
      <button id="confirm-delete-item">Delete</button>
      <button id="cancel-delete-item">Cancel</button>
    </div>
  `;
  document.body.appendChild(popup);

  const confirmBtn = document.getElementById("confirm-delete-item") as HTMLButtonElement;
  const cancelBtn = document.getElementById("cancel-delete-item") as HTMLButtonElement;
  const input = document.getElementById("delete-confirm-input") as HTMLInputElement;

  if (requiresTyping && confirmBtn) {
    // (how a disabled Delete looks is the stylesheet's)
    confirmBtn.disabled = true;
    input?.addEventListener("input", () => {
      confirmBtn.disabled = input.value.trim().toLowerCase() !== "delete";
    });
    input?.focus();
  }

  confirmBtn?.addEventListener("click", () => {
    if (requiresTyping && input?.value.trim().toLowerCase() !== "delete") return;
    (window as any).sendRequest({ type: "DELETE_ITEM", data: { item: itemName, from, slot, id: itemId } });
    popup.remove();
  });

  cancelBtn?.addEventListener("click", () => {
    popup.remove();
  });

  popup.addEventListener("keydown", (ev: KeyboardEvent) => {
    if (ev.key === "Escape") popup.remove();
    if (ev.key === "Enter" && !confirmBtn.disabled) {
      confirmBtn.click();
    }
  });
});