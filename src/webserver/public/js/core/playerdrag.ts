/**
 * An admin drags another player: Ctrl or Shift and the left button on them. The mouse shows an open hand over a player who
 * can be picked up; while they are held the hand is over their head instead. The drag ends when the button is let go, wherever that is seen:
 * a release the page was not told of (outside the window, after Alt and Tab) ends it at the next sign of it.
 */
import Cache from "./cache.js";
import { cachedPlayerId, sendRequest } from "./socket.js";
import { playerAt } from "./playerpick.js";
import { screenToWorld } from "./worldzoom.js";
import { carries } from "./carry.js";

const cache = Cache.getInstance();

/** Between the points of a drag sent to the server (ms), and between its words that a player held still is still held.
 *  Less than half the engine's DRAG_IDLE_MS. */
const UPDATE_MS = 50, HELD_MS = 1_000;

let dragged: number | null = null;
/** From the mouse to where the player stands, as they were picked up: picking them up moves them nowhere. */
let grip = { x: 0, y: 0 };
/** Let go here, not yet by the server: they stay under the hand until it says so. */
let released: { id: number; x: number; y: number; at: number } | null = null;
let mouse: { x: number; y: number } | null = null;
let overGame = false;
/** The button was just let go of a player: the click it makes is not one on the world. */
let dropped = false;
let keyHeld = false;
let sentAt = 0, heldAt = 0;
let sentPoint = "";
let canvas: HTMLCanvasElement | null = null;

const self = (): any => Array.from(cache.players || []).find((p: any) => p.id === cachedPlayerId);

function worldAt(client: { x: number; y: number }): { x: number; y: number } {
  const rect = canvas!.getBoundingClientRect();
  return screenToWorld(client.x - rect.left, client.y - rect.top);
}

/** The player under the mouse an admin may pick up. */
function pickable(): any | null {
  if (!canvas || !mouse || !self()?.isAdmin) return null;
  const at = worldAt(mouse);
  return playerAt(at.x, at.y, (player: any) => player.id !== cachedPlayerId);
}

/** Where the player held stands: moved as far as the mouse has moved. */
function groundPoint(): { x: number; y: number } {
  const at = worldAt(mouse!);
  return { x: Math.round(at.x + grip.x), y: Math.round(at.y + grip.y) };
}

/** The point the local admin carries the player to, or null when they do not carry them. */
export function ownDragPoint(id: unknown): { x: number; y: number } | null {
  if (dragged !== null && String(dragged) === String(id) && mouse && canvas) return groundPoint();
  if (released && String(released.id) === String(id)) return { x: released.x, y: released.y };
  return null;
}

function sendPoint(now: number, always = false): void {
  if (dragged === null || !mouse || !canvas || (!always && now - sentAt < UPDATE_MS)) return;
  const at = groundPoint(), key = `${at.x},${at.y}`;
  if (key === sentPoint) return;
  sentAt = now;
  sentPoint = key;
  sendRequest({ type: "DRAG_UPDATE", data: { id: dragged, x: at.x, y: at.y } });
}

function letGo(): void {
  if (dragged === null) return;
  const now = performance.now();
  // Where they are let go, not where they were up to 50 ms before.
  sendPoint(now, true);
  if (mouse && canvas) released = { id: dragged, ...groundPoint(), at: now };
  sendRequest({ type: "DRAG_PLAYER_STOP", data: { id: dragged } });
  dragged = null;
  showCursor();
}

/** The server says the player was let go: it may have ended the drag itself. */
export function dragEnded(id: unknown): void {
  if (dragged !== null && String(dragged) === String(id)) dragged = null;
  if (released && String(released.id) === String(id)) released = null;
  showCursor();
}

let shown = "";
function showCursor(): void {
  // While they are carried the hand is over their head (carry.ts drawHand), not at the mouse as well.
  const cursor = dragged !== null ? (carries.has(dragged) ? "held" : "grabbing") : keyHeld && overGame && pickable() ? "grab" : "";
  if (cursor === shown) return;
  shown = cursor;
  // On the page's root, over any other cursor (css/game.css).
  document.documentElement.classList.toggle("hand-grab", cursor === "grab");
  document.documentElement.classList.toggle("hand-grabbing", cursor === "grabbing");
  document.documentElement.classList.toggle("hand-held", cursor === "held");
}

/** Each frame: the drag goes on while the mouse stands still (the camera or the player may move), and the hand shows. */
export function stepPlayerDrag(now: number): void {
  if (released && now - released.at > 2_000) released = null;
  if (dragged !== null) {
    sendPoint(now);
    if (now - heldAt >= HELD_MS) {
      heldAt = now;
      sendRequest({ type: "DRAG_PLAYER_START", data: { id: dragged } });
    }
  }
  if (keyHeld || shown) showCursor();
}

function noteMouse(event: MouseEvent): void {
  mouse = { x: event.clientX, y: event.clientY };
  overGame = event.target === canvas;
  keyHeld = event.ctrlKey || event.shiftKey;
}

export function setupPlayerDrag(game: HTMLCanvasElement): void {
  if (canvas) return;
  canvas = game;
  game.addEventListener("mousedown", (event) => {
    noteMouse(event);
    if (!keyHeld || event.button !== 0 || dragged !== null) return;
    const player = pickable();
    if (!player) return;
    const at = worldAt(mouse!), stands = player.renderPosition ?? player.position;
    grip = { x: stands.x - at.x, y: stands.y - at.y };
    dragged = player.id;
    released = null;
    heldAt = performance.now();
    const start = groundPoint();
    sentPoint = `${start.x},${start.y}`;
    sendRequest({ type: "DRAG_PLAYER_START", data: { id: dragged } });
    showCursor();
    event.preventDefault();
  });
  document.addEventListener("mousemove", (event) => {
    // The button was let go where the page did not see it.
    if (dragged !== null && (event.buttons & 1) === 0) letGo();
    noteMouse(event);
    sendPoint(performance.now());
  });
  document.addEventListener("mouseup", (event) => {
    if (event.button !== 0) return;
    noteMouse(event);
    if (dragged === null) return;
    letGo();
    // The browser makes a click of this release: it would target the player just put down (events.ts). It comes at once.
    dropped = true;
    setTimeout(() => { dropped = false; }, 0);
  });
  window.addEventListener("click", (event) => {
    if (!dropped) return;
    dropped = false;
    event.stopImmediatePropagation();
    event.preventDefault();
  }, true);
  window.addEventListener("blur", () => { letGo(); keyHeld = false; showCursor(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) letGo(); });
  document.addEventListener("mouseleave", () => { overGame = false; });
  const key = (event: KeyboardEvent) => { keyHeld = event.ctrlKey || event.shiftKey; showCursor(); };
  window.addEventListener("keydown", key);
  window.addEventListener("keyup", key);
}
