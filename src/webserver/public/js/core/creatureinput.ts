import { cachedPlayerId, getIsLoaded } from "./socket.js";
import Cache from "./cache.js";
// (kept for the order the modules start in: see events.ts)
import "./renderer.js";
import { canvas } from "./ui.js";
import { creatures, creatureAt, creatureTargetKey, parseCreatureTarget, setOurs, setOwnLevel } from "./creature.js";
import creatureEditor from "./creatureeditor.js";
import { clickCorpse } from "./creatureloot.js";
import "./skeletons.js";
import { screenToWorld } from "./worldzoom.js";
import { inPartyOf, setPartyTarget } from "./partytarget.js";
import { sameName } from "./names.js";

const cache = Cache.getInstance();

setOurs((username) => {
  const self: any = Array.from(cache.players).find((p: any) => p?.id === cachedPlayerId);
  return !!self && (sameName(self.username, username) || inPartyOf(self, username));
});

setOwnLevel(() => Number((Array.from(cache.players).find((p: any) => p?.id === cachedPlayerId) as any)?.stats?.level) || 0);

/** Extra world pixels around a creature that still count as a tap on it. */
const TOUCH_SLOP = 24;
/** Extra world pixels around a creature that still count as a mouse click on it. */
const CLICK_SLOP = 10;
/** A touch this short and still is a tap, not a joystick drag or long-press. */
const TAP_MAX_MS = 500;
const TAP_MAX_MOVE_PX = 12;
/** A synthetic click right after a handled tap is ignored (it would re-hit-test without slop). */
const CLICK_AFTER_TAP_MS = 700;
let lastTouchTapAt = 0;

function worldFromClient(clientX: number, clientY: number): { x: number; y: number } {
  const rect = canvas.getBoundingClientRect();
  return screenToWorld(clientX - rect.left, clientY - rect.top);
}

function shouldIgnore(event: MouseEvent): boolean {
  if (!getIsLoaded()) return true;
  if ((window as any).tileEditor?.isActive) return true;
  if (cache.groundTargetingSpell) return true;
  return !!(event.target as HTMLElement)?.closest?.(".ui");
}

function clearPlayerTargets(): void {
  for (const p of cache.players) {
    if (p?.targeted) p.targeted = false;
  }
  setPartyTarget(null);
}

/** A target further than this (world px) from the local player is dropped. */
const MAX_TARGET_DISTANCE = 600;

export function dropDistantTarget(self: any): void {
  const sx = self?.position?.x;
  const sy = self?.position?.y;
  if (!Number.isFinite(sx) || !Number.isFinite(sy)) return;
  const tooFar = (x: number, y: number) => (x - sx) ** 2 + (y - sy) ** 2 > MAX_TARGET_DISTANCE ** 2;

  const creatureId = parseCreatureTarget(cache.targetId);
  if (creatureId !== null) {
    const c = creatures.get(creatureId);
    if (c && tooFar(c.x, c.y)) cache.targetId = null;
  }

  for (const p of cache.players) {
    // A party member stays targeted at any distance.
    if (p?.targeted && p.id !== self.id && p.position && !inPartyOf(self, p.username) && tooFar(p.position.x, p.position.y)) {
      p.targeted = false;
    }
  }
}

const worldFromEvent = (event: MouseEvent) => worldFromClient(event.clientX, event.clientY);

// Capture phase so a creature click never falls through to player/NPC selection.
document.addEventListener(
  "click",
  (event) => {
    if (shouldIgnore(event)) return;
    if (Date.now() - lastTouchTapAt < CLICK_AFTER_TAP_MS) {
      event.stopPropagation();
      return;
    }
    const world = worldFromEvent(event);
    // A living creature first, then a corpse: both can be targeted.
    const creature = creatureAt(world.x, world.y, false, CLICK_SLOP) ?? creatureAt(world.x, world.y, true, CLICK_SLOP);
    if (!creature) {
      if (parseCreatureTarget(cache.targetId) !== null) cache.targetId = null;
      return;
    }
    event.stopPropagation();
    clearPlayerTargets();
    cache.targetId = creatureTargetKey(creature.id);
    // A left click on a corpse loots it too, or does what can be done on it.
    if (creature.state === "dead") clickCorpse(creature);
  },
  true
);

document.addEventListener(
  "contextmenu",
  (event) => {
    if (shouldIgnore(event)) return;
    const world = worldFromEvent(event);
    // While the editor is open, right-click opens creature admin actions instead.
    if (creatureEditor.isActive && creatureEditor.creatureAction(world.x, world.y)) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const creature = creatureAt(world.x, world.y, false, CLICK_SLOP);
    if (!creature) {
      // A corpse is only targeted: it is looted with a left click or E.
      const corpse = creatureAt(world.x, world.y, true, CLICK_SLOP);
      if (corpse) {
        event.preventDefault();
        event.stopPropagation();
        clearPlayerTargets();
        cache.targetId = creatureTargetKey(corpse.id);
      }
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    clearPlayerTargets();
    cache.targetId = creatureTargetKey(creature.id);
  },
  true
);

// ------------------------------------------------------------------ touch

let touchStartX = 0;
let touchStartY = 0;
let touchStartAt = 0;
let touchTargetUi = false;

const isTouchDevice = () => window.matchMedia("(hover: none) and (pointer: coarse)").matches;

// Passive listeners: they never block scrolling, the joystick or zoom handling.
document.addEventListener(
  "touchstart",
  (event) => {
    const touch = event.touches[0];
    if (!touch || event.touches.length !== 1) return;
    touchStartX = touch.clientX;
    touchStartY = touch.clientY;
    touchStartAt = Date.now();
    // Taps on HUD panels, the joystick or buttons are not world taps.
    touchTargetUi = !!(event.target as HTMLElement)?.closest?.(".ui");
  },
  { passive: true, capture: true }
);

document.addEventListener(
  "touchend",
  (event) => {
    if (!isTouchDevice() || touchTargetUi) return;
    if (!getIsLoaded() || (window as any).tileEditor?.isActive || cache.groundTargetingSpell) return;
    const touch = event.changedTouches[0];
    if (!touch || event.changedTouches.length !== 1) return;
    if (Date.now() - touchStartAt > TAP_MAX_MS) return;
    if (Math.abs(touch.clientX - touchStartX) > TAP_MAX_MOVE_PX) return;
    if (Math.abs(touch.clientY - touchStartY) > TAP_MAX_MOVE_PX) return;

    const world = worldFromClient(touch.clientX, touch.clientY);
    const creature = creatureAt(world.x, world.y, false, TOUCH_SLOP);
    if (creature) {
      lastTouchTapAt = Date.now();
      clearPlayerTargets();
      cache.targetId = creatureTargetKey(creature.id);
      return;
    }

    // A tapped corpse is targeted, and looted or used as a clicked one is.
    const corpse = creatureAt(world.x, world.y, true, TOUCH_SLOP);
    if (corpse) {
      lastTouchTapAt = Date.now();
      clearPlayerTargets();
      cache.targetId = creatureTargetKey(corpse.id);
      clickCorpse(corpse);
    }
    // Empty ground: left to the normal click, which clears the target.
  },
  { passive: true, capture: true }
);
